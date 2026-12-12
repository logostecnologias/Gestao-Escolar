/**
 * LEITOR ÓPTICO (OMR) do cartão-resposta — sem OpenCV, sem servidor.
 *
 * Roda no navegador do professor (iPhone incluso) sobre uma imagem em tons de
 * cinza. O núcleo não depende do DOM, então dá para testar em Node.
 *
 *  1. Limiar adaptativo (média local por imagem integral): separa tinta do
 *     papel mesmo com sombra ou luz desigual.
 *  2. Componentes conectados: cada mancha escura vira um candidato. Os
 *     marcadores são reconhecidos por serem "quadrados cheios" — pelo momento
 *     de segunda ordem, que não muda com a rotação da folha.
 *  3. Escolhe os 4 marcadores que formam o maior quadrilátero convexo e testa
 *     as 4 rotações possíveis pelo quadradinho de orientação.
 *  4. Homografia (mm → pixel) e amostragem do miolo de cada bolinha,
 *     comparando com o papel ao redor.
 */
import {
  LETRAS,
  MAX_DISCURSIVA_PAPEL,
  lerCodigo,
  maximoDiscursivaPapel,
  moldeBloco,
  moldeCartao,
  type LayoutCartao,
  type Molde,
} from "./layout";

export interface ImagemCinza {
  dados: Uint8ClampedArray | Uint8Array;
  largura: number;
  altura: number;
}

export interface Ponto {
  x: number;
  y: number;
}

/** Marcação lida de uma questão: letra, "" (em branco) ou "#" (mais de uma). */
export type Marcacao = string;

export interface ResultadoLeitura {
  /** Cantos detectados (na ordem TL, TR, BR, BL do cartão). */
  cantos: Ponto[];
  /** O que foi lido: o cartão A4 ou o bloco no fim da prova. */
  tipo: Molde["tipo"];
  respostas: Marcacao[];
  /** Quanto o "preenchimento" de cada questão se destacou (0..1). */
  confianca: number[];
  /**
   * Questões com marca fraca (lápis claro, X, risco, ponto, pintura falhada):
   * a letra vem lida, mas o professor precisa conferir na foto.
   */
  fracas?: boolean[];
  /**
   * Linha da nota das discursivas, se o cartão lido tem essa linha impressa.
   * undefined = o papel não tem a linha (prova sem discursiva, ou impressa
   * antes de o professor definir o valor delas).
   */
  discursiva?: LeituraDiscursiva;
  numero: number;
  codProva: number;
  paridadeOk: boolean;
}

/**
 * Nota das discursivas lida no papel. `valor` é o que a câmera viu (o palpite,
 * quando o estado não é "ok"); "fraca" e "dupla" o professor confere na foto.
 */
export interface LeituraDiscursiva {
  valor: number | null;
  estado: "ok" | "vazia" | "fraca" | "dupla";
}

// ------------------------------------------------------------------
// Conversões
// ------------------------------------------------------------------

/** RGBA (canvas) → cinza (luminância). */
export function paraCinza(rgba: Uint8ClampedArray, largura: number, altura: number): ImagemCinza {
  const n = largura * altura;
  const dados = new Uint8ClampedArray(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    dados[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  }
  return { dados, largura, altura };
}

// ------------------------------------------------------------------
// 1+2. Limiar adaptativo e componentes
// ------------------------------------------------------------------

interface Componente {
  n: number;
  cx: number;
  cy: number;
  /** (var x + var y) / área — ≈ 1/6 para um quadrado cheio, em qualquer rotação. */
  momento: number;
  /** razão entre os autovalores da covariância (1 = isotrópico). */
  isotropia: number;
}

function binarizar(img: ImagemCinza): Uint8Array {
  const { dados, largura: w, altura: h } = img;
  const integral = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let soma = 0;
    for (let x = 0; x < w; x++) {
      soma += dados[y * w + x];
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + soma;
    }
  }
  const meia = Math.max(8, Math.round(Math.max(w, h) / 16));
  const bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - meia);
    const y1 = Math.min(h, y + meia + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - meia);
      const x1 = Math.min(w, x + meia + 1);
      const area = (x1 - x0) * (y1 - y0);
      const s =
        integral[y1 * (w + 1) + x1] -
        integral[y0 * (w + 1) + x1] -
        integral[y1 * (w + 1) + x0] +
        integral[y0 * (w + 1) + x0];
      // escuro se bem abaixo da média local (e não é papel claro)
      if (dados[y * w + x] * area < s * 0.72) bin[y * w + x] = 1;
    }
  }
  return bin;
}

