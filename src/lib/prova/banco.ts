import { supabaseAdmin } from "@/lib/supabase";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { LETRAS, MAX_ALUNOS, MAX_QUESTOES } from "./layout";
import { ANULADA, MULTIPLA, type AlunoProva, type Prova, type RespostaAluno, type ResumoProva } from "./tipos";

/**
 * Acesso às provas no Supabase. Tudo passa pelo servidor com a chave de
 * serviço, e TODA consulta filtra pelo CPF de quem está logado: um professor
 * nunca enxerga a prova de outro.
 */

interface LinhaProva {
  id: string;
  cpf: string;
  id_turma: string;
  nome_turma: string;
  id_disciplina: string;
  nome_disciplina: string;
  titulo: string;
  data_prova: string | null;
  num_questoes: number;
  num_alternativas: number;
  gabarito: string[];
  valor: number | string;
  alunos: AlunoProva[];
  criado_em: string;
}

function paraProva(l: LinhaProva): Prova {
  return {
    id: l.id,
    idTurma: l.id_turma,
    nomeTurma: l.nome_turma,
    idDisciplina: l.id_disciplina,
    nomeDisciplina: l.nome_disciplina,
    titulo: l.titulo,
    dataProva: l.data_prova,
    numQuestoes: l.num_questoes,
    numAlternativas: l.num_alternativas,
    gabarito: l.gabarito,
    valor: Number(l.valor),
    alunos: l.alunos ?? [],
    criadoEm: l.criado_em,
  };
}

/** Converte erro do Supabase numa mensagem que ajuda (tabela faltando etc.). */
function falha(e: { code?: string; message?: string } | null): never {
  const msg = e?.message ?? "";
  if (
    e?.code === "42P01" ||
    e?.code === "PGRST205" ||
    e?.code === "42501" ||
    /does not exist|could not find the table|permission denied/i.test(msg)
  ) {
    throw new ErroGeduc(
      "O banco ainda não tem as tabelas de provas. Rode o arquivo supabase/schema.sql no SQL Editor do Supabase.",
      "desconhecido",
    );
  }
  throw new Error(`Supabase: ${msg || "erro"}`);
}

// ------------------------------------------------------------------
// Validação do que chega do navegador
// ------------------------------------------------------------------

function validarGabarito(g: unknown, n: number, alts: number): string[] {
  const validas = new Set<string>(["", ANULADA, ...LETRAS.slice(0, alts)]);
  const arr = Array.isArray(g) ? g.map((x) => String(x ?? "").toUpperCase()) : [];
  const saida = Array.from({ length: n }, (_, i) => arr[i] ?? "");
  if (saida.some((x) => !validas.has(x))) throw new ErroGeduc("Gabarito com alternativa inválida.", "validacao");
  return saida;
}

function validarRespostas(r: unknown, n: number, alts: number): string[] {
  const validas = new Set<string>(["", MULTIPLA, ...LETRAS.slice(0, alts)]);
  const arr = Array.isArray(r) ? r.map((x) => String(x ?? "").toUpperCase()) : [];
  const saida = Array.from({ length: n }, (_, i) => arr[i] ?? "");
  if (saida.some((x) => !validas.has(x))) throw new ErroGeduc("Resposta inválida no cartão.", "validacao");
  return saida;
}

