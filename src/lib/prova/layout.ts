/**
 * GEOMETRIA DO CARTÃO-RESPOSTA — fonte única da verdade.
 *
 * Quem desenha o cartão (FolhaResposta) e quem lê a foto (omr.ts) usam estas
 * mesmas medidas, em milímetros, numa folha A4 retrato (210 × 297).
 *
 * A leitura se apoia em 4 quadrados pretos nos cantos (os "marcadores"): o
 * centro de cada um vira um canto do sistema de coordenadas, então não importa
 * se a impressora reduziu a página ou se a foto saiu torta — tudo é relativo
 * aos marcadores. Um quadradinho extra ao lado do marcador superior-esquerdo
 * (a "orientação") diz qual lado é o de cima, então a folha pode ser
 * fotografada de cabeça para baixo ou deitada.
 */

export const PAGINA = { largura: 210, altura: 297 };

/** Lado do marcador de canto (quadrado preto sólido). */
export const LADO_MARCADOR = 10;

/** Centros dos marcadores, em sentido horário a partir do superior-esquerdo. */
export const MARCADORES: [number, number][] = [
  [15, 15],
  [195, 15],
  [195, 282],
  [15, 282],
];

/** Quadradinho de orientação (só existe perto do canto superior-esquerdo). */
export const ORIENTACAO = { x: 31, y: 15, lado: 6 };

/** Faixa de código: nº do aluno + código da prova + paridade. */
export const BITS_ALUNO = 7; // 1..127 (0 = folha em branco)
export const BITS_PROVA = 4;
export const TOTAL_BITS = BITS_ALUNO + BITS_PROVA + 1;
export const CODIGO = { y: 63, lado: 4, passo: 6.5 };

export const MAX_QUESTOES = 75;
export const MAX_ALUNOS = (1 << BITS_ALUNO) - 1; // 127
export const LETRAS = ["A", "B", "C", "D", "E"] as const;

/** Bolinhas: raio, distância entre alternativas e entre linhas. */
const RAIO = 2.6;
const PASSO_ALT = 7.4;
const PASSO_LINHA = 7.4;
const LARG_NUMERO = 10;
const GAP_COLUNAS = 9;
const Y_PRIMEIRA = 86;
const MAX_LINHAS = 24;

export interface Bolinha {
  questao: number; // 0-based
  alternativa: number; // 0-based (0 = A)
  x: number;
  y: number;
  r: number;
}

export interface LayoutCartao {
  bolinhas: Bolinha[][]; // [questão][alternativa]
  numeros: { questao: number; x: number; y: number }[];
  /** Cabeçalho das colunas (letras acima de cada coluna). */
  cabecalhos: { x: number; y: number; letra: string }[];
  codigo: { x: number; y: number; lado: number }[];
  passoLinha: number;
  passoAlt: number;
}

export function xCodigo(i: number): number {
  const larg = (TOTAL_BITS - 1) * CODIGO.passo;
  return PAGINA.largura / 2 - larg / 2 + i * CODIGO.passo + 18;
}

export function montarLayout(numQuestoes: number, numAlternativas: number): LayoutCartao {
  const n = Math.max(1, Math.min(MAX_QUESTOES, numQuestoes));
  const alts = Math.max(2, Math.min(5, numAlternativas));
  const colunas = Math.ceil(n / MAX_LINHAS);
  const linhas = Math.ceil(n / colunas);
  const largColuna = LARG_NUMERO + alts * PASSO_ALT;
  const largTotal = colunas * largColuna + (colunas - 1) * GAP_COLUNAS;
  const x0 = PAGINA.largura / 2 - largTotal / 2;

  const bolinhas: Bolinha[][] = [];
  const numeros: LayoutCartao["numeros"] = [];
  const cabecalhos: LayoutCartao["cabecalhos"] = [];

  for (let c = 0; c < colunas; c++) {
    const xc = x0 + c * (largColuna + GAP_COLUNAS);
    for (let a = 0; a < alts; a++) {
      cabecalhos.push({ x: xc + LARG_NUMERO + PASSO_ALT * (a + 0.5), y: Y_PRIMEIRA - 6.2, letra: LETRAS[a] });
    }
  }

  for (let q = 0; q < n; q++) {
    const c = Math.floor(q / linhas);
    const l = q % linhas;
    const xc = x0 + c * (largColuna + GAP_COLUNAS);
    const y = Y_PRIMEIRA + l * PASSO_LINHA;
    numeros.push({ questao: q, x: xc + LARG_NUMERO - 2.5, y });
    const linha: Bolinha[] = [];
    for (let a = 0; a < alts; a++) {
      linha.push({ questao: q, alternativa: a, x: xc + LARG_NUMERO + PASSO_ALT * (a + 0.5), y, r: RAIO });
    }
    bolinhas.push(linha);
  }

  const codigo = Array.from({ length: TOTAL_BITS }, (_, i) => ({ x: xCodigo(i), y: CODIGO.y, lado: CODIGO.lado }));
  return { bolinhas, numeros, cabecalhos, codigo, passoLinha: PASSO_LINHA, passoAlt: PASSO_ALT };
}

