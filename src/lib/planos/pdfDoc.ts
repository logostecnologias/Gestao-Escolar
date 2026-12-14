/**
 * PDF dos documentos da SEMED (pdf-lib, no navegador). A4, Helvetica,
 * quebra de linha e de página; tabela repete o cabeçalho em cada página.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Bloco, DocModelo } from "./documento";

const A4 = { w: 595.28, h: 841.89 };
const M = 50;
const UTIL = A4.w - 2 * M;
const CINZA = rgb(0.5, 0.5, 0.5);
const PRETO = rgb(0.08, 0.1, 0.1);

/** Helvetica (WinAnsi) não tem todo caractere: troca/omite o que não tem. */
function limpar(s: string): string {
  return s
    .replace(/[→⇒]/g, "->")
    .replace(/[‐-‒]/g, "-")
    .replace(/[^ -ÿ–—‘’“”•…€]/g, "");
}

function quebrar(texto: string, f: PDFFont, tam: number, larg: number): string[] {
  const out: string[] = [];
  for (const bruto of limpar(texto).split("\n")) {
    let linha = "";
    for (const p of bruto.split(/\s+/).filter(Boolean)) {
      const tenta = linha ? `${linha} ${p}` : p;
      if (f.widthOfTextAtSize(tenta, tam) <= larg) linha = tenta;
      else {
        if (linha) out.push(linha);
        // palavra maior que a linha: corta
        let resto = p;
        while (f.widthOfTextAtSize(resto, tam) > larg && resto.length > 1) {
          let n = resto.length;
          while (n > 1 && f.widthOfTextAtSize(resto.slice(0, n), tam) > larg) n--;
          out.push(resto.slice(0, n));
          resto = resto.slice(n);
        }
        linha = resto;
      }
    }
    out.push(linha);
  }
  return out;
}

export async function gerarPdf(doc: DocModelo): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  let pg: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;

  const nova = () => {
    pg = pdf.addPage([A4.w, A4.h]);
    y = A4.h - M;
  };
  const cabe = (h: number) => {
    if (y - h < M) nova();
  };
  const texto = (t: string, o: { x?: number; tam?: number; neg?: boolean; centro?: boolean; larg?: number; cor?: typeof PRETO } = {}) => {
    const tam = o.tam ?? 10;
    const fonte = o.neg ? fb : f;
    const larg = o.larg ?? UTIL - ((o.x ?? M) - M);
    for (const l of quebrar(t, fonte, tam, larg)) {
      cabe(tam * 1.35);
      const x = o.centro ? M + (UTIL - fonte.widthOfTextAtSize(l, tam)) / 2 : o.x ?? M;
      pg.drawText(l, { x, y: y - tam, size: tam, font: fonte, color: o.cor ?? PRETO });
      y -= tam * 1.35;
    }
  };

  const desenhar = (b: Bloco) => {
    switch (b.t) {
      case "cabecalho":
        b.linhas.forEach((l, i) => texto(l, { centro: true, neg: i < 2, tam: i < 2 ? 10.5 : 8.5 }));
        y -= 8;
        break;
      case "titulo":
        y -= 4;
        cabe(30);
        pg.drawLine({ start: { x: M, y }, end: { x: M + UTIL, y }, thickness: 0.6, color: CINZA });
        y -= 6;
        texto(b.texto, { centro: true, neg: true, tam: 12.5 });
        y -= 2;
        pg.drawLine({ start: { x: M, y }, end: { x: M + UTIL, y }, thickness: 0.6, color: CINZA });
        y -= 10;
        break;
      case "campos":
        for (const [k, v] of b.campos) {
          const rot = limpar(`${k}: `);
          const w = fb.widthOfTextAtSize(rot, 10);
          const ls = quebrar(v || "", f, 10, UTIL - w);
          cabe(13.5);
          pg.drawText(rot, { x: M, y: y - 10, size: 10, font: fb, color: PRETO });
          ls.forEach((l, i) => {
            if (i > 0) cabe(13.5);
            pg.drawText(l, { x: M + w, y: y - 10, size: 10, font: f, color: PRETO });
            y -= 13.5;
          });
          if (!ls.length) y -= 13.5;
        }
        break;
      case "secao":
        y -= 8;
        cabe(40); // não deixa título órfão no pé da página
        texto(b.texto, { neg: true, tam: 10.5 });
        y -= 2;
        break;
      case "subsecao":
        y -= 4;
        cabe(34);
        texto(b.texto, { neg: true, tam: 9.5 });
        break;
      case "paragrafo":
        texto(b.texto);
        break;
      case "lista":
        for (const i of b.itens) {
          const ls = quebrar(i, f, 10, UTIL - 16);
          ls.forEach((l, k) => {
            cabe(13.5);
            if (k === 0) pg.drawText("•", { x: M + 4, y: y - 10, size: 10, font: f, color: PRETO });
            pg.drawText(l, { x: M + 16, y: y - 10, size: 10, font: f, color: PRETO });
            y -= 13.5;
          });
        }
        break;
      case "tabela": {
        const total = b.larguras.reduce((s, x) => s + x, 0);
        const ws = b.larguras.map((x) => (x / total) * UTIL);
        const tam = 8.5;
        const lh = tam * 1.3;
        const pad = 4;
        const desenhaLinha = (cs: string[], cab: boolean) => {
          const fonte = cab ? fb : f;
          const quebras = cs.map((c, i) => quebrar(c || "", fonte, tam, ws[i] - 2 * pad));
          const h = Math.max(...quebras.map((q) => q.length)) * lh + 2 * pad;
          if (y - h < M) {
            nova();
            if (!cab) desenhaLinha(b.colunas, true);
          }
          let x = M;
          quebras.forEach((q, i) => {
            if (cab) pg.drawRectangle({ x, y: y - h, width: ws[i], height: h, color: rgb(0.906, 0.882, 0.827) });
            pg.drawRectangle({ x, y: y - h, width: ws[i], height: h, borderColor: CINZA, borderWidth: 0.5 });
            q.forEach((l, k) => pg.drawText(l, { x: x + pad, y: y - pad - (k + 1) * lh + 2.5, size: tam, font: fonte, color: PRETO }));
            x += ws[i];
          });
          y -= h;
        };
        desenhaLinha(b.colunas, true);
        for (const l of b.linhas) desenhaLinha(l, false);
        y -= 10;
        break;
      }
    }
  };
  for (const b of doc.blocos) desenhar(b);

  const n = pdf.getPageCount();
  pdf.getPages().forEach((p, i) => {
    const t = `${i + 1}/${n}`;
    p.drawText(t, { x: A4.w - M - f.widthOfTextAtSize(t, 8), y: M / 2, size: 8, font: f, color: CINZA });
  });
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