function componentes(bin: Uint8Array, w: number, h: number, areaMin: number, areaMax: number): Componente[] {
  const visto = new Uint8Array(w * h);
  const pilha = new Int32Array(w * h);
  const saida: Componente[] = [];
  for (let inicio = 0; inicio < w * h; inicio++) {
    if (!bin[inicio] || visto[inicio]) continue;
    let topo = 0;
    pilha[topo++] = inicio;
    visto[inicio] = 1;
    let n = 0,
      sx = 0,
      sy = 0,
      sxx = 0,
      syy = 0,
      sxy = 0;
    while (topo > 0) {
      const p = pilha[--topo];
      const x = p % w;
      const y = (p - x) / w;
      n++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
      if (x > 0 && bin[p - 1] && !visto[p - 1]) {
        visto[p - 1] = 1;
        pilha[topo++] = p - 1;
      }
      if (x < w - 1 && bin[p + 1] && !visto[p + 1]) {
        visto[p + 1] = 1;
        pilha[topo++] = p + 1;
      }
      if (y > 0 && bin[p - w] && !visto[p - w]) {
        visto[p - w] = 1;
        pilha[topo++] = p - w;
      }
      if (y < h - 1 && bin[p + w] && !visto[p + w]) {
        visto[p + w] = 1;
        pilha[topo++] = p + w;
      }
    }
    if (n < areaMin || n > areaMax) continue;
    const cx = sx / n;
    const cy = sy / n;
    const vxx = sxx / n - cx * cx;
    const vyy = syy / n - cy * cy;
    const vxy = sxy / n - cx * cy;
    const tr = vxx + vyy;
    const disc = Math.sqrt(Math.max(0, ((vxx - vyy) / 2) ** 2 + vxy * vxy));
    const l1 = tr / 2 + disc;
    const l2 = tr / 2 - disc;
    saida.push({ n, cx, cy, momento: tr / n, isotropia: l1 > 0 ? l2 / l1 : 0 });
  }
  return saida;
}

// ------------------------------------------------------------------
// 3. Homografia
// ------------------------------------------------------------------

/** Resolve A·x = b (8×8) por eliminação de Gauss com pivoteamento. */
function resolver(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((linha, i) => [...linha, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-10) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((linha, i) => linha[n] / linha[i]);
}

export type Homografia = number[]; // 9 valores, h[8] = 1

export function homografia(de: Ponto[], para: Ponto[]): Homografia | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = de[i];
    const { x: u, y: v } = para[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const s = resolver(A, b);
  return s ? [...s, 1] : null;
}

export function aplicar(H: Homografia, x: number, y: number): Ponto {
  const d = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / d, y: (H[3] * x + H[4] * y + H[5]) / d };
}

// ------------------------------------------------------------------
// Amostragem
// ------------------------------------------------------------------

function pixel(img: ImagemCinza, p: Ponto): number {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  if (x < 0 || y < 0 || x >= img.largura || y >= img.altura) return 255;
  return img.dados[y * img.largura + x];
}

/** Média de cinza num disco de raio r (mm) ao redor de (x, y) em mm. */
function mediaDisco(img: ImagemCinza, H: Homografia, x: number, y: number, r: number): number {
  let soma = 0;
  let n = 0;
  const passos = 4;
  for (let i = -passos; i <= passos; i++) {
    for (let j = -passos; j <= passos; j++) {
      const dx = (i / passos) * r;
      const dy = (j / passos) * r;
      if (dx * dx + dy * dy > r * r) continue;
      soma += pixel(img, aplicar(H, x + dx, y + dy));
      n++;
    }
  }
  return n ? soma / n : 255;
}

