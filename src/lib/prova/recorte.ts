/**
 * FOTO DO GABARITO — recorta da imagem da câmera só o gabarito lido (o
 * cartão A4 inteiro, ou o bloco do rodapé da prova com o nome do aluno), já
 * endireitado, em tons de cinza. É a prova de como a folha estava se o aluno
 * questionar a nota. Puro (sem DOM): a compressão em JPEG fica no navegador.
 */
import { alturaImpressa } from "./layout";
import { moldeDaLeitura, aplicar, homografia, type ImagemCinza, type ResultadoLeitura } from "./omr";

/** Foto recortada + onde ela fica no molde (para achar cada questão dentro dela). */
export interface FotoGabarito extends ImagemCinza {
  tipo: ResultadoLeitura["tipo"];
  /** o papel lido tinha a linha da nota das discursivas (muda o molde do bloco) */
  comDiscursiva: boolean;
  /** pixels da foto por mm do molde */
  pxPorMm: number;
  /** coordenada (mm do molde) do canto de cima-esquerda da foto, nos dois eixos */
  origemMm: number;
}

/** Maior lado da foto guardada, em pixels (≈ 3,4 px/mm num A4: bolinhas e nome legíveis). */
export const LADO_MAX_FOTO = 1000;
/** Resolução máxima (px/mm), para o bloco pequeno não virar uma imagem enorme. */
const PX_POR_MM_MAX = 6;
/** Folga em volta do molde (mm), para os quadrados pretos aparecerem inteiros. */
const FOLGA_MM = 2;

export function recortarGabarito(
  img: ImagemCinza,
  r: Pick<ResultadoLeitura, "cantos" | "tipo" | "discursiva">,
  numQuestoes: number,
  numAlternativas: number,
  valorDiscursiva = 0,
  ladoMax = LADO_MAX_FOTO,
): FotoGabarito | null {
  const comDiscursiva = r.discursiva !== undefined;
  const molde = moldeDaLeitura(numQuestoes, numAlternativas, valorDiscursiva, r.tipo, comDiscursiva);
  if (r.cantos?.length !== 4) return null;
  const H = homografia(
    molde.marcadores.map(([x, y]) => ({ x, y })),
    r.cantos,
  );
  if (!H) return null;

  const x0 = -FOLGA_MM;
  const y0 = -FOLGA_MM;
  const wMm = molde.largura + 2 * FOLGA_MM;
  const hMm = alturaImpressa(molde) + 2 * FOLGA_MM;
  const ppm = Math.min(PX_POR_MM_MAX, ladoMax / Math.max(wMm, hMm));
  const largura = Math.max(1, Math.round(wMm * ppm));
  const altura = Math.max(1, Math.round(hMm * ppm));
  const dados = new Uint8ClampedArray(largura * altura);
  const { dados: src, largura: W, altura: Hh } = img;

  for (let v = 0; v < altura; v++) {
    const ymm = y0 + (v + 0.5) / ppm;
    for (let u = 0; u < largura; u++) {
      const p = aplicar(H, x0 + (u + 0.5) / ppm, ymm);
      // bilinear; fora da imagem = papel branco
      const fx = p.x - 0.5;
      const fy = p.y - 0.5;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      if (!(ix >= 0 && iy >= 0 && ix + 1 < W && iy + 1 < Hh)) {
        dados[v * largura + u] = 255;
        continue;
      }
      const ax = fx - ix;
      const ay = fy - iy;
      const i = iy * W + ix;
      const topo = src[i] * (1 - ax) + src[i + 1] * ax;
      const baixo = src[i + W] * (1 - ax) + src[i + W + 1] * ax;
      dados[v * largura + u] = topo * (1 - ay) + baixo * ay;
    }
  }
  return { dados, largura, altura, tipo: r.tipo, comDiscursiva, pxPorMm: ppm, origemMm: x0 };
}
