/**
 * ESPAÇO LIVRE NA PÁGINA — onde o bloco de gabarito pode ir sem cobrir nada.
 *
 * A última página da prova é desenhada (pdf.js) e vira um mapa de tinta em
 * células de 1 mm: 1 = tem algo desenhado ali. Com uma soma acumulada 2D,
 * "esta caixa está livre?" custa O(1), então dá para varrer a página inteira
 * e também checar em tempo real enquanto o professor arrasta o bloco.
 *
 * Tudo em mm, origem no canto superior-esquerdo da página como ela aparece.
 */

export interface MapaTinta {
  largura: number; // células (mm)
  altura: number;
  tinta: Uint8Array; // largura × altura
}

export interface Caixa {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/** Cinza abaixo disto é tinta (texto claro, linhas finas e cores contam). */
const LIMIAR = 225;

/** Monta o mapa a partir dos pixels (RGBA) de uma página desenhada com `pxPorMm` pixels por mm. */
export function mapaDeTinta(rgba: Uint8ClampedArray, w: number, h: number, pxPorMm: number): MapaTinta {
  const largura = Math.floor(w / pxPorMm);
  const altura = Math.floor(h / pxPorMm);
  const tinta = new Uint8Array(largura * altura);
  for (let y = 0; y < h; y++) {
    const cy = Math.floor(y / pxPorMm);
    if (cy >= altura) break;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // transparente = papel
      if (rgba[i + 3] < 40) continue;
      const v = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
      if (v < LIMIAR) {
        const cx = Math.floor(x / pxPorMm);
        if (cx < largura) tinta[cy * largura + cx] = 1;
      }
    }
  }
  return { largura, altura, tinta };
}

/**
 * Mapa como a página fica DEPOIS de encolher o conteúdo por `escala`
 * (centralizado e colado no topo, como o gerador do PDF faz).
 */
export function encolherMapa(m: MapaTinta, escala: number): MapaTinta {
  if (escala >= 0.999) return m;
  const tinta = new Uint8Array(m.largura * m.altura);
  const meio = m.largura / 2;
  for (let y = 0; y < m.altura; y++) {
    for (let x = 0; x < m.largura; x++) {
      // a célula final cobre [x, x+1) × [y, y+1): olha a região original correspondente
      const ox0 = Math.floor(meio + (x - meio) / escala);
      const ox1 = Math.ceil(meio + (x + 1 - meio) / escala);
      const oy0 = Math.floor(y / escala);
      const oy1 = Math.ceil((y + 1) / escala);
      let t = 0;
      for (let oy = oy0; oy < oy1 && !t; oy++) {
        if (oy < 0 || oy >= m.altura) continue;
        for (let ox = ox0; ox < ox1; ox++) {
          if (ox >= 0 && ox < m.largura && m.tinta[oy * m.largura + ox]) {
            t = 1;
            break;
          }
        }
      }
      tinta[y * m.largura + x] = t;
    }
  }
  return { largura: m.largura, altura: m.altura, tinta };
}

/** Soma acumulada para contar tinta numa caixa em O(1). */
export class ContadorTinta {
  private soma: Int32Array;
  private w: number;
  constructor(readonly mapa: MapaTinta) {
    const { largura: w, altura: h, tinta } = mapa;
    this.w = w + 1;
    this.soma = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let linha = 0;
      for (let x = 0; x < w; x++) {
        linha += tinta[y * w + x];
        this.soma[(y + 1) * this.w + x + 1] = this.soma[y * this.w + x + 1] + linha;
      }
    }
  }
  /** Células com tinta dentro da caixa (fora do papel conta como livre). */
  contar(c: Caixa): number {
    const { largura: W, altura: H } = this.mapa;
    const x0 = Math.max(0, Math.floor(c.x));
    const y0 = Math.max(0, Math.floor(c.y));
    const x1 = Math.min(W, Math.ceil(c.x + c.largura));
    const y1 = Math.min(H, Math.ceil(c.y + c.altura));
    if (x1 <= x0 || y1 <= y0) return 0;
    const s = this.soma;
    const w = this.w;
    return s[y1 * w + x1] - s[y0 * w + x1] - s[y1 * w + x0] + s[y0 * w + x0];
  }
}

/** Respiro em volta do bloco que também tem que estar livre (mm). */
const RESPIRO = 3;

/**
 * Procura o lugar mais baixo da página onde a caixa do bloco cabe sem cobrir
 * nada. Prefere centralizado; se não couber, tenta encostado à esquerda e à
 * direita. Devolve null se não há espaço livre nenhum.
 */
export function procurarLugar(
  contador: ContadorTinta,
  largura: number,
  altura: number,
  opcoes: { margemPapel: number; margemBaixo: number; margemLados: number },
): { x: number; y: number } | null {
  const { largura: W, altura: H } = contador.mapa;
  const xs = [(W - largura) / 2, opcoes.margemLados, W - opcoes.margemLados - largura].filter(
    (x) => x >= opcoes.margemPapel && x + largura <= W - opcoes.margemPapel,
  );
  const yMax = H - opcoes.margemBaixo - altura;
  for (let y = Math.floor(yMax); y >= opcoes.margemPapel; y--) {
    for (const x of xs) {
      const livre =
        contador.contar({ x: x - RESPIRO, y: y - RESPIRO, largura: largura + 2 * RESPIRO, altura: altura + 2 * RESPIRO }) === 0;
      if (livre) return { x, y };
    }
  }
  return null;
}