/** Código de 4 bits que amarra o cartão à prova (evita corrigir com a prova errada). */
export function codigoDaProva(idProva: string): number {
  let h = 0;
  for (let i = 0; i < idProva.length; i++) h = (h * 31 + idProva.charCodeAt(i)) >>> 0;
  return h % (1 << BITS_PROVA);
}

/** Monta os bits impressos: [aluno(7) | prova(4) | paridade]. */
export function bitsDoCodigo(numeroAluno: number, codProva: number): number[] {
  const bits: number[] = [];
  for (let i = 0; i < BITS_ALUNO; i++) bits.push((numeroAluno >> i) & 1);
  for (let i = 0; i < BITS_PROVA; i++) bits.push((codProva >> i) & 1);
  bits.push(bits.reduce((s, b) => s ^ b, 0)); // paridade par
  return bits;
}

export function lerCodigo(bits: number[]): { numero: number; codProva: number; paridadeOk: boolean } {
  let numero = 0;
  let codProva = 0;
  for (let i = 0; i < BITS_ALUNO; i++) numero |= (bits[i] ?? 0) << i;
  for (let i = 0; i < BITS_PROVA; i++) codProva |= (bits[BITS_ALUNO + i] ?? 0) << i;
  const paridade = bits.slice(0, TOTAL_BITS - 1).reduce((s, b) => s ^ b, 0);
  return { numero, codProva, paridadeOk: paridade === (bits[TOTAL_BITS - 1] ?? -1) };
}

// ==================================================================
// MOLDES — o que o leitor procura na foto
// ==================================================================

/**
 * Um molde descreve uma região com 4 marcadores nos cantos (em mm, origem no
 * canto superior-esquerdo da própria região) e tudo que há para ler dentro.
 * O leitor tenta todos os moldes, então a mesma câmera corrige tanto o cartão
 * A4 quanto o bloco de gabarito impresso no fim da prova.
 */
export interface Molde {
  tipo: "cartao" | "bloco";
  largura: number;
  altura: number;
  marcadores: [number, number][]; // TL, TR, BR, BL
  ladoMarcador: number;
  orientacao: { x: number; y: number; lado: number };
  layout: LayoutCartao;
}

export function moldeCartao(numQuestoes: number, numAlternativas: number): Molde {
  return {
    tipo: "cartao",
    largura: PAGINA.largura,
    altura: PAGINA.altura,
    marcadores: MARCADORES,
    ladoMarcador: LADO_MARCADOR,
    orientacao: ORIENTACAO,
    layout: montarLayout(numQuestoes, numAlternativas),
  };
}

/**
 * BLOCO DE GABARITO — vai no rodapé da última página da prova do professor.
 *
 *   ■ ▪  GABARITO              ▪▫▪▪▫▫▪▫▪▪▫▪  ■
 *        nº 12  Nome do aluno
 *        A B C D        A B C D        A B C D
 *     01 ○ ○ ○ ○     06 ○ ○ ○ ○     11 ○ ○ ○ ○
 *     …
 *   ■                                                        ■
 *
 * Linhas por coluna: múltiplo de 5 (como gabarito de papel: 01–05, 06–10…),
 * o menor que caiba na largura — o bloco fica baixo e largo.
 */
