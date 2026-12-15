import { supabaseAdmin } from "@/lib/supabase";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { LETRAS, MAX_ALUNOS, MAX_QUESTOES } from "./layout";
import {
  ANULADA,
  MAX_ASSUNTO,
  MULTIPLA,
  type AlunoProva,
  type Prova,
  type ProvaAnterior,
  type RespostaAluno,
  type ResumoProva,
} from "./tipos";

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
  /** colunas da migração de 12/12/2026: podem não existir num banco antigo */
  assuntos?: string[] | null;
  origem_id?: string | null;
  /** coluna da migração das discursivas: pode não existir num banco antigo */
  valor_discursiva?: number | string | null;
  /** coluna da migração de 13/12/2026 (nota ajustada): pode não existir */
  notas_ajustadas?: Record<string, unknown> | null;
  /** coluna da migração de 15/12/2026 (trabalhos): pode não existir */
  tipo?: string | null;
  criado_em: string;
}

/** Linha de prova_respostas ("*": a coluna `discursiva` pode não existir ainda). */
interface LinhaResposta {
  prova_id?: string;
  numero: number;
  nome_aluno: string;
  respostas: string[];
  lido_em: string;
  discursiva?: number | string | null;
}

function paraResposta(r: LinhaResposta): RespostaAluno {
  const d = r.discursiva === null || r.discursiva === undefined ? null : Number(r.discursiva);
  return { numero: r.numero, nome: r.nome_aluno, respostas: r.respostas, lidoEm: r.lido_em, discursiva: Number.isFinite(d) ? d : null };
}

function paraProva(l: LinhaProva): Prova {
  return {
    id: l.id,
    tipo: l.tipo === "trabalho" ? "trabalho" : "prova",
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
    valorDiscursiva: Number(l.valor_discursiva ?? 0) || 0,
    alunos: l.alunos ?? [],
    assuntos: Array.from({ length: l.num_questoes }, (_, i) => l.assuntos?.[i] ?? ""),
    origemId: l.origem_id ?? null,
    notasAjustadas: lerAjustes(l.notas_ajustadas),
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

/** Um assunto por questão: texto curto, espaços simples. */
function validarAssuntos(a: unknown, n: number): string[] {
  const arr = Array.isArray(a) ? a : [];
  return Array.from({ length: n }, (_, i) => texto(arr[i], MAX_ASSUNTO).replace(/\s+/g, " "));
}

/** Erro de coluna que ainda não existe (migração de 12/12/2026 não rodada). */
function semMigracao(e: { code?: string; message?: string } | null): boolean {
  return e?.code === "42703" || e?.code === "PGRST204" || /column .* does not exist|could not find the .* column/i.test(e?.message ?? "");
}

/** {"nº": nota} do banco → só números válidos. */
function lerAjustes(j: Record<string, unknown> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!j || typeof j !== "object") return out;
  for (const [k, v] of Object.entries(j)) {
    const n = Number(v);
    if (/^\d+$/.test(k) && v !== null && v !== "" && Number.isFinite(n)) out[k] = n;
  }
  return out;
}

const AVISO_MIGRACAO_AJUSTE =
  "O banco ainda não tem a coluna da nota ajustada. Rode o arquivo supabase/migracao-2026-12-13-ajuste.sql no SQL Editor do Supabase.";

/**
 * Notas ajustadas vindas da tela de envio: {"nº do aluno": nota}. Só alunos
 * da lista da prova; de 0 até o maior entre 10 e o valor da prova (o limite
 * exato do Geduc é conferido de novo na hora de gravar lá).
 */
export function validarAjustes(b: unknown, p: Prova): Record<string, number> {
  const out: Record<string, number> = {};
  if (b === null || b === undefined) return out;
  if (typeof b !== "object" || Array.isArray(b)) throw new ErroGeduc("Notas ajustadas inválidas.", "validacao");
  const numeros = new Set(p.alunos.map((a) => String(a.numero)));
  const teto = Math.max(10, p.valor);
  for (const [k, v] of Object.entries(b as Record<string, unknown>)) {
    if (v === null || v === undefined || v === "") continue;
    if (!numeros.has(k)) throw new ErroGeduc("Nota ajustada de um aluno que não está na prova.", "validacao");
    const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > teto) {
      throw new ErroGeduc(`A nota ajustada vai de 0 a ${String(teto).replace(".", ",")}.`, "validacao");
    }
    out[k] = Math.round(n * 100) / 100;
  }
  return out;
}

