import type { NomeIcone } from "@/components/Icone";

/**
 * CATÁLOGO DE MÓDULOS.
 *
 * A meta do produto: fazer TUDO que o Geduc faz, só que melhor. A chamada é
 * apenas o primeiro módulo pronto — aqui ficam todos os outros, cada um
 * com a classe/ação do Geduc que já mapeamos como ponto de entrada. Conforme
 * cada módulo é construído, vira `pronto: true` com sua `rota`.
 */
export interface Modulo {
  chave: string;
  nome: string;
  /** Uma linha do que o módulo faz (e, quando houver, o "melhor" nosso). */
  descricao: string;
  icone: NomeIcone;
  /** Cor "lápis de cor" do módulo (aba/borda do card). */
  cor: string;
  /** Classe Geduc que é o ponto de entrada (para construir o módulo). Vazio = módulo só nosso. */
  geducClass: string;
  /** Rota do nosso app quando o módulo está pronto. */
  rota: string | null;
  pronto: boolean;
  /** Destaque visual (o diferencial da vez). */
  destaque?: boolean;
}

export const MODULOS: Modulo[] = [
  {
    chave: "frequencia",
    nome: "Frequência",
    descricao: "Chamada aluno por aluno: um toque em presente, ausente ou justificada.",
    icone: "chamada",
    cor: "#1E7A6B",
    geducClass: "PresencaList",
    rota: "/chamada",
    pronto: true,
    destaque: true,
  },
  {
    chave: "provas",
    nome: "Provas e Gabaritos",
    descricao: "Marque o gabarito, imprima os cartões-resposta e corrija apontando a câmera.",
    icone: "prova",
    cor: "#5B4FA3",
    // módulo nosso (o Geduc não tem correção por cartão-resposta)
    geducClass: "",
    rota: "/prova",
    pronto: true,
    destaque: true,
  },
  {
    chave: "alunos",
    nome: "Alunos e Anotações",
    descricao: "Ficha de cada aluno: anotações, ocorrências, faltas e notas.",
    icone: "alunos",
    cor: "#1E8AA0",
    // módulo nosso (o Geduc não tem anotação do professor por aluno)
    geducClass: "",
    rota: "/alunos",
    pronto: true,
    destaque: true,
  },
  {
    chave: "atencao",
    nome: "Alunos em Atenção",
    descricao: "Quem está faltando, abaixo da média ou com ocorrências.",
    icone: "atencao",
    cor: "#C24D2C",
    // módulo nosso: junta chamadas, provas e anotações feitas no SIEG
    geducClass: "",
    rota: "/alunos/atencao",
    pronto: true,
    destaque: true,
  },
  {
    chave: "notas",
    nome: "Registrar Notas",
    descricao: "Lançar notas das avaliações do bimestre.",
    icone: "notas",
    cor: "#CF6A4C",
    geducClass: "RegNotasForm",
    rota: null,
    pronto: false,
  },
  {
    chave: "conteudo",
    nome: "Conteúdo / Plano de Aula",
    descricao: "Registrar objetos de conhecimento dados em aula.",
    icone: "conteudo",
    cor: "#3E6B9E",
    geducClass: "ConteudoList",
    rota: null,
    pronto: false,
  },
  {
    chave: "avaliacoes",
    nome: "Avaliações",
    descricao: "Sub-avaliações e composição da nota do bimestre.",
    icone: "avaliacoes",
    cor: "#E3A52E",
    geducClass: "AvaliacaoList",
    rota: null,
    pronto: false,
  },
  {
    chave: "fechamento-bim",
    nome: "Fechamento Bimestral",
    descricao: "Fechar as notas e médias do bimestre.",
    icone: "fechamento-bim",
    cor: "#6E8C3A",
    geducClass: "RegNotasbimForm",
    rota: null,
    pronto: false,
  },
  {
    chave: "fechamento-anual",
    nome: "Fechamento Anual",
    descricao: "Médias finais e resultado do ano letivo.",
    icone: "fechamento-anual",
    cor: "#C24D77",
    geducClass: "RegNotasFinaisForm",
    rota: null,
    pronto: false,
  },
  {
    chave: "conselho",
    nome: "Conselho de Classe",
    descricao: "Notas e pareceres do conselho de classe.",
    icone: "conselho",
    cor: "#8A5A86",
    geducClass: "NotasConselhoForm",
    rota: null,
    pronto: false,
  },
  {
    chave: "relacao-alunos",
    nome: "Relação de Alunos",
    descricao: "Lista e dados cadastrais dos alunos (relatório do Geduc).",
    icone: "alunos",
    cor: "#1E8AA0",
    geducClass: "AlunosReport",
    rota: null,
    pronto: false,
  },
  {
    chave: "pend-frequencia",
    nome: "Pendências de Frequência",
    descricao: "Aulas com chamada pendente de lançamento.",
    icone: "pend-frequencia",
    cor: "#E3A52E",
    geducClass: "PendenciasPresenca",
    rota: null,
    pronto: false,
  },
  {
    chave: "pend-conteudo",
    nome: "Pendências de Conteúdo",
    descricao: "Aulas com conteúdo pendente de registro.",
    icone: "pend-conteudo",
    cor: "#CF6A4C",
    geducClass: "PendenciasConteudo",
    rota: null,
    pronto: false,
  },
];