export const BLOCO = {
  marcador: 5,
  orient: 3.5,
  raio: 1.75,
  passoAlt: 4.8,
  passoLinha: 4.8,
  largNumero: 6.5,
  gapColunas: 3.5,
  margemX: 9, // do lado de fora até a primeira coluna
  yLetras: 12,
  yPrimeira: 16,
  codigoLado: 2.0,
  codigoPasso: 2.8,
  // linha de cima: marcador, orientação, faixa de código, marcador — nada mais.
  // 5 + 3,5 + 3,5 + 3 + (11 × 2,8 + 2) + 3,5 + 5 ≈ 56,3 mm
  larguraMin: 58,
  grupo: 5, // questões por bloco da coluna: colunas de 5, 10, 15…
};

/** Quantas colunas cabem numa largura (mm) — usado para o bloco não passar da página. */
function colunasQueCabem(larguraMax: number, alts: number): number {
  const larg = BLOCO.largNumero + alts * BLOCO.passoAlt;
  return Math.max(1, Math.floor((larguraMax - 2 * BLOCO.margemX + BLOCO.gapColunas) / (larg + BLOCO.gapColunas)));
}

export function moldeBloco(numQuestoes: number, numAlternativas: number, larguraMax = 186): Molde {
  const n = Math.max(1, Math.min(MAX_QUESTOES, numQuestoes));
  const alts = Math.max(2, Math.min(5, numAlternativas));
  const maxCols = colunasQueCabem(larguraMax, alts);
  // colunas sempre em múltiplos de 5 (5+5, 5+5+5, 10+10…), o menor que caiba na largura
  const linhas = n <= BLOCO.grupo ? n : Math.ceil(Math.ceil(n / maxCols) / BLOCO.grupo) * BLOCO.grupo;
  const colunas = Math.ceil(n / linhas);
  const largColuna = BLOCO.largNumero + alts * BLOCO.passoAlt;
  const largCols = colunas * largColuna + (colunas - 1) * BLOCO.gapColunas;
  const largura = Math.max(BLOCO.larguraMin, largCols + 2 * BLOCO.margemX);
  const yUltima = BLOCO.yPrimeira + (linhas - 1) * BLOCO.passoLinha;
  const altura = yUltima + 4.5;
  const x0 = largura / 2 - largCols / 2;
  const m = BLOCO.marcador / 2;

  const bolinhas: Bolinha[][] = [];
  const numeros: LayoutCartao["numeros"] = [];
  const cabecalhos: LayoutCartao["cabecalhos"] = [];
  for (let c = 0; c < colunas; c++) {
    const xc = x0 + c * (largColuna + BLOCO.gapColunas);
    for (let a = 0; a < alts; a++) {
      cabecalhos.push({ x: xc + BLOCO.largNumero + BLOCO.passoAlt * (a + 0.5), y: BLOCO.yLetras, letra: LETRAS[a] });
    }
  }
  for (let q = 0; q < n; q++) {
    const c = Math.floor(q / linhas);
    const l = q % linhas;
    const xc = x0 + c * (largColuna + BLOCO.gapColunas);
    const y = BLOCO.yPrimeira + l * BLOCO.passoLinha;
    numeros.push({ questao: q, x: xc + BLOCO.largNumero - 1.6, y });
    const linha: Bolinha[] = [];
    for (let a = 0; a < alts; a++) {
      linha.push({ questao: q, alternativa: a, x: xc + BLOCO.largNumero + BLOCO.passoAlt * (a + 0.5), y, r: BLOCO.raio });
    }
    bolinhas.push(linha);
  }

  // faixa de código na linha dos marcadores de cima, encostada à direita
  const xFimCodigo = largura - BLOCO.marcador - 3.5 - BLOCO.codigoLado / 2;
  const codigo = Array.from({ length: TOTAL_BITS }, (_, i) => ({
    x: xFimCodigo - (TOTAL_BITS - 1 - i) * BLOCO.codigoPasso,
    y: m,
    lado: BLOCO.codigoLado,
  }));

  return {
    tipo: "bloco",
    largura,
    altura,
    marcadores: [
      [m, m],
      [largura - m, m],
      [largura - m, altura - m],
      [m, altura - m],
    ],
    ladoMarcador: BLOCO.marcador,
    orientacao: { x: BLOCO.marcador + 3.5 + BLOCO.orient / 2, y: m, lado: BLOCO.orient },
    layout: { bolinhas, numeros, cabecalhos, codigo, passoLinha: BLOCO.passoLinha, passoAlt: BLOCO.passoAlt },
  };
}