/**
 * Grava as notas ajustadas da prova (substitui as anteriores) e, se mudou, o
 * componente curricular. Sem a migração: só reclama se houver ajuste a gravar.
 */
export async function salvarEnvio(
  cpf: string,
  p: Prova,
  ajustes: Record<string, number>,
  componente: { id: string; nome: string } | null,
): Promise<void> {
  const db = supabaseAdmin();
  const mud: Record<string, unknown> = {};
  const iguais = (a: Record<string, number>, b: Record<string, number>) =>
    Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);
  if (!iguais(ajustes, p.notasAjustadas)) mud.notas_ajustadas = ajustes;
  if (componente && componente.id !== p.idDisciplina) {
    mud.id_disciplina = componente.id;
    mud.nome_disciplina = componente.nome;
  }
  if (Object.keys(mud).length === 0) return;
  mud.atualizado_em = new Date().toISOString();
  const { error } = await db.from("provas").update(mud).eq("id", p.id).eq("cpf", cpf);
  if (error) {
    if (semMigracao(error)) throw new ErroGeduc(AVISO_MIGRACAO_AJUSTE, "desconhecido");
    falha(error);
  }
}

const AVISO_MIGRACAO_DISCURSIVA =
  "O banco ainda não tem as colunas das discursivas. Rode o arquivo supabase/migracao-2026-12-12-discursiva.sql no SQL Editor do Supabase.";

/** Valor da parte discursiva: 0 (sem discursiva) até menos que o total da prova. */
function validarValorDiscursiva(v: unknown, valorTotal: number): number {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw new ErroGeduc("Valor das discursivas inválido.", "validacao");
  if (n > 0 && n >= valorTotal) throw new ErroGeduc("As discursivas têm que valer menos que a prova inteira.", "validacao");
  return Math.round(n * 100) / 100;
}

/** Nota das discursivas de um aluno: null (não lançada) ou de 0 até o valor delas. */
export function validarNotaDiscursiva(v: unknown, valorDiscursiva: number): number | null {
  if (v === null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > valorDiscursiva + 1e-9) {
    throw new ErroGeduc(`A nota das discursivas vai de 0 a ${String(valorDiscursiva).replace(".", ",")}.`, "validacao");
  }
  return Math.round(n * 100) / 100;
}

const AVISO_MIGRACAO =
  "O banco ainda não tem as colunas do banco de questões. Rode o arquivo supabase/migracao-2026-12-12.sql no SQL Editor do Supabase.";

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
  valorDiscursiva: number;
  gabarito: string[];
  alunos: AlunoProva[];
  assuntos: string[];
  /** prova de onde esta foi copiada (conferida no criarProva) */
  origemId: string | null;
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
    valorDiscursiva: validarValorDiscursiva(b.valorDiscursiva, valor),
    gabarito: validarGabarito(b.gabarito, numQuestoes, numAlternativas),
    alunos,
    assuntos: validarAssuntos(b.assuntos, numQuestoes),
    origemId: /^[0-9a-f-]{36}$/i.test(String(b.origemId ?? "")) ? String(b.origemId) : null,
  };
}

// ------------------------------------------------------------------
// Consultas
// ------------------------------------------------------------------