function texto(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

export interface NovaProva {
  idTurma: string;
  nomeTurma: string;
  idDisciplina: string;
  nomeDisciplina: string;
  titulo: string;
  dataProva: string | null;
  numQuestoes: number;
  numAlternativas: number;
  valor: number;
  gabarito: string[];
  alunos: AlunoProva[];
}

export function validarNovaProva(b: Record<string, unknown>): NovaProva {
  const idTurma = texto(b.idTurma, 20);
  if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
  const titulo = texto(b.titulo, 120);
  if (!titulo) throw new ErroGeduc("Dê um nome para a prova.", "validacao");
  const numQuestoes = Math.trunc(Number(b.numQuestoes));
  if (!(numQuestoes >= 1 && numQuestoes <= MAX_QUESTOES)) {
    throw new ErroGeduc(`A prova pode ter de 1 a ${MAX_QUESTOES} questões.`, "validacao");
  }
  const numAlternativas = Math.trunc(Number(b.numAlternativas));
  if (!(numAlternativas >= 2 && numAlternativas <= 5)) {
    throw new ErroGeduc("Escolha de 2 a 5 alternativas.", "validacao");
  }
  const valor = Number(b.valor ?? 10);
  if (!(valor > 0 && valor <= 1000)) throw new ErroGeduc("Valor da prova inválido.", "validacao");
  const dataProva = texto(b.dataProva, 10);
  if (dataProva && !/^\d{4}-\d{2}-\d{2}$/.test(dataProva)) throw new ErroGeduc("Data inválida.", "validacao");

  const brutos = Array.isArray(b.alunos) ? b.alunos : [];
  if (brutos.length > MAX_ALUNOS) throw new ErroGeduc(`Máximo de ${MAX_ALUNOS} alunos por prova.`, "validacao");
  const alunos: AlunoProva[] = brutos.map((a, i) => {
    const o = (a ?? {}) as Record<string, unknown>;
    return { numero: i + 1, idAluno: texto(o.idAluno, 30), nome: texto(o.nome, 120) };
  });

  return {
    idTurma,
    nomeTurma: texto(b.nomeTurma, 80),
    idDisciplina: texto(b.idDisciplina, 30),
    nomeDisciplina: texto(b.nomeDisciplina, 120),
    titulo,
    dataProva: dataProva || null,
    numQuestoes,
    numAlternativas,
    valor: Math.round(valor * 100) / 100,
    gabarito: validarGabarito(b.gabarito, numQuestoes, numAlternativas),
    alunos,
  };
}

// ------------------------------------------------------------------
// Consultas
// ------------------------------------------------------------------

export async function listarProvas(cpf: string, idTurma: string): Promise<ResumoProva[]> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("provas")
    .select("id, titulo, data_prova, nome_disciplina, num_questoes, gabarito, alunos, criado_em, prova_respostas(count)")
    .eq("cpf", cpf)
    .eq("id_turma", idTurma)
    .order("criado_em", { ascending: false });
  if (error) falha(error);
  return (data ?? []).map((l) => {
    const contagem = (l.prova_respostas as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
    return {
      id: l.id,
      titulo: l.titulo,
      dataProva: l.data_prova,
      nomeDisciplina: l.nome_disciplina,
      numQuestoes: l.num_questoes,
      corrigidas: contagem,
      totalAlunos: Array.isArray(l.alunos) ? l.alunos.length : 0,
      gabaritoCompleto: (l.gabarito as string[]).every((g) => g !== ""),
      criadoEm: l.criado_em,
    };
  });
}

export async function criarProva(cpf: string, p: NovaProva): Promise<string> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("provas")
    .insert({
      cpf,
      id_turma: p.idTurma,
      nome_turma: p.nomeTurma,
      id_disciplina: p.idDisciplina,
      nome_disciplina: p.nomeDisciplina,
      titulo: p.titulo,
      data_prova: p.dataProva,
      num_questoes: p.numQuestoes,
      num_alternativas: p.numAlternativas,
      gabarito: p.gabarito,
      valor: p.valor,
      alunos: p.alunos,
    })
    .select("id")
    .single();
  if (error) falha(error);
  return data!.id as string;
}

export async function buscarProva(cpf: string, id: string): Promise<Prova> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroGeduc("Prova não encontrada.", "validacao");
  const db = supabaseAdmin();
  const { data, error } = await db.from("provas").select("*").eq("id", id).eq("cpf", cpf).maybeSingle();
  if (error) falha(error);
  if (!data) throw new ErroGeduc("Prova não encontrada.", "validacao");
  return paraProva(data as LinhaProva);
}

export async function listarRespostas(provaId: string): Promise<RespostaAluno[]> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("prova_respostas")
    .select("numero, nome_aluno, respostas, lido_em")
    .eq("prova_id", provaId)
    .order("numero");
  if (error) falha(error);
  return (data ?? []).map((r) => ({ numero: r.numero, nome: r.nome_aluno, respostas: r.respostas, lidoEm: r.lido_em }));
}

/** Tamanho da página nas consultas grandes (o Supabase corta em 1000 linhas). */
const PAGINA = 1000;
/** Quantas provas por consulta de respostas (mantém a URL curta). */
const LOTE_PROVAS = 40;

