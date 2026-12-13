/**
 * RESUMO DE CADA ALUNO DA TURMA — cálculo puro (sem banco, sem tela).
 *
 * Junta o que só o SIEG tem junto: as chamadas feitas aqui, as notas das
 * provas corrigidas aqui e as anotações do professor. Daí saem a ficha do
 * aluno e os "sinais de atenção" (quem está faltando, quem está abaixo da
 * média, quem acumula ocorrências).
 *
 * O aluno é o mesmo entre as fontes pelo id do Geduc; quem não tem id (prova
 * sem lista) é casado pelo nome — a mesma chave do boletim ("id:…"/"nome:…").
 */
import { mediaDoAluno, normalizarNome, MEDIA_ESCOLA, type Boletim, type ColunaBoletim } from "../prova/relatorio";
import { TODOS_COMPONENTES } from "../prova/tipos";

// ------------------------------------------------------------------
// Entradas
// ------------------------------------------------------------------

export type TipoAnotacao = "ocorrencia" | "elogio" | "responsavel" | "observacao";

export const TIPOS_ANOTACAO: { chave: TipoAnotacao; rotulo: string }[] = [
  { chave: "ocorrencia", rotulo: "Ocorrência" },
  { chave: "elogio", rotulo: "Elogio" },
  { chave: "responsavel", rotulo: "Responsável" },
  { chave: "observacao", rotulo: "Observação" },
];

export interface Anotacao {
  id: string;
  idAluno: string;
  nomeAluno: string;
  tipo: TipoAnotacao;
  texto: string;
  /** aaaa-mm-dd */
  data: string;
  criadoEm: string;
}

/** O mínimo de uma chamada salva que o resumo usa. */
export interface ChamadaEntrada {
  /** aaaa-mm-dd */
  dataAula: string;
  idDisciplina: string;
  nomeDisciplina: string;
  alunos: { idAluno: string; nome: string; diaReg?: string; registro: string }[];
}

// ------------------------------------------------------------------
// Saída
// ------------------------------------------------------------------

export interface FaltaAluno {
  data: string;
  disciplina: string;
  /** "F" falta, "FJ" falta justificada */
  registro: "F" | "FJ";
}

export interface NotaAluno {
  provaId: string;
  titulo: string;
  disciplina: string;
  dataProva: string | null;
  /** nota na escala da prova, ou "falta" (estava na lista e não tem cartão) */
  nota: number | "falta";
  valor: number;
}

export interface MediaDisciplina {
  disciplina: string;
  /** em 10; null se não fez nenhuma prova */
  media: number | null;
  feitas: number;
  semCartao: number;
}

export type TipoSinal = "faltas-seguidas" | "frequencia" | "media" | "sem-cartao" | "ocorrencias";

export interface Sinal {
  tipo: TipoSinal;
  texto: string;
  /** grave = precisa de atenção já (aparece em vermelho) */
  grave: boolean;
}

export interface ResumoAluno {
  chave: string;
  idAluno: string;
  nome: string;
  /** saiu da escola (o Geduc marca "(TRANSFERÊNCIA EXTERNA)" no nome): sem sinais de atenção */
  transferido: boolean;
  /** aulas com presença marcada nas chamadas do SIEG */
  aulas: number;
  faltas: number;
  justificadas: number;
  /** % de presença (FJ conta como presença); null sem aula registrada */
  frequenciaPct: number | null;
  /** faltas (F) seguidas nas aulas mais recentes */
  faltasSeguidas: number;
  /** as faltas, da mais recente para a mais antiga */
  listaFaltas: FaltaAluno[];
  notas: NotaAluno[];
  medias: MediaDisciplina[];
  /** da mais recente para a mais antiga */
  anotacoes: Anotacao[];
  sinais: Sinal[];
}

// ------------------------------------------------------------------
// Regras dos sinais (fáceis de ajustar)
// ------------------------------------------------------------------

/** Faltas seguidas que acendem o sinal. */
export const LIMITE_FALTAS_SEGUIDAS = 3;
/** Frequência mínima (a LDB exige 75%). */
export const FREQUENCIA_MINIMA = 75;
/** Só fala de frequência depois de tantas aulas registradas (antes disso é ruído). */
export const MIN_AULAS_FREQUENCIA = 8;
/** Provas sem cartão que acendem o sinal. */
export const LIMITE_SEM_CARTAO = 2;
/** Prova sem cartão só conta depois desses dias (dá tempo de corrigir). */
export const DIAS_PARA_CORRIGIR = 7;
/** Ocorrências recentes que acendem o sinal. */
export const LIMITE_OCORRENCIAS = 2;
export const DIAS_OCORRENCIAS = 30;
/** Abaixo disto a média é grave (em 10). */
export const MEDIA_GRAVE = 5;

// ------------------------------------------------------------------
// Transferência externa
// ------------------------------------------------------------------

/** O Geduc continua listando quem saiu, com "(TRANSFERÊNCIA EXTERNA)" no nome. */
export const TRANSFERENCIA = /\(\s*transfer[^)]*\)/i;

