import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { abrirRegistro } from "@/lib/geduc/cliente";
import { bimestresDeNotas, carregarNotas, salvarNotas } from "@/lib/geduc/notas";
import { buscarProva, listarRespostas, salvarEnvio, validarAjustes } from "@/lib/prova/banco";
import { corrigir } from "@/lib/prova/tipos";
import { bimestreDaData } from "@/lib/prova/relatorio";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Bimestre provável pela data (a mesma regra do boletim). */
function bimestrePelaData(iso: string | null, ids: string[]): string {
  const b = bimestreDaData(iso ?? new Date().toISOString()) ?? 1;
  return ids[Math.min(b - 1, ids.length - 1)] ?? "";
}

/**
 * GET /api/provas/:id/geduc?bimestre=44&componente=123
 * Lê a grade de notas do Geduc (não grava) e junta com as notas da prova.
 * `componente` (componente curricular = IDTURMASDISP) troca a grade lida;
 * sem ele, vale o da prova.
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const prova = await buscarProva(s.cpf, id);

    const [bimestres, registro] = await Promise.all([
      bimestresDeNotas(s.geduc, prova.idTurma),
      abrirRegistro(s.geduc, prova.idTurma),
    ]);
    if (bimestres.length === 0) throw new ErroGeduc("Não encontrei os bimestres desta turma no Geduc.", "desconhecido");
    const componentes = registro.disciplinas;
    const pedidoComp = req.nextUrl.searchParams.get("componente") ?? "";
    const componente =
      componentes.find((c) => c.id === pedidoComp)?.id ??
      componentes.find((c) => c.id === prova.idDisciplina)?.id ??
      (prova.idDisciplina || componentes[0]?.id) ??
      "";
    if (!componente) throw new ErroGeduc("Não encontrei o componente curricular desta turma no Geduc.", "validacao");
    const pedido = req.nextUrl.searchParams.get("bimestre") ?? "";
    const bimestre = bimestres.some((b) => b.id === pedido)
      ? pedido
      : bimestrePelaData(prova.dataProva, bimestres.map((b) => b.id));

    const [grade, respostas] = await Promise.all([
      carregarNotas(s.geduc, { idTurma: prova.idTurma, idDisciplina: componente, idBimestre: bimestre }),
      listarRespostas(id),
    ]);
    const porNumero = new Map(respostas.map((r) => [r.numero, r]));
    const naGrade = new Map(grade.alunos.map((a) => [a.idAluno, a]));

    const linhas = prova.alunos.map((a) => {
      const r = porNumero.get(a.numero);
      const g = a.idAluno ? naGrade.get(a.idAluno) : undefined;
      const c = r ? corrigir(prova.gabarito, r.respostas, prova.valor, prova.valorDiscursiva, r.discursiva ?? null) : null;
      return {
        numero: a.numero,
        nome: a.nome,
        idAluno: a.idAluno,
        // nota do cartão; falta a discursiva = sem nota (o Geduc nunca recebe só a parte das objetivas)
        notaProva: c && !c.discursivaPendente ? c.nota : null,
        temCartao: !!r,
        faltaDiscursiva: !!c?.discursivaPendente,
        // nota final que o professor digitou (substitui a do cartão)
        ajuste: prova.notasAjustadas[String(a.numero)] ?? null,
        geduc: g?.notas ?? null,
        transferido: g?.transferido ?? false,
      };
    });

    return NextResponse.json({
      componentes,
      componente,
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
 * POST /api/provas/:id/geduc
 *   { componente, bimestre, coluna, alunos: ["idAluno", …], ajustes: {"nº": nota} }
 * Grava no Geduc a nota de cada aluno escolhido: a ajustada pelo professor,
 * se houver; se não, a calculada pelo SIEG (o servidor recalcula — o
 * navegador só escolhe quem vai). Antes, guarda os ajustes e o componente na
 * prova (um reenvio não apaga o ponto extra). Confere relendo.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const b = (await req.json()) as {
      componente?: unknown;
      bimestre?: unknown;
      coluna?: unknown;
      alunos?: unknown;
      ajustes?: unknown;
    };
    const prova = await buscarProva(s.cpf, id);
    if (prova.gabarito.some((g) => !g)) {
      throw new ErroGeduc("Complete o gabarito antes de enviar as notas.", "validacao");
    }
    const bimestre = String(b.bimestre ?? "");
    const coluna = Number(b.coluna);
    if (!/^\d+$/.test(bimestre) || !Number.isInteger(coluna) || coluna < 0) {
      throw new ErroGeduc("Escolha o bimestre e a coluna da nota.", "validacao");
    }
    // componente curricular: só um dos que o professor tem nesta turma no Geduc
    let componente: { id: string; nome: string } | null = null;
    const pedidoComp = String(b.componente ?? "");
    if (pedidoComp && pedidoComp !== prova.idDisciplina) {
      const registro = await abrirRegistro(s.geduc, prova.idTurma);
      componente = registro.disciplinas.find((c) => c.id === pedidoComp) ?? null;
      if (!componente) throw new ErroGeduc("Esse componente curricular não é seu nesta turma.", "validacao");
    }
    const idDisciplina = componente?.id ?? prova.idDisciplina;
    if (!idDisciplina) throw new ErroGeduc("Escolha o componente curricular.", "validacao");
    const ajustes = b.ajustes === undefined ? prova.notasAjustadas : validarAjustes(b.ajustes, prova);
    const escolhidos = new Set(Array.isArray(b.alunos) ? b.alunos.map(String) : []);

    await salvarEnvio(s.cpf, prova, ajustes, componente);

    const respostas = await listarRespostas(id);
    const porNumero = new Map(respostas.map((r) => [r.numero, r]));
    const notas = new Map<string, number>();
    for (const a of prova.alunos) {
      if (!a.idAluno || !escolhidos.has(a.idAluno)) continue;
      const ajuste = ajustes[String(a.numero)];
      if (ajuste !== undefined) {
        notas.set(a.idAluno, ajuste);
        continue;
      }
      const r = porNumero.get(a.numero);
      if (!r) continue;
      const c = corrigir(prova.gabarito, r.respostas, prova.valor, prova.valorDiscursiva, r.discursiva ?? null);
      if (c.discursivaPendente) continue; // nota incompleta não vai ao Geduc
      notas.set(a.idAluno, c.nota);
    }
    if (notas.size === 0) throw new ErroGeduc("Nenhum aluno com nota para enviar.", "validacao");

    const r = await salvarNotas(s.geduc, { idTurma: prova.idTurma, idDisciplina, idBimestre: bimestre }, coluna, notas);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return respostaErro(e);
  }
}
