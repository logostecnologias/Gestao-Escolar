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
  LADO_MARCADOR,
  LETRAS,
  MARCADORES,
  ORIENTACAO,
  lerCodigo,
  montarLayout,
  type LayoutCartao,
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
  respostas: Marcacao[];
  /** Quanto o "preenchimento" de cada questão se destacou (0..1). */
  confianca: number[];
  numero: number;
  codProva: number;
  paridadeOk: boolean;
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

const CANONICOS: Ponto[] = MARCADORES.map(([x, y]) => ({ x, y }));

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

function escuridaoOrientacao(img: ImagemCinza, H: Homografia): number {
  const miolo = mediaDisco(img, H, ORIENTACAO.x, ORIENTACAO.y, ORIENTACAO.lado * 0.3);
  const papel = mediaAnel(img, H, ORIENTACAO.x, ORIENTACAO.y, ORIENTACAO.lado * 1.15);
  return escuridao(miolo, papel);
}

export interface Folha {
  cantos: Ponto[]; // TL, TR, BR, BL do cartão, em pixels
  H: Homografia; // mm → pixel
}

/**
 * Procura o cartão na imagem. Devolve null se os 4 marcadores + a orientação
 * não foram encontrados com segurança.
 */
export function encontrarFolha(img: ImagemCinza): Folha | null {
  const { largura: w, altura: h } = img;
  const maior = Math.max(w, h);
  // o marcador tem 10 mm numa folha de 210 mm: mesmo com a folha ocupando só
  // 40% do quadro ele passa de ~1,9% do lado maior.
  const ladoMin = maior * 0.011;
  const ladoMax = maior * 0.09;
  const bin = binarizar(img);
  // o quadradinho de orientação (6 mm) é menor que o limite dos marcadores
  const quadrados = componentes(bin, w, h, ladoMin * ladoMin * 0.25, ladoMax * ladoMax).filter(
    (c) => c.momento > 0.135 && c.momento < 0.205 && c.isotropia > 0.45,
  );
  const cands = quadrados
    .filter((c) => c.n >= ladoMin * ladoMin)
    .sort((a, b) => b.n - a.n)
    .slice(0, 14);
  if (cands.length < 4) return null;

  const areaMarcador = LADO_MARCADOR * LADO_MARCADOR;
  const areaOrient = ORIENTACAO.lado * ORIENTACAO.lado;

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
          if (area < w * h * 0.08) continue;
          // o marcador deve ser pequeno perto da folha (descarta 4 manchas grudadas)
          const ladoMedio = Math.sqrt(areas.reduce((s, v) => s + v, 0) / 4);
          if (ladoMedio / Math.sqrt(area) > 0.12) continue;
          const compDe = ordenado.map((p) => grupo.find((g) => g.cx === p.x && g.cy === p.y)!);

          // testa as 4 rotações: só a certa tem o quadradinho de orientação
          for (let r = 0; r < 4; r++) {
            const pts = [0, 1, 2, 3].map((i) => ordenado[(i + r) % 4]);
            const H = homografia(CANONICOS, pts);
            if (!H) continue;
            if (escuridaoOrientacao(img, H) < 0.35) continue;

            // consistência: o tamanho de cada marcador tem que bater com o que
            // a perspectiva prevê naquele ponto (manchas do fundo não batem)
            let erro = 0;
            let valido = true;
            for (let i = 0; i < 4; i++) {
              const comp = compDe[(i + r) % 4];
              const [mx, my] = MARCADORES[i];
              const razao = comp.n / (areaMarcador * escalaArea(H, mx, my));
              if (razao < 0.45 || razao > 2) {
                valido = false;
                break;
              }
              erro += Math.abs(Math.log(razao));
            }
            if (!valido) continue;

            // e o quadradinho de orientação tem que existir como mancha própria
            const po = aplicar(H, ORIENTACAO.x, ORIENTACAO.y);
            const escOrient = escalaArea(H, ORIENTACAO.x, ORIENTACAO.y);
            const tol = Math.sqrt(escOrient) * 2.5;
            const orient = quadrados.find(
              (q) => Math.hypot(q.cx - po.x, q.cy - po.y) < tol && q.n / (areaOrient * escOrient) > 0.4 && q.n / (areaOrient * escOrient) < 2.2,
            );
            if (!orient) continue;
            erro += Math.abs(Math.log(orient.n / (areaOrient * escOrient)));

            if (!melhor || erro < melhor.erro) melhor = { folha: { cantos: pts, H }, erro };
          }
        }
  return melhor?.folha ?? null;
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

/** Escuridão mínima para uma bolinha contar como preenchida. */
const LIMIAR = 0.33;

export function lerRespostas(
  img: ImagemCinza,
  folha: Folha,
  numQuestoes: number,
  numAlternativas: number,
  layout: LayoutCartao = montarLayout(numQuestoes, numAlternativas),
): ResultadoLeitura {
  const { H } = folha;
  const respostas: Marcacao[] = [];
  const confianca: number[] = [];

  for (const linha of layout.bolinhas) {
    // papel de referência: o vão entre esta linha e as vizinhas
    const meio = layout.passoLinha / 2;
    const papeis: number[] = [];
    for (const b of linha) {
      papeis.push(pixel(img, aplicar(H, b.x, b.y - meio)), pixel(img, aplicar(H, b.x, b.y + meio)));
      papeis.push(pixel(img, aplicar(H, b.x + 3.7, b.y - meio)), pixel(img, aplicar(H, b.x + 3.7, b.y + meio)));
    }
    papeis.sort((p, q) => q - p);
    const papel = papeis.slice(0, Math.max(3, Math.floor(papeis.length / 2))).reduce((s, v, _, arr) => s + v / arr.length, 0);

    const escs = linha.map((b) => escuridao(mediaDisco(img, H, b.x, b.y, b.r * 0.58), papel));
    const ordenadas = [...escs].sort((p, q) => q - p);
    // referência de bolinha vazia: a mais clara da linha — mas nunca acima de
    // 0,15, senão uma linha com TODAS pintadas (ex.: A e B) pareceria vazia
    const base = Math.min(ordenadas[ordenadas.length - 1], 0.15);
    const [e1, e2] = ordenadas;
    const destaque = e1 - base;

    if (e1 < LIMIAR || destaque < 0.18) {
      respostas.push("");
      confianca.push(1 - Math.min(1, e1 / LIMIAR) * 0.5);
    } else if (e2 >= LIMIAR && e2 - base >= 0.18 && e2 > e1 * 0.62) {
      respostas.push("#");
      confianca.push(0.3);
    } else {
      respostas.push(LETRAS[escs.indexOf(e1)]);
      confianca.push(Math.min(1, (e1 - e2) / 0.4));
    }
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

  return { cantos: folha.cantos, respostas, confianca, numero: cod.numero, codProva: cod.codProva, paridadeOk: cod.paridadeOk };
}

/** Atalho: acha a folha e lê. */
export function lerCartao(img: ImagemCinza, numQuestoes: number, numAlternativas: number): ResultadoLeitura | null {
  const folha = encontrarFolha(img);
  if (!folha) return null;
  return lerRespostas(img, folha, numQuestoes, numAlternativas);
}