export function ehTransferido(nome: string): boolean {
  return TRANSFERENCIA.test(nome ?? "");
}

/** Nome sem a marca de transferência. */
export function limparNome(nome: string): string {
  return String(nome ?? "").replace(TRANSFERENCIA, "").replace(/\s{2,}/g, " ").trim();
}

// ------------------------------------------------------------------

function diasEntre(deIso: string, ateIso: string): number {
  const a = Date.parse(`${deIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${ateIso.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : 0;
}

function fmt(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

interface Acumulado {
  chave: string;
  idAluno: string;
  nome: string;
  transferido: boolean;
  aulas: { data: string; seq: number; disciplina: string; registro: string }[];
  anotacoes: Anotacao[];
}

export function montarResumoTurma(e: {
  chamadas: ChamadaEntrada[];
  boletim: Boletim;
  anotacoes: Anotacao[];
  /** aaaa-mm-dd de hoje */
  hoje: string;
}): ResumoAluno[] {
  const alunos = new Map<string, Acumulado>();
  const porNome = new Map<string, string>(); // nome normalizado → chave de quem tem id

  function aluno(idAluno: string, nomeBruto: string): Acumulado {
    const transferido = ehTransferido(nomeBruto);
    const nome = limparNome(nomeBruto);
    const nomeN = normalizarNome(nome);
    const chave = idAluno ? `id:${idAluno}` : porNome.get(nomeN) ?? `nome:${nomeN}`;
    let a = alunos.get(chave);
    if (!a && idAluno && alunos.has(`nome:${nomeN}`)) {
      // já tinha aparecido só pelo nome: promove para o id
      a = alunos.get(`nome:${nomeN}`)!;
      alunos.delete(`nome:${nomeN}`);
      a.chave = chave;
      a.idAluno = idAluno;
      alunos.set(chave, a);
    }
    if (!a) {
      a = { chave, idAluno, nome, transferido, aulas: [], anotacoes: [] };
      alunos.set(chave, a);
    }
    if (transferido) a.transferido = true;
    if (idAluno && nomeN && !porNome.has(nomeN)) porNome.set(nomeN, chave);
    return a;
  }

  // 1º: todos que têm id (para os só-nome casarem com eles)
  for (const l of e.boletim.linhas) if (l.idAluno) aluno(l.idAluno, l.nome);
  for (const c of e.chamadas) for (const x of c.alunos ?? []) if (x.idAluno) aluno(x.idAluno, x.nome);
  for (const n of e.anotacoes) if (n.idAluno) aluno(n.idAluno, n.nomeAluno);

  // chamadas: uma "aula" por linha marcada (aula dupla = duas aulas)
  let seq = 0;
  const chamadas = [...e.chamadas].sort((a, b) => a.dataAula.localeCompare(b.dataAula));
  for (const c of chamadas) {
    for (const x of c.alunos ?? []) {
      if (!x.idAluno && !normalizarNome(limparNome(x.nome))) continue;
      // registra a marca de transferência mesmo sem presença marcada
      const acc = aluno(x.idAluno, x.nome);
      if (x.registro !== "P" && x.registro !== "F" && x.registro !== "FJ") continue;
      acc.aulas.push({
        data: (x.diaReg || c.dataAula).slice(0, 10),
        seq: seq++,
        disciplina: c.nomeDisciplina,
        registro: x.registro,
      });
    }
  }

  for (const n of e.anotacoes) {
    if (!n.idAluno && !normalizarNome(n.nomeAluno)) continue;
    aluno(n.idAluno, n.nomeAluno).anotacoes.push(n);
  }

  // notas: as linhas do boletim, pela mesma chave
  const linhaBoletim = new Map(e.boletim.linhas.map((l) => [l.chave, l]));
  for (const l of e.boletim.linhas) if (!alunos.has(l.chave)) aluno(l.idAluno, l.nome);
  const porDisciplina = new Map<string, ColunaBoletim[]>();
  for (const c of e.boletim.colunas) {
    if (c.idDisciplina === TODOS_COMPONENTES) continue;
    const k = c.idDisciplina || c.nomeDisciplina;
    porDisciplina.set(k, [...(porDisciplina.get(k) ?? []), c]);
  }
  // prova de "Todos os componentes" conta na média de cada um (ou fica sozinha, se só houver ela)
  const deTodos = e.boletim.colunas.filter((c) => c.idDisciplina === TODOS_COMPONENTES);
  if (deTodos.length) {
    if (porDisciplina.size === 0) porDisciplina.set(TODOS_COMPONENTES, deTodos);
    else for (const [k, cols] of porDisciplina) porDisciplina.set(k, [...cols, ...deTodos]);
  }

  const saida: ResumoAluno[] = [];
  for (const a of alunos.values()) {
    // ---- frequência ----
    const aulas = [...a.aulas].sort((x, y) => x.data.localeCompare(y.data) || x.seq - y.seq);
    const faltas = aulas.filter((x) => x.registro === "F").length;
    const justificadas = aulas.filter((x) => x.registro === "FJ").length;
    let faltasSeguidas = 0;
    for (let i = aulas.length - 1; i >= 0 && aulas[i].registro === "F"; i--) faltasSeguidas++;
    const frequenciaPct = aulas.length ? Math.round(((aulas.length - faltas) / aulas.length) * 100) : null;
    const listaFaltas: FaltaAluno[] = aulas
      .filter((x) => x.registro !== "P")
      .reverse()
      .map((x) => ({ data: x.data, disciplina: x.disciplina, registro: x.registro as "F" | "FJ" }));

    // ---- notas ----
    const l = linhaBoletim.get(a.chave);
    const notas: NotaAluno[] = [];
    const medias: MediaDisciplina[] = [];
    let semCartaoVencido = 0;
    if (l) {
      for (const c of e.boletim.colunas) {
        const v = l.celulas[c.id];
        if (v === undefined || v === "fora") continue;
        notas.push({ provaId: c.id, titulo: c.titulo, disciplina: c.nomeDisciplina, dataProva: c.dataProva, nota: v, valor: c.valor });
        if (v === "falta" && c.dataProva && diasEntre(c.dataProva, e.hoje) >= DIAS_PARA_CORRIGIR) semCartaoVencido++;
      }
      for (const cols of porDisciplina.values()) {
        const m = mediaDoAluno(l, cols);
        if (m.feitas === 0 && m.faltas === 0) continue;
        medias.push({ disciplina: cols[0].nomeDisciplina, media: m.media, feitas: m.feitas, semCartao: m.faltas });
      }
    }
    notas.reverse(); // mais recente primeiro

    // ---- anotações ----
    const anotacoes = [...a.anotacoes].sort((x, y) => y.data.localeCompare(x.data) || y.criadoEm.localeCompare(x.criadoEm));
    const ocorrenciasRecentes = anotacoes.filter(
      (n) => n.tipo === "ocorrencia" && diasEntre(n.data, e.hoje) <= DIAS_OCORRENCIAS && diasEntre(n.data, e.hoje) >= 0,
    ).length;

    // ---- sinais ----
    const sinais: Sinal[] = [];
    // transferido: saiu da escola, não há o que acompanhar
    if (!a.transferido) {
      if (faltasSeguidas >= LIMITE_FALTAS_SEGUIDAS) {
        sinais.push({ tipo: "faltas-seguidas", texto: `Faltou as últimas ${faltasSeguidas} aulas`, grave: true });
      }
      if (frequenciaPct !== null && aulas.length >= MIN_AULAS_FREQUENCIA && frequenciaPct < FREQUENCIA_MINIMA) {
        sinais.push({ tipo: "frequencia", texto: `Frequência de ${frequenciaPct}% (mínimo ${FREQUENCIA_MINIMA}%)`, grave: true });
      }
      for (const m of medias) {
        if (m.media !== null && m.media < MEDIA_ESCOLA) {
          const disc = medias.length > 1 && m.disciplina ? ` em ${m.disciplina}` : "";
          sinais.push({ tipo: "media", texto: `Média ${fmt(m.media)}${disc} (abaixo de ${MEDIA_ESCOLA})`, grave: m.media < MEDIA_GRAVE });
        }
      }
      if (semCartaoVencido >= LIMITE_SEM_CARTAO) {
        sinais.push({ tipo: "sem-cartao", texto: `Sem nota em ${semCartaoVencido} provas`, grave: false });
      }
      if (ocorrenciasRecentes >= LIMITE_OCORRENCIAS) {
        sinais.push({ tipo: "ocorrencias", texto: `${ocorrenciasRecentes} ocorrências em ${DIAS_OCORRENCIAS} dias`, grave: false });
      }
    }

    saida.push({
      chave: a.chave,
      idAluno: a.idAluno,
      nome: a.nome,
      transferido: a.transferido,
      aulas: aulas.length,
      faltas,
      justificadas,
      frequenciaPct,
      faltasSeguidas,
      listaFaltas,
      notas,
      medias,
      anotacoes,
      sinais,
    });
  }

  return saida.sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR", { sensitivity: "base" }) || x.chave.localeCompare(y.chave));
}

/** Ordem da lista de atenção: mais sinais graves, depois mais sinais, depois nome. */
export function ordenarPorAtencao(alunos: ResumoAluno[]): ResumoAluno[] {
  const graves = (a: ResumoAluno) => a.sinais.filter((s) => s.grave).length;
  return alunos
    .filter((a) => !a.transferido && a.sinais.length > 0)
    .sort(
      (a, b) =>
        graves(b) - graves(a) || b.sinais.length - a.sinais.length || a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }),
    );
}

/** Chave de um aluno que veio só do Geduc (mesma regra do resumo). */
export function chaveDoAluno(idAluno: string, nome: string): string {
  return idAluno ? `id:${idAluno}` : `nome:${normalizarNome(limparNome(nome))}`;
}