export async function listarProvas(cpf: string, idTurma: string): Promise<ResumoProva[]> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("provas")
    // "*" e não colunas nomeadas: funciona antes e depois da migração dos trabalhos
    .select("*, prova_respostas(count)")
    .eq("cpf", cpf)
    .eq("id_turma", idTurma)
    .order("criado_em", { ascending: false });
  if (error) falha(error);
  return (data ?? []).map((l) => {
    const contagem = (l.prova_respostas as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
    return {
      id: l.id,
      tipo: l.tipo === "trabalho" ? "trabalho" : "prova",
      titulo: l.titulo,
      dataProva: l.data_prova,
      nomeDisciplina: l.nome_disciplina,
      numQuestoes: l.num_questoes,
      valor: Number(l.valor),
      corrigidas: contagem,
      comNota: Object.keys(lerAjustes(l.notas_ajustadas)).length,
      totalAlunos: Array.isArray(l.alunos) ? l.alunos.length : 0,
      gabaritoCompleto: (l.gabarito as string[]).every((g) => g !== ""),
      criadoEm: l.criado_em,
    };
  });
}

const AVISO_MIGRACAO_TRABALHO =
  "O banco ainda não tem a coluna dos trabalhos. Rode o arquivo supabase/migracao-2026-12-15-trabalhos.sql no SQL Editor do Supabase.";

export interface NovoTrabalho {
  idTurma: string;
  nomeTurma: string;
  idDisciplina: string;
  nomeDisciplina: string;
  titulo: string;
  dataProva: string | null;
  valor: number;
  alunos: AlunoProva[];
}

export function validarNovoTrabalho(b: Record<string, unknown>): NovoTrabalho {
  const idTurma = texto(b.idTurma, 20);
  if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
  const titulo = texto(b.titulo, 120);
  if (!titulo) throw new ErroGeduc("Dê um nome para o trabalho.", "validacao");
  const valor = Number(b.valor ?? 10);
  if (!(valor > 0 && valor <= 1000)) throw new ErroGeduc("Valor do trabalho inválido.", "validacao");
  const dataProva = texto(b.dataProva, 10);
  if (dataProva && !/^\d{4}-\d{2}-\d{2}$/.test(dataProva)) throw new ErroGeduc("Data inválida.", "validacao");
  const brutos = Array.isArray(b.alunos) ? b.alunos : [];
  if (brutos.length === 0) throw new ErroGeduc("Sem a lista de alunos da turma.", "validacao");
  if (brutos.length > MAX_ALUNOS) throw new ErroGeduc(`Máximo de ${MAX_ALUNOS} alunos.`, "validacao");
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
    valor: Math.round(valor * 100) / 100,
    alunos,
  };
}

/** Trabalho: uma linha em `provas` com tipo "trabalho", sem gabarito (a nota é digitada). */
export async function criarTrabalho(cpf: string, t: NovoTrabalho): Promise<string> {
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("provas")
    .insert({
      cpf,
      tipo: "trabalho",
      id_turma: t.idTurma,
      nome_turma: t.nomeTurma,
      id_disciplina: t.idDisciplina,
      nome_disciplina: t.nomeDisciplina,
      titulo: t.titulo,
      data_prova: t.dataProva,
      num_questoes: 1,
      num_alternativas: 2,
      gabarito: [ANULADA],
      valor: t.valor,
      alunos: t.alunos,
    })
    .select("id")
    .single();
  if (error) {
    if (semMigracao(error)) throw new ErroGeduc(AVISO_MIGRACAO_TRABALHO, "desconhecido");
    falha(error);
  }
  return data!.id as string;
}

