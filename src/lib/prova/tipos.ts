/** Aluno como ficou gravado na prova: o `numero` é o que vai impresso no cartão. */
export interface AlunoProva {
  numero: number;
  idAluno: string;
  nome: string;
}

export interface Prova {
  id: string;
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
  valor: number;
  alunos: AlunoProva[];
  /** Assunto de cada questão (banco de questões); '' = sem assunto. Mesmo tamanho do gabarito. */
  assuntos: string[];
  /** Prova da qual esta foi copiada (para comparar turmas), ou null. */
  origemId: string | null;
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
  gabaritoCompleto: boolean;
  temAssuntos: boolean;
  criadoEm: string;
}

/** Tamanho máximo do assunto de uma questão. */
export const MAX_ASSUNTO = 80;

export interface ResumoProva {
  id: string;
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
}

export interface Correcao {
  acertos: number;
  /** questões que contam (com gabarito definido) */
  validas: number;
  nota: number;
  /** por questão: true acertou, false errou, null não conta */
  porQuestao: (boolean | null)[];
}

export const ANULADA = "*";
export const MULTIPLA = "#";

export function corrigir(gabarito: string[], respostas: string[], valor: number): Correcao {
  let acertos = 0;
  let validas = 0;
  const porQuestao = gabarito.map((g, i) => {
    if (!g) return null;
    validas++;
    const ok = g === ANULADA || respostas[i] === g;
    if (ok) acertos++;
    return ok;
  });
  const nota = validas ? Math.round((valor * acertos * 10) / validas) / 10 : 0;
  return { acertos, validas, nota, porQuestao };
}

/** "2,5" / "10" */
export function formatarNota(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}
