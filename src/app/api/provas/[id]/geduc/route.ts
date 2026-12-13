import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { abrirRegistro } from "@/lib/geduc/cliente";
import { bimestresDeNotas, carregarNotas, salvarNotas, type GradeNotas } from "@/lib/geduc/notas";
import { buscarProva, listarRespostas, salvarEnvio, validarAjustes } from "@/lib/prova/banco";
import { NOME_TODOS_COMPONENTES, TODOS_COMPONENTES, corrigir } from "@/lib/prova/tipos";
import { bimestreDaData } from "@/lib/prova/relatorio";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Bimestre provável pela data (a mesma regra do boletim). */
function bimestrePelaData(iso: string | null, ids: string[]): string {
  const b = bimestreDaData(iso ?? new Date().toISOString()) ?? 1;
  return ids[Math.min(b - 1, ids.length - 1)] ?? "";
}

/**
 * "Todos os componentes": junta as grades de cada componente numa só para a
 * tela. Coluna = a mesma posição (Nota 1…4) em todos; o valor mostrado é o
 * primeiro já lançado; transferido em qualquer um conta como transferido.
 */
function juntarGrades(grades: GradeNotas[]): Pick<GradeNotas, "colunas" | "alunos" | "notaMaxima"> {
  const nCol = Math.min(...grades.map((g) => g.colunas.length));
  const alunos = new Map<string, GradeNotas["alunos"][number]>();
  for (const g of grades) {
    for (const a of g.alunos) {
      const j = alunos.get(a.idAluno);
      if (!j) {
        alunos.set(a.idAluno, { ...a, notas: a.notas.slice(0, nCol) });
        continue;
      }
      j.transferido ||= a.transferido;
      for (let i = 0; i < nCol; i++) if (!j.notas[i] && a.notas[i]) j.notas[i] = a.notas[i];
    }
  }
  return {
    colunas: grades[0].colunas.slice(0, nCol),
    alunos: [...alunos.values()],
    notaMaxima: Math.min(...grades.map((g) => g.notaMaxima)),
  };
}

/**
 * GET /api/provas/:id/geduc?bimestre=44&componente=123
 * Lê a grade de notas do Geduc (não grava) e junta com as notas da prova.
 * `componente` (componente curricular = IDTURMASDISP, ou "todos") troca a
 * grade lida; sem ele, vale o da prova.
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
    const valido = (c: string) => (c === TODOS_COMPONENTES ? componentes.length > 0 : componentes.some((x) => x.id === c));
    const pedidoComp = req.nextUrl.searchParams.get("componente") ?? "";
    const componente = valido(pedidoComp)
      ? pedidoComp
      : valido(prova.idDisciplina)
        ? prova.idDisciplina
        : prova.idDisciplina && prova.idDisciplina !== TODOS_COMPONENTES
          ? prova.idDisciplina
          : componentes[0]?.id ?? "";
    if (!componente) throw new ErroGeduc("Não encontrei o componente curricular desta turma no Geduc.", "validacao");
    const pedido = req.nextUrl.searchParams.get("bimestre") ?? "";
    const bimestre = bimestres.some((b) => b.id === pedido)
      ? pedido
      : bimestrePelaData(prova.dataProva, bimestres.map((b) => b.id));

    const ids = componente === TODOS_COMPONENTES ? componentes.map((c) => c.id) : [componente];
    const [grades, respostas] = await Promise.all([
      Promise.all(ids.map((c) => carregarNotas(s.geduc, { idTurma: prova.idTurma, idDisciplina: c, idBimestre: bimestre }))),
      listarRespostas(id),
    ]);
    const grade = grades.length === 1 ? grades[0] : juntarGrades(grades);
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
      componentes: componentes.length > 1 ? [...componentes, { id: TODOS_COMPONENTES, nome: NOME_TODOS_COMPONENTES }] : componentes,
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
    // componente curricular: um dos que o professor tem nesta turma no Geduc, ou "todos"
    const registro = await abrirRegistro(s.geduc, prova.idTurma);
    const pedidoComp = String(b.componente ?? "") || prova.idDisciplina;
    let componente: { id: string; nome: string } | null = null;
    let destinos: { id: string; nome: string }[];
    if (pedidoComp === TODOS_COMPONENTES) {
      if (registro.disciplinas.length === 0) throw new ErroGeduc("Não encontrei seus componentes nesta turma no Geduc.", "validacao");
      componente = { id: TODOS_COMPONENTES, nome: NOME_TODOS_COMPONENTES };
      destinos = registro.disciplinas;
    } else {
      componente = registro.disciplinas.find((c) => c.id === pedidoComp) ?? null;
      if (!componente) throw new ErroGeduc("Esse componente curricular não é seu nesta turma.", "validacao");
      destinos = [componente];
    }
    const ajustes = b.ajustes === undefined ? prova.notasAjustadas : validarAjustes(b.ajustes, prova);
    const escolhidos = new Set(Array.isArray(b.alunos) ? b.alunos.map(String) : []);

    await salvarEnvio(s.cpf, prova, ajustes, componente.id === prova.idDisciplina ? null : componente);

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

    // um componente de cada vez (a sessão do Geduc é uma só)
    let gravadas = 0;
    let esperadas = 0;
    const divergentes: string[] = [];
    const mensagens: string[] = [];
    for (const d of destinos) {
      const alvo = { idTurma: prova.idTurma, idDisciplina: d.id, idBimestre: bimestre };
      if (destinos.length === 1) {
        const r = await salvarNotas(s.geduc, alvo, coluna, notas);
        return NextResponse.json({ ok: true, ...r });
      }
      try {
        const r = await salvarNotas(s.geduc, alvo, coluna, notas);
        gravadas += r.gravadas;
        esperadas += r.esperadas;
        divergentes.push(...r.divergentes.map((n) => `${n} (${d.nome})`));
        if (r.mensagem) mensagens.push(`${d.nome}: ${r.mensagem}`);
      } catch (e) {
        if (e instanceof ErroGeduc && e.tipo === "sessao") throw e;
        esperadas += notas.size;
        divergentes.push(`${d.nome} inteiro (${e instanceof Error ? e.message : "erro"})`);
      }
    }
    return NextResponse.json({ ok: true, mensagem: mensagens.join(" "), gravadas, esperadas, divergentes });
  } catch (e) {
    return respostaErro(e);
  }
}