/** Notas do trabalho: {"nº do aluno": nota}, de 0 até o valor do trabalho. */
export async function salvarNotasTrabalho(cpf: string, id: string, b: unknown): Promise<Record<string, number>> {
  const p = await buscarProva(cpf, id);
  if (p.tipo !== "trabalho") throw new ErroGeduc("Isso não é um trabalho.", "validacao");
  const notas = validarAjustes(b, p);
  for (const n of Object.values(notas)) {
    if (n > p.valor) throw new ErroGeduc(`A nota vai de 0 a ${String(p.valor).replace(".", ",")}.`, "validacao");
  }
  const db = supabaseAdmin();
  const { error } = await db
    .from("provas")
    .update({ notas_ajustadas: notas, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .eq("cpf", cpf);
  if (error) {
    if (semMigracao(error)) throw new ErroGeduc(AVISO_MIGRACAO_AJUSTE, "desconhecido");
    falha(error);
  }
  return notas;
}

export async function criarProva(cpf: string, p: NovaProva): Promise<string> {
  // copiada de outra prova: tem que ser do mesmo professor; guarda a "raiz"
  // (a primeira de todas), para a comparação entre turmas juntar a família toda
  let origemId: string | null = null;
  if (p.origemId) {
    const base = await buscarProva(cpf, p.origemId);
    origemId = base.origemId ?? base.id;
  }
  const extras: Record<string, unknown> = {};
  // só manda as colunas novas quando há o que guardar: assim, antes da
  // migração, criar prova do jeito de sempre continua funcionando
  if (p.assuntos.some(Boolean)) extras.assuntos = p.assuntos;
  if (origemId) extras.origem_id = origemId;
  if (p.valorDiscursiva > 0) extras.valor_discursiva = p.valorDiscursiva;

  const db = supabaseAdmin();
  const { data, error } = await db
    .from("provas")
    .insert({
      ...extras,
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
  if (error) {
    if (semMigracao(error)) {
      throw new ErroGeduc(/discursiva/i.test(error.message ?? "") ? AVISO_MIGRACAO_DISCURSIVA : AVISO_MIGRACAO, "desconhecido");
    }
    falha(error);
  }
  return data!.id as string;
}

/**
 * Todas as provas do professor, de todas as turmas (para começar uma prova
 * nova a partir de uma antiga). A mais recente primeiro.
 */
export async function listarProvasAnteriores(cpf: string): Promise<ProvaAnterior[]> {
  const db = supabaseAdmin();
  const saida: ProvaAnterior[] = [];
  for (let de = 0; ; de += PAGINA) {
    // "*" e não colunas nomeadas: funciona antes e depois da migração
    const { data, error } = await db
      .from("provas")
      .select("*")
      .eq("cpf", cpf)
      .order("criado_em", { ascending: false })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) falha(error);
    for (const l of (data ?? []) as LinhaProva[]) {
      if (l.tipo === "trabalho") continue;
      saida.push({
        id: l.id,
        titulo: l.titulo,
        nomeTurma: l.nome_turma,
        nomeDisciplina: l.nome_disciplina,
        dataProva: l.data_prova,
        numQuestoes: l.num_questoes,
        numAlternativas: l.num_alternativas,
        valor: Number(l.valor),
        valorDiscursiva: Number(l.valor_discursiva ?? 0) || 0,
        gabaritoCompleto: (l.gabarito ?? []).every((g) => g !== ""),
        temAssuntos: (l.assuntos ?? []).some(Boolean),
        criadoEm: l.criado_em,
      });
    }
    if (!data || data.length < PAGINA) break;
  }
  return saida;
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
    // "*" e não colunas nomeadas: funciona antes e depois da migração das discursivas
    .select("*")
    .eq("prova_id", provaId)
    .order("numero");
  if (error) falha(error);
  return ((data ?? []) as LinhaResposta[]).map(paraResposta);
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
  return carregarProvasComRespostas(cpf, idTurma);
}

/**
 * As provas do professor (de uma turma, ou de todas com `idTurma` null) e as
 * respostas de cada uma. Pagina as duas consultas para nunca perder linha no
 * corte de 1000 do Supabase.
 */
export async function carregarProvasComRespostas(
  cpf: string,
  idTurma: string | null,
): Promise<{ provas: Prova[]; respostas: Map<string, RespostaAluno[]> }> {
  const db = supabaseAdmin();

  const provas: Prova[] = [];
  for (let de = 0; ; de += PAGINA) {
    let consulta = db.from("provas").select("*").eq("cpf", cpf);
    if (idTurma !== null) consulta = consulta.eq("id_turma", idTurma);
    const { data, error } = await consulta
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
        .select("*")
        .in("prova_id", ids)
        .order("prova_id", { ascending: true })
        .order("numero", { ascending: true })
        .range(de, de + PAGINA - 1);
      if (error) falha(error);
      for (const r of (data ?? []) as LinhaResposta[]) {
        respostas.get(r.prova_id!)?.push(paraResposta(r));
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
  if (b.dataProva !== undefined) {
    const d = texto(b.dataProva, 10);
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new ErroGeduc("Data inválida.", "validacao");
    mud.data_prova = d || null;
  }
  if (b.assuntos !== undefined) mud.assuntos = validarAssuntos(b.assuntos, p.numQuestoes);
  if (b.valorDiscursiva !== undefined) {
    const total = typeof mud.valor === "number" ? mud.valor : p.valor;
    const nv = validarValorDiscursiva(b.valorDiscursiva, total);
    // diminuir o valor não pode deixar nota lançada acima dele (zerar = prova sem discursiva: as notas ficam guardadas)
    if (nv > 0 && nv < p.valorDiscursiva) {
      const db = supabaseAdmin();
      const { data, error } = await db.from("prova_respostas").select("*").eq("prova_id", id).gt("discursiva", nv).limit(1);
      if (error && !semMigracao(error)) falha(error);
      if (data?.length) {
        throw new ErroGeduc(
          `Há aluno com nota das discursivas acima de ${String(nv).replace(".", ",")}. Corrija essas notas antes de diminuir o valor.`,
          "validacao",
        );
      }
    }
    mud.valor_discursiva = nv;
  } else if (typeof mud.valor === "number" && p.valorDiscursiva > 0 && p.valorDiscursiva >= mud.valor) {
    throw new ErroGeduc("As discursivas têm que valer menos que a prova inteira.", "validacao");
  }
  const db = supabaseAdmin();
  const { error } = await db.from("provas").update(mud).eq("id", id).eq("cpf", cpf);
  if (error) {
    if (semMigracao(error)) {
      throw new ErroGeduc(/discursiva/i.test(error.message ?? "") ? AVISO_MIGRACAO_DISCURSIVA : AVISO_MIGRACAO, "desconhecido");
    }
    falha(error);
  }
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
  const linha: Record<string, unknown> = { prova_id: id, numero, nome_aluno: nome, respostas, lido_em: new Date().toISOString() };
  // discursiva: número = grava; null = apaga; ausente = mantém a que já estava
  // (reler o cartão com a linha da discursiva em branco não apaga a nota lançada no app)
  if (b.discursiva !== undefined) {
    if (!(p.valorDiscursiva > 0)) throw new ErroGeduc("Esta prova não tem discursivas.", "validacao");
    linha.discursiva = validarNotaDiscursiva(b.discursiva, p.valorDiscursiva);
  }
  const db = supabaseAdmin();
  const { error } = await db.from("prova_respostas").upsert(linha, { onConflict: "prova_id,numero" });
  if (error) {
    if (semMigracao(error)) throw new ErroGeduc(AVISO_MIGRACAO_DISCURSIVA, "desconhecido");
    falha(error);
  }
}

/** Lança (ou apaga, com null) só a nota das discursivas de um aluno já corrigido. */
export async function salvarDiscursiva(cpf: string, id: string, numeroBruto: unknown, valor: unknown): Promise<void> {
  const p = await buscarProva(cpf, id);
  if (!(p.valorDiscursiva > 0)) throw new ErroGeduc("Esta prova não tem discursivas.", "validacao");
  const numero = Math.trunc(Number(numeroBruto));
  const nota = validarNotaDiscursiva(valor, p.valorDiscursiva);
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("prova_respostas")
    .update({ discursiva: nota })
    .eq("prova_id", id)
    .eq("numero", numero)
    .select("numero");
  if (error) {
    if (semMigracao(error)) throw new ErroGeduc(AVISO_MIGRACAO_DISCURSIVA, "desconhecido");
    falha(error);
  }
  if (!data?.length) throw new ErroGeduc("Corrija as objetivas deste aluno antes de lançar a discursiva.", "validacao");
}

export async function apagarResposta(cpf: string, id: string, numero: number): Promise<void> {
  await buscarProva(cpf, id);
  const db = supabaseAdmin();
  const { error } = await db.from("prova_respostas").delete().eq("prova_id", id).eq("numero", numero);
  if (error) falha(error);
}
