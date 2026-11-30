/** Uma turma do professor, como aparece na tela de abertura do Geduc. */
export interface Turma {
  idTurma: string;
  nome: string;
}

/** Disciplina que o professor leciona numa turma (combo IDTURMASDISP). */
export interface Disciplina {
  id: string;
  nome: string;
}

/** Um bimestre (radio IDAVALIACOES). `atual` marca o que o Geduc já veio com check. */
export interface Bimestre {
  id: string;
  nome: string;
  atual: boolean;
}

/** O que a tela de registro oferece ao abrir, antes de carregar os alunos. */
export interface ContextoRegistro {
  idTurma: string;
  disciplinas: Disciplina[];
  bimestres: Bimestre[];
  /** Semana que o Geduc já preenche (formato dd/mm/aaaa). */
  dataInicioPadrao: string;
  dataFimPadrao: string;
}

/** A marcação de frequência de um aluno num dia. */
export type Registro = "P" | "F" | "FJ" | "";

/** Um aluno com o registro de frequência de um dia de aula específico. */
export interface AlunoDia {
  ordem: number;
  nome: string;
  idAluno: string;
  /** Dia da aula no formato aaaa-mm-dd, como o Geduc guarda. */
  diaReg: string;
  /** Id do registro de presença já existente no Geduc (atualizamos este). */
  idPresenca: string;
  registro: Registro;
}

/** Linha enviada de volta ao Geduc para salvar a chamada. */
export interface LinhaSalvar {
  idAluno: string;
  diaReg: string;
  idPresenca: string;
  registro: Registro;
}

/** Erro de negócio do Geduc (sessão expirada, senha inválida, aviso de data). */
export class ErroGeduc extends Error {
  constructor(
    message: string,
    readonly tipo: "sessao" | "credencial" | "validacao" | "desconhecido" = "desconhecido",
  ) {
    super(message);
    this.name = "ErroGeduc";
  }
}
