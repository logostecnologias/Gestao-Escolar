/**
 * Desenha páginas de PDF em canvas (pdf.js), só no navegador.
 * Usado para achar espaço livre na última página e para a prévia arrastável.
 */
const MM = 72 / 25.4;

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let carregando: Promise<PdfJs> | null = null;

function pdfjs(): Promise<PdfJs> {
  if (!carregando) {
    carregando = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      return m;
    });
  }
  return carregando;
}

export interface PaginaDesenhada {
  canvas: HTMLCanvasElement;
  larguraMm: number;
  alturaMm: number;
  pxPorMm: number;
}

/** Desenha uma página (padrão: a última) com `pxPorMm` pixels por milímetro, fundo branco. */
export async function desenharPagina(
  bytes: ArrayBuffer | Uint8Array,
  pxPorMm: number,
  indice: "ultima" | number = "ultima",
): Promise<PaginaDesenhada> {
  const lib = await pdfjs();
  // o pdf.js toma posse do buffer: passa uma cópia
  const dados = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes.slice(0));
  const doc = await lib.getDocument({ data: dados, isEvalSupported: false }).promise;
  try {
    const n = indice === "ultima" ? doc.numPages : indice + 1;
    const pagina = await doc.getPage(n);
    const base = pagina.getViewport({ scale: 1 });
    const viewport = pagina.getViewport({ scale: pxPorMm / MM });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pagina.render({ canvasContext: ctx, viewport, background: "#ffffff" }).promise;
    return { canvas, larguraMm: base.width / MM, alturaMm: base.height / MM, pxPorMm };
  } finally {
    doc.destroy();
  }
}