/** Média dos pontos de papel num anel de raio r ao redor de (x, y). */
function mediaAnel(img: ImagemCinza, H: Homografia, x: number, y: number, r: number): number {
  const vals: number[] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    vals.push(pixel(img, aplicar(H, x + Math.cos(a) * r, y + Math.sin(a) * r)));
  }
  // o papel é o que há de mais claro no anel (ignora texto vizinho)
  vals.sort((p, q) => q - p);
  const topo = vals.slice(0, 8);
  return topo.reduce((s, v) => s + v, 0) / topo.length;
}

function escuridao(miolo: number, papel: number): number {
  if (papel <= 1) return 0;
  return Math.max(0, Math.min(1, 1 - miolo / papel));
}

// ------------------------------------------------------------------
// 3. Encontrar a folha
// ------------------------------------------------------------------

function ordenarHorario(pts: Ponto[]): Ponto[] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  return [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

function areaQuad(p: Ponto[]): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    a += p[i].x * p[j].y - p[j].x * p[i].y;
  }
  return Math.abs(a) / 2;
}

function convexo(p: Ponto[]): boolean {
  let sinal = 0;
  for (let i = 0; i < 4; i++) {
    const a = p[i],
      b = p[(i + 1) % 4],
      c = p[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const s = Math.sign(z);
    if (s === 0) return false;
    if (sinal === 0) sinal = s;
    else if (s !== sinal) return false;
  }
  return true;
}

function escuridaoOrientacao(img: ImagemCinza, H: Homografia, o: Molde["orientacao"]): number {
  const miolo = mediaDisco(img, H, o.x, o.y, o.lado * 0.3);
  const papel = mediaAnel(img, H, o.x, o.y, o.lado * 1.15);
  return escuridao(miolo, papel);
}

export interface Folha {
  cantos: Ponto[]; // TL, TR, BR, BL do molde, em pixels
  H: Homografia; // mm → pixel
  molde: Molde;
}

/** Moldes procurados por padrão (só a geometria dos marcadores importa aqui). */
const MOLDES_PADRAO = [moldeCartao(1, 4)];

/**
 * Procura o cartão na imagem. Devolve null se os 4 marcadores + a orientação
 * não foram encontrados com segurança.
 */
export function encontrarFolha(img: ImagemCinza, moldes: Molde[] = MOLDES_PADRAO): Folha | null {
  const { largura: w, altura: h } = img;
  const maior = Math.max(w, h);
  // o marcador do cartão tem 10 mm numa folha de 210 mm; o do bloco, 5 mm —
  // com a página inteira no quadro ainda passa de ~1,4% do lado maior.
  const ladoMin = maior * 0.009;
  const ladoMax = maior * 0.11;
  const bin = binarizar(img);
  // o quadradinho de orientação (6 mm) é menor que o limite dos marcadores
  const quadrados = componentes(bin, w, h, ladoMin * ladoMin * 0.25, ladoMax * ladoMax).filter(
    (c) => c.momento > 0.135 && c.momento < 0.205 && c.isotropia > 0.35,
  );
  const cands = quadrados
    .filter((c) => c.n >= ladoMin * ladoMin)
    .sort((a, b) => b.n - a.n)
    .slice(0, 16);
  if (cands.length < 4) return null;

  let melhor: { folha: Folha; erro: number } | null = null;
  const k = cands.length;
  for (let a = 0; a < k; a++)
    for (let b = a + 1; b < k; b++)
      for (let c = b + 1; c < k; c++)
        for (let d = c + 1; d < k; d++) {
          const grupo = [cands[a], cands[b], cands[c], cands[d]];
          const areas = grupo.map((g) => g.n);
          if (Math.max(...areas) / Math.min(...areas) > 3.2) continue;
          const ordenado = ordenarHorario(grupo.map((g) => ({ x: g.cx, y: g.cy })));
          if (!convexo(ordenado)) continue;
          const area = areaQuad(ordenado);
          if (area < w * h * 0.008) continue;
          const ladoMedio = Math.sqrt(areas.reduce((s, v) => s + v, 0) / 4);
          const compDe = ordenado.map((p) => grupo.find((g) => g.cx === p.x && g.cy === p.y)!);

          for (const molde of moldes) {
            const cand = testarMolde(img, molde, ordenado, compDe, quadrados, area, ladoMedio);
            if (cand && (!melhor || cand.erro < melhor.erro)) melhor = cand;
          }
        }
  return melhor?.folha ?? null;
}

const QUINAS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

function testarMolde(
  img: ImagemCinza,
  molde: Molde,
  ordenado: Ponto[],
  compDe: Componente[],
  quadrados: Componente[],
  area: number,
  ladoMedio: number,
): { folha: Folha; erro: number } | null {
  const { marcadores, ladoMarcador, orientacao } = molde;
  // o cartão ocupa boa parte da foto; o bloco pode ser só uma faixa dela
  if (molde.tipo === "cartao" && area < img.largura * img.altura * 0.08) return null;
  // o marcador deve ser pequeno perto do molde (descarta 4 manchas grudadas)
  const largM = marcadores[1][0] - marcadores[0][0];
  const altM = marcadores[3][1] - marcadores[0][1];
  const esperado = ladoMarcador / Math.sqrt(largM * altM);
  if (ladoMedio / Math.sqrt(area) > esperado * 2.6) return null;

  const canonicos = marcadores.map(([x, y]) => ({ x, y }));
  const areaMarcador = ladoMarcador * ladoMarcador;
  const areaOrient = orientacao.lado * orientacao.lado;
  const meioX = (marcadores[0][0] + marcadores[1][0]) / 2;
  const meioY = (marcadores[0][1] + marcadores[3][1]) / 2;
  let melhor: { folha: Folha; erro: number } | null = null;

  // testa as 4 rotações: só a certa tem o quadradinho de orientação
  for (let r = 0; r < 4; r++) {
    const pts = [0, 1, 2, 3].map((i) => ordenado[(i + r) % 4]);
    const H = homografia(canonicos, pts);
    if (!H) continue;

    // papel é papel: no meio do molde, 1 mm em x e 1 mm em y têm que dar
    // quase o mesmo tamanho na foto (separa o cartão do bloco, que é largo)
    const c = aplicar(H, meioX, meioY);
    const ex = aplicar(H, meioX + 1, meioY);
    const ey = aplicar(H, meioX, meioY + 1);
    const anis = Math.abs(Math.log(Math.hypot(ex.x - c.x, ex.y - c.y) / Math.hypot(ey.x - c.x, ey.y - c.y)));
    if (!(anis < 0.55)) continue;

    if (escuridaoOrientacao(img, H, orientacao) < 0.35) continue;

    // consistência: o tamanho de cada marcador tem que bater com o que
    // a perspectiva prevê naquele ponto (manchas do fundo não batem)
    let erro = anis;
    let valido = true;
    for (let i = 0; i < 4; i++) {
      const comp = compDe[(i + r) % 4];
      const [mx, my] = marcadores[i];
      const razao = comp.n / (areaMarcador * escalaArea(H, mx, my));
      if (razao < 0.45 || razao > 2) {
        valido = false;
        break;
      }
      erro += Math.abs(Math.log(razao));
    }
    if (!valido) continue;

    // forma: endireitado, o marcador é QUADRADO — as quinas são pretas. Uma
    // bolinha pintada tem área parecida, mas as quinas dela são papel.
    let quinaMin = 1;
    for (const [mx, my] of [...marcadores, [orientacao.x, orientacao.y] as [number, number]]) {
      const l = mx === orientacao.x && my === orientacao.y ? orientacao.lado : ladoMarcador;
      const papel = mediaAnel(img, H, mx, my, l * 1.05);
      for (const [a, b] of QUINAS) {
        const v = mediaDisco(img, H, mx + a * l * 0.33, my + b * l * 0.33, l * 0.07);
        quinaMin = Math.min(quinaMin, escuridao(v, papel));
      }
    }
    if (quinaMin < 0.3) continue;
    erro += (1 - quinaMin) * 0.5;

    // e o quadradinho de orientação tem que existir como mancha própria
    const po = aplicar(H, orientacao.x, orientacao.y);
    const escOrient = escalaArea(H, orientacao.x, orientacao.y);
    const tol = Math.sqrt(escOrient) * orientacao.lado * 0.4;
    const orient = quadrados.find(
      (q) =>
        Math.hypot(q.cx - po.x, q.cy - po.y) < tol &&
        q.n / (areaOrient * escOrient) > 0.4 &&
        q.n / (areaOrient * escOrient) < 2.2,
    );
    if (!orient) continue;
    erro += Math.abs(Math.log(orient.n / (areaOrient * escOrient)));

    if (!melhor || erro < melhor.erro) melhor = { folha: { cantos: pts, H, molde }, erro };
  }
  return melhor;
}

/** Quantos pixels² vale 1 mm² do cartão no ponto (x, y). */
function escalaArea(H: Homografia, x: number, y: number): number {
  const p = aplicar(H, x, y);
  const px = aplicar(H, x + 1, y);
  const py = aplicar(H, x, y + 1);
  return Math.abs((px.x - p.x) * (py.y - p.y) - (px.y - p.y) * (py.x - p.x));
}

// ------------------------------------------------------------------
// 4. Ler as bolinhas
// ------------------------------------------------------------------

/*
 * COMO UMA BOLINHA CONTA COMO MARCADA
 *
 * Cada bolinha é comparada com as bolinhas VAZIAS da mesma coluna (mesma
 * letra) nesta mesma folha — assim a letra impressa dentro da bolinha, a luz
 * e o papel daquela foto já estão descontados. "Excesso" = quanto a bolinha
 * está mais escura que uma vazia daquela coluna.
 *
 * Medido com fotos simuladas (boa, média e ruim):
 *   vazia ≤ 0,03 · apagada com borracha ≤ 0,08 · um risco ≥ 0,11 ·
 *   X / lápis claro ≥ 0,20 · ponto ≥ 0,25 · pintada de lápis ≥ 0,32
 *
 * Abaixo de MARCA_FRACA é branco. Entre MARCA_FRACA e MARCA_FIRME (ou se outra
 * bolinha da linha também tem marca) a letra é lida MAS fica "fraca": a câmera
 * nunca salva sozinha e o professor confere na foto. Marca fraca nunca vira
 * "em branco" calada — era isso que prejudicava o aluno que marcou leve.
 */
export const MARCA_FRACA = 0.095;
export const MARCA_FIRME = 0.28;
/** Confiança dada a uma marca fraca (abaixo de CONFIANCA_MIN: sempre pede conferência). */
const CONFIANCA_FRACA = 0.2;

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export function lerRespostas(
  img: ImagemCinza,
  folha: Folha,
  numQuestoes: number,
  numAlternativas: number,
  layout: LayoutCartao = folha.molde.tipo === "bloco"
    ? moldeBloco(numQuestoes, numAlternativas).layout
    : moldeCartao(numQuestoes, numAlternativas).layout,
): ResultadoLeitura {
  const { H } = folha;
  const respostas: Marcacao[] = [];
  const confianca: number[] = [];
  const fracas: boolean[] = [];

  // 1) escuridão de cada bolinha em relação ao papel LOGO EM VOLTA DELA (anel
  // no vão entre as bolinhas). Papel medido por bolinha, e não pela linha
  // inteira: uma sombra de borda nítida (celular, mão) que pega só parte da
  // linha não pode fazer uma bolinha vazia parecer pintada.
  const meioVao = Math.min(layout.passoAlt, layout.passoLinha) / 2;
  const escs = layout.bolinhas.map((linha) =>
    linha.map((b) => {
      const papel = mediaAnel(img, H, b.x, b.y, (b.r + meioVao) / 2);
      return escuridao(mediaDisco(img, H, b.x, b.y, b.r * 0.58), papel);
    }),
  );

  // 2) como é uma bolinha VAZIA em cada coluna: mediana da coluna sem a mais
  // escura de cada linha (que pode ser a marcada). Se o aluno marcou quase
  // tudo numa coluna, usa a referência da folha inteira.
  const vazias: number[][] = Array.from({ length: numAlternativas }, () => []);
  for (const linha of escs) {
    const maior = linha.indexOf(Math.max(...linha));
    linha.forEach((e, a) => a !== maior && vazias[a].push(e));
  }
  const todas = vazias.flat();
  const baseFolha = todas.length ? mediana(todas) : 0;
  const base = vazias.map((v) => (v.length >= 3 ? mediana(v) : baseFolha));

  // 3) decide cada questão pelo excesso sobre a bolinha vazia
  for (const linha of escs) {
    const ex = linha.map((e, a) => e - base[a]);
    const ordem = ex.map((v, a) => [v, a] as const).sort((p, q) => q[0] - p[0]);
    const [x1, a1] = ordem[0];
    const x2 = ordem[1]?.[0] ?? 0;

    if (x1 < MARCA_FRACA) {
      // em branco (quanto mais longe do limite, mais certeza)
      respostas.push("");
      confianca.push(1 - Math.max(0, x1) / MARCA_FRACA * 0.5);
      fracas.push(false);
    } else if (x2 >= MARCA_FRACA && x2 >= x1 * 0.6) {
      // duas marcas parecidas: o professor decide
      respostas.push("#");
      confianca.push(0.3);
      fracas.push(false);
    } else if (x1 >= MARCA_FIRME && x2 < MARCA_FRACA) {
      respostas.push(LETRAS[a1]);
      confianca.push(Math.min(1, (x1 - Math.max(0, x2)) / 0.4));
      fracas.push(false);
    } else {
      // marca fraca, ou firme com outra marca leve na linha (rasura): lê a letra, pede conferência
      respostas.push(LETRAS[a1]);
      confianca.push(CONFIANCA_FRACA);
      fracas.push(true);
    }
  }

  // linha das discursivas (se impressa): um inteiro + o ",5" opcional
  let discursiva: LeituraDiscursiva | undefined;
  const ld = layout.discursiva;
  if (ld) {
    const esc = (b: { x: number; y: number; r: number }) => {
      const papel = mediaAnel(img, H, b.x, b.y, (b.r + meioVao) / 2);
      return escuridao(mediaDisco(img, H, b.x, b.y, b.r * 0.58), papel);
    };
    // olha as 11 posições (0..10), impressas ou não: se o valor mudou depois
    // de imprimir, um inteiro pintado acima do valor atual ainda aparece
    const eInt = ld.posicoes.map(esc);
    const eMeio = esc(ld.meio);
    // bolinha vazia daqui: a das questões (mesma tinta cinza dentro), ou a
    // mediana das bolinhas impressas da linha se for mais clara (1–2 marcas)
    const impressas = [...eInt.slice(0, ld.maximo + 1), eMeio];
    const baseDisc = impressas.length >= 4 ? Math.min(baseFolha, mediana(impressas)) : baseFolha;
    discursiva = lerLinhaDiscursiva(
      eInt.map((e) => e - baseDisc),
      eMeio - baseDisc,
    );
  }

  // faixa de código
  const bits = layout.codigo.map((c) => {
    const miolo = mediaDisco(img, H, c.x, c.y, c.lado * 0.28);
    const papel = Math.max(
      pixel(img, aplicar(H, c.x, c.y - c.lado * 1.3)),
      pixel(img, aplicar(H, c.x, c.y + c.lado * 1.3)),
      pixel(img, aplicar(H, c.x - c.lado * 0.8, c.y - c.lado * 1.3)),
    );
    return escuridao(miolo, papel) > 0.45 ? 1 : 0;
  });
  const cod = lerCodigo(bits);

  return {
    cantos: folha.cantos,
    tipo: folha.molde.tipo,
    respostas,
    confianca,
    fracas,
    discursiva,
    numero: cod.numero,
    codProva: cod.codProva,
    paridadeOk: cod.paridadeOk,
  };
}

/**
 * Decide a nota das discursivas pelos excessos (sobre a bolinha vazia) dos
 * inteiros e do ",5". Mesmos limites das questões: abaixo de MARCA_FRACA é
 * branco; entre FRACA e FIRME, "fraca" (o professor confere); dois inteiros
 * marcados, "dupla". Só o ",5" pintado vale 0,5.
 */
export function lerLinhaDiscursiva(exInt: number[], exMeio: number): LeituraDiscursiva {
  const ordem = exInt.map((v, i) => [v, i] as const).sort((p, q) => q[0] - p[0]);
  const [x1, i1] = ordem[0] ?? [0, 0];
  const x2 = ordem[1]?.[0] ?? 0;
  const temInt = x1 >= MARCA_FRACA;
  const temMeio = exMeio >= MARCA_FRACA;
  if (!temInt && !temMeio) return { valor: null, estado: "vazia" };
  const valor = (temInt ? i1 : 0) + (temMeio ? 0.5 : 0);
  if (temInt && x2 >= MARCA_FRACA && x2 >= x1 * 0.6) return { valor, estado: "dupla" };
  const intFirme = !temInt || (x1 >= MARCA_FIRME && x2 < MARCA_FRACA);
  const meioFirme = !temMeio || exMeio >= MARCA_FIRME;
  return { valor, estado: intFirme && meioFirme ? "ok" : "fraca" };
}

/**
 * Os formatos que a prova pode ter: cartão A4 e bloco no fim da prova, cada
 * um SEM e COM a linha das discursivas. Com e sem, o quadro dos marcadores é o
 * mesmo; o que muda é o lugar do quadradinho de orientação — é assim que o
 * leitor sabe se o papel tem a linha. Papel impresso antes de o professor
 * definir as discursivas lê sem a linha (nota pendente); papel com a linha e
 * prova que hoje não tem discursiva (ou vale mais de 10) lê só as questões.
 */
export function moldesDaProva(numQuestoes: number, numAlternativas: number, valorDiscursiva = 0): Molde[] {
  const noPapel = maximoDiscursivaPapel(valorDiscursiva) !== null;
  const v = noPapel ? valorDiscursiva : MAX_DISCURSIVA_PAPEL;
  const comLinha = [moldeCartao(numQuestoes, numAlternativas, v), moldeBloco(numQuestoes, numAlternativas, v)].map((m) =>
    noPapel ? m : { ...m, layout: { ...m.layout, discursiva: undefined } },
  );
  return [moldeCartao(numQuestoes, numAlternativas), moldeBloco(numQuestoes, numAlternativas), ...comLinha];
}

/** O molde de uma leitura já feita (para recortar a foto e achar as bolinhas nela). */
export function moldeDaLeitura(
  numQuestoes: number,
  numAlternativas: number,
  valorDiscursiva: number,
  tipo: Molde["tipo"],
  comDiscursiva: boolean,
): Molde {
  const v = comDiscursiva ? valorDiscursiva : 0;
  return tipo === "bloco" ? moldeBloco(numQuestoes, numAlternativas, v) : moldeCartao(numQuestoes, numAlternativas, v);
}

/** Atalho: acha o cartão (ou o bloco) e lê. */
export function lerCartao(
  img: ImagemCinza,
  numQuestoes: number,
  numAlternativas: number,
  valorDiscursiva = 0,
): ResultadoLeitura | null {
  const folha = encontrarFolha(img, moldesDaProva(numQuestoes, numAlternativas, valorDiscursiva));
  if (!folha) return null;
  return lerRespostas(img, folha, numQuestoes, numAlternativas, folha.molde.layout);
}
