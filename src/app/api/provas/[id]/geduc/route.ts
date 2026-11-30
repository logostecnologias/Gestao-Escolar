import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { bimestresDeNotas, carregarNotas, salvarNotas } from "@/lib/geduc/notas";
import { buscarProva, listarRespostas } from "@/lib/prova/banco";
import { corrigir } from "@/lib/prova/tipos";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Bimestre provável pela data (fev–abr 1º, mai–jul 2º, ago–set 3º, out–dez 4º). */
function bimestrePelaData(iso: string | null, ids: string[]): string {
  const mes = Number((iso ?? new Date().toISOString()).slice(5, 7));
  const i = mes <= 4 ? 0 : mes <= 7 ? 1 : mes <= 9 ? 2 : 3;
  return ids[Math.min(i, ids.length - 1)] ?? "";
}

/**
 * GET /api/provas/:id/geduc?bimestre=44
 * Lê a grade de notas do Geduc (não grava) e junta com as notas da prova.
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const prova = await buscarProva(s.cpf, id);
    if (!prova.idDisciplina) throw new ErroGeduc("Esta prova não tem disciplina do Geduc.", "validacao");

    const bimestres = await bimestresDeNotas(s.geduc, prova.idTurma);
    if (bimestres.length === 0) throw new ErroGeduc("Não encontrei os bimestres desta turma no Geduc.", "desconhecido");
    const pedido = req.nextUrl.searchParams.get("bimestre") ?? "";
    const bimestre = bimestres.some((b) => b.id === pedido)
      ? pedido
      : bimestrePelaData(prova.dataProva, bimestres.map((b) => b.id));

    const [grade, respostas] = await Promise.all([
      carregarNotas(s.geduc, { idTurma: prova.idTurma, idDisciplina: prova.idDisciplina, idBimestre: bimestre }),
      listarRespostas(id),
    ]);
    const porNumero = new Map(respostas.map((r) => [r.numero, r]));
    const naGrade = new Map(grade.alunos.map((a) => [a.idAluno, a]));

    const linhas = prova.alunos.map((a) => {
      const r = porNumero.get(a.numero);
      const g = a.idAluno ? naGrade.get(a.idAluno) : undefined;
      return {
        numero: a.numero,
        nome: a.nome,
        idAluno: a.idAluno,
        nota: r ? corrigir(prova.gabarito, r.respostas, prova.valor).nota : null,
        geduc: g?.notas ?? null,
        transferido: g?.transferido ?? false,
      };
    });

    return NextResponse.json({
      bimestres,
      bimestre,
      colunas: grade.colunas,
      notaMaxima: grade.notaMaxima,
      linhas,
      // quantos alunos de cada coluna já têm nota no Geduc (para o professor escolher a coluna)
      preenchidas: grade.colunas.map((_, i) => grade.alunos.filter((a) => (a.notas[i] ?? "") !== "").length),
      totalGeduc: grade.alunos.length,
    });
  } catch (e) {
    return respostaErro(e);
  }
}

/**
 * POST /api/provas/:id/geduc  { bimestre, coluna, alunos: ["idAluno", …] }
 * Grava no Geduc a nota calculada pelo SIEG (o servidor recalcula — o
 * navegador só escolhe quem vai) e confere relendo.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const b = (await req.json()) as { bimestre?: unknown; coluna?: unknown; alunos?: unknown };
    const prova = await buscarProva(s.cpf, id);
    if (prova.gabarito.some((g) => !g)) {
      throw new ErroGeduc("Complete o gabarito antes de enviar as notas.", "validacao");
    }
    const bimestre = String(b.bimestre ?? "");
    const coluna = Number(b.coluna);
    if (!/^\d+$/.test(bimestre) || !Number.isInteger(coluna) || coluna < 0) {
      throw new ErroGeduc("Escolha o bimestre e a coluna da nota.", "validacao");
    }
    const escolhidos = new Set(Array.isArray(b.alunos) ? b.alunos.map(String) : []);

    const respostas = await listarRespostas(id);
    const porNumero = new Map(respostas.map((r) => [r.numero, r]));
    const notas = new Map<string, number>();
    for (const a of prova.alunos) {
      const r = porNumero.get(a.numero);
      if (!r || !a.idAluno || !escolhidos.has(a.idAluno)) continue;
      notas.set(a.idAluno, corrigir(prova.gabarito, r.respostas, prova.valor).nota);
    }
    if (notas.size === 0) throw new ErroGeduc("Nenhum aluno com nota para enviar.", "validacao");

    const r = await salvarNotas(
      s.geduc,
      { idTurma: prova.idTurma, idDisciplina: prova.idDisciplina, idBimestre: bimestre },
      coluna,
      notas,
    );
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return respostaErro(e);
  }
}
