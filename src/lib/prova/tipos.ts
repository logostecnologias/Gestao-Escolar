/** Aluno como ficou gravado na prova: o `numero` é o que vai impresso no cartão. */
export interface AlunoProva {
  numero: number;
  idAluno: string;
  nome: string;
}

/**
 * Componente curricular "Todos": a prova vale para todos os componentes que o
 * professor tem na turma (ex.: a mesma nota em Português e Redação). O envio
 * ao Geduc grava a nota em cada um deles.
 */
export const TODOS_COMPONENTES = "todos";
export const NOME_TODOS_COMPONENTES = "Todos os componentes";

/** "prova" (cartão-resposta) ou "trabalho" (seminário, trabalho etc.: nota digitada) */
export type TipoAvaliacao = "prova" | "trabalho";

export interface Prova {
  id: string;
  tipo: TipoAvaliacao;
  idTurma: string;
  nomeTurma: string;
  idDisciplina: string;
  nomeDisciplina: string;
  titulo: string;
  /** aaaa-mm-dd ou null */
  dataProva: string | null;
  numQuestoes: number;
  numAlternativas: number;
  /** 'A'..'E', '' (não definida) ou '*' (anulada — vale para todos). */
  gabarito: string[];
  /** valor TOTAL da prova (objetivas + discursivas) */
  valor: number;
  /**
   * Quanto valem, somadas, as questões discursivas (0 = prova só de objetivas).
   * As objetivas valem `valor - valorDiscursiva`. A nota das discursivas é UMA
   * por aluno — a soma de todas — pintada no gabarito (até 10) ou lançada no app.
   */
  valorDiscursiva: number;
  alunos: AlunoProva[];
  /** Assunto de cada questão (banco de questões); '' = sem assunto. Mesmo tamanho do gabarito. */
  assuntos: string[];
  /** Prova da qual esta foi copiada (para comparar turmas), ou null. */
  origemId: string | null;
  /**
   * Nota ajustada pelo professor ao enviar ao Geduc (ponto extra, segunda
   * chamada…): nº do aluno → NOTA FINAL. Vale no Geduc e no boletim no lugar
   * da nota do cartão. Vazio = nenhum ajuste.
   */
  notasAjustadas: Record<string, number>;
  criadoEm: string;
}

/** Uma prova qualquer do professor (de qualquer turma), para reaproveitar. */
export interface ProvaAnterior {
  id: string;
  titulo: string;
  nomeTurma: string;
  nomeDisciplina: string;
  dataProva: string | null;
  numQuestoes: number;
  numAlternativas: number;
  valor: number;
  valorDiscursiva: number;
  gabaritoCompleto: boolean;
  temAssuntos: boolean;
  criadoEm: string;
}

/** Tamanho máximo do assunto de uma questão. */
export const MAX_ASSUNTO = 80;

export interface ResumoProva {
  id: string;
  tipo: TipoAvaliacao;
  valor: number;
  /** trabalhos: quantos alunos já têm nota */
  comNota: number;
  titulo: string;
  dataProva: string | null;
  nomeDisciplina: string;
  numQuestoes: number;
  corrigidas: number;
  totalAlunos: number;
  gabaritoCompleto: boolean;
  criadoEm: string;
}

/** Cartão lido de um aluno. 'A'..'E', '' (em branco) ou '#' (mais de uma marcada). */
export interface RespostaAluno {
  numero: number;
  nome: string;
  respostas: string[];
  lidoEm: string;
  /** soma das discursivas do aluno; null/ausente = ainda não lançada */
  discursiva?: number | null;
}

export interface Correcao {
  acertos: number;
  /** questões que contam (com gabarito definido) */
  validas: number;
  /** nota final: objetivas + discursivas (sem discursiva lançada, só as objetivas) */
  nota: number;
  /** por questão: true acertou, false errou, null não conta */
  porQuestao: (boolean | null)[];
  /** parte das objetivas (vale `valor - valorDiscursiva`) */
  notaObjetiva: number;
  /** nota das discursivas, ou null se a prova não tem ou ainda não foi lançada */
  discursiva: number | null;
  /** a prova tem discursivas e a nota delas ainda não foi lançada */
  discursivaPendente: boolean;
}

export const ANULADA = "*";
export const MULTIPLA = "#";

/**
 * Corrige um aluno. `valor` é o total da prova; com discursivas, as objetivas
 * valem `valor - valorDiscursiva` e a nota final soma a das discursivas.
 * Discursiva não lançada: a nota fica só com as objetivas e `discursivaPendente`.
 */
export function corrigir(
  gabarito: string[],
  respostas: string[],
  valor: number,
  valorDiscursiva = 0,
  discursiva: number | null | undefined = null,
): Correcao {
  let acertos = 0;
  let validas = 0;
  const porQuestao = gabarito.map((g, i) => {
    if (!g) return null;
    validas++;
    const ok = g === ANULADA || respostas[i] === g;
    if (ok) acertos++;
    return ok;
  });
  const temDisc = valorDiscursiva > 0;
  const valorObj = Math.max(0, valor - (temDisc ? valorDiscursiva : 0));
  const notaObjetiva = validas ? Math.round((valorObj * acertos * 10) / validas) / 10 : 0;
  const disc = temDisc && typeof discursiva === "number" && Number.isFinite(discursiva) ? discursiva : null;
  const nota = Math.round((notaObjetiva + (disc ?? 0)) * 100) / 100;
  return { acertos, validas, nota, porQuestao, notaObjetiva, discursiva: disc, discursivaPendente: temDisc && disc === null };
}

/** "2,5" / "10" */
export function formatarNota(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