/**
 * Tudo que o boletim da turma precisa: as provas do professor na turma
 * (completas) e as respostas de cada uma. Pagina as duas consultas para
 * nunca perder linha no corte de 1000 do Supabase.
 */
export async function carregarBoletim(
  cpf: string,
  idTurma: string,
): Promise<{ provas: Prova[]; respostas: Map<string, RespostaAluno[]> }> {
  if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
  const db = supabaseAdmin();

  const provas: Prova[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await db
      .from("provas")
      .select("*")
      .eq("cpf", cpf)
      .eq("id_turma", idTurma)
      .order("criado_em", { ascending: true })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) falha(error);
    provas.push(...(data ?? []).map((l) => paraProva(l as LinhaProva)));
    if (!data || data.length < PAGINA) break;
  }

  const respostas = new Map<string, RespostaAluno[]>(provas.map((p) => [p.id, []]));
  for (let i = 0; i < provas.length; i += LOTE_PROVAS) {
    const ids = provas.slice(i, i + LOTE_PROVAS).map((p) => p.id);
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await db
        .from("prova_respostas")
        .select("prova_id, numero, nome_aluno, respostas, lido_em")
        .in("prova_id", ids)
        .order("prova_id", { ascending: true })
        .order("numero", { ascending: true })
        .range(de, de + PAGINA - 1);
      if (error) falha(error);
      for (const r of data ?? []) {
        respostas.get(r.prova_id)?.push({ numero: r.numero, nome: r.nome_aluno, respostas: r.respostas, lidoEm: r.lido_em });
      }
      if (!data || data.length < PAGINA) break;
    }
  }
  return { provas, respostas };
}

export async function atualizarProva(cpf: string, id: string, b: Record<string, unknown>): Promise<void> {
  const p = await buscarProva(cpf, id);
  const mud: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (b.gabarito !== undefined) mud.gabarito = validarGabarito(b.gabarito, p.numQuestoes, p.numAlternativas);
  if (b.titulo !== undefined) {
    const t = texto(b.titulo, 120);
    if (!t) throw new ErroGeduc("Dê um nome para a prova.", "validacao");
    mud.titulo = t;
  }
  if (b.valor !== undefined) {
    const v = Number(b.valor);
    if (!(v > 0 && v <= 1000)) throw new ErroGeduc("Valor da prova inválido.", "validacao");
    mud.valor = Math.round(v * 100) / 100;
  }
  const db = supabaseAdmin();
  const { error } = await db.from("provas").update(mud).eq("id", id).eq("cpf", cpf);
  if (error) falha(error);
}

export async function apagarProva(cpf: string, id: string): Promise<void> {
  await buscarProva(cpf, id);
  const db = supabaseAdmin();
  const { error } = await db.from("provas").delete().eq("id", id).eq("cpf", cpf);
  if (error) falha(error);
}

export async function salvarResposta(cpf: string, id: string, b: Record<string, unknown>): Promise<void> {
  const p = await buscarProva(cpf, id);
  const numero = Math.trunc(Number(b.numero));
  const aluno = p.alunos.find((a) => a.numero === numero);
  let nome = aluno?.nome ?? "";
  if (!aluno) {
    // prova sem lista de alunos: o professor digita o nome; o nº é um avulso (>= 1000)
    if (p.alunos.length > 0 || !(numero >= 1000 && numero < 100000)) {
      throw new ErroGeduc("Aluno não encontrado nesta prova.", "validacao");
    }
    nome = texto(b.nome, 120);
    if (!nome) throw new ErroGeduc("Informe o nome do aluno.", "validacao");
  }
  const respostas = validarRespostas(b.respostas, p.numQuestoes, p.numAlternativas);
  const db = supabaseAdmin();
  const { error } = await db
    .from("prova_respostas")
    .upsert(
      { prova_id: id, numero, nome_aluno: nome, respostas, lido_em: new Date().toISOString() },
      { onConflict: "prova_id,numero" },
    );
  if (error) falha(error);
}

export async function apagarResposta(cpf: string, id: string, numero: number): Promise<void> {
  await buscarProva(cpf, id);
  const db = supabaseAdmin();
  const { error } = await db.from("prova_respostas").delete().eq("prova_id", id).eq("numero", numero);
  if (error) falha(error);
}
