/**
 * Word (.docx) dos documentos da SEMED — gerado no navegador, sem biblioteca:
 * um .docx é um zip com alguns XMLs. Zip "stored" (sem compressão), que todo
 * leitor aceita. Fonte Arial, A4, margens de 2 cm.
 */
import type { Bloco, DocModelo } from "./documento";

// ---------------- zip (stored) ----------------
const TAB_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TAB_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipar(arquivos: { nome: string; dados: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  for (const a of arquivos) {
    const nome = enc.encode(a.nome);
    const crc = crc32(a.dados);
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true);
    loc.setUint16(4, 20, true);
    loc.setUint16(6, 0x0800, true); // nomes em UTF-8
    loc.setUint16(8, 0, true); // stored
    loc.setUint32(14, crc, true);
    loc.setUint32(18, a.dados.length, true);
    loc.setUint32(22, a.dados.length, true);
    loc.setUint16(26, nome.length, true);
    partes.push(new Uint8Array(loc.buffer), nome, a.dados);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, a.dados.length, true);
    cen.setUint32(24, a.dados.length, true);
    cen.setUint16(28, nome.length, true);
    cen.setUint32(42, pos, true);
    central.push(new Uint8Array(cen.buffer), nome);
    pos += 30 + nome.length + a.dados.length;
  }
  const tamCentral = central.reduce((s, x) => s + x.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, pos, true);
  const tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
  const out = new Uint8Array(tudo.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of tudo) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}

// ---------------- WordprocessingML ----------------
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // caracteres de controle quebram o XML
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function run(texto: string, o: { negrito?: boolean; tam?: number } = {}): string {
  const pr = `<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.negrito ? "<w:b/>" : ""}<w:sz w:val="${(o.tam ?? 11) * 2}"/></w:rPr>`;
  return `<w:r>${pr}<w:t xml:space="preserve">${esc(texto)}</w:t></w:r>`;
}

function par(conteudo: string, o: { centro?: boolean; antes?: number; depois?: number; recuo?: number } = {}): string {
  const pr = `<w:pPr><w:spacing w:before="${(o.antes ?? 0) * 20}" w:after="${(o.depois ?? 4) * 20}"/>${o.recuo ? `<w:ind w:left="${o.recuo}" w:hanging="240"/>` : ""}${o.centro ? '<w:jc w:val="center"/>' : ""}</w:pPr>`;
  return `<w:p>${pr}${conteudo}</w:p>`;
}

const BORDA = '<w:top w:val="single" w:sz="4" w:color="808080"/><w:left w:val="single" w:sz="4" w:color="808080"/><w:bottom w:val="single" w:sz="4" w:color="808080"/><w:right w:val="single" w:sz="4" w:color="808080"/><w:insideH w:val="single" w:sz="4" w:color="808080"/><w:insideV w:val="single" w:sz="4" w:color="808080"/>';
const LARGURA = 9638; // A4 menos 2 cm de cada lado, em twips

function tabela(b: Extract<Bloco, { t: "tabela" }>): string {
  const total = b.larguras.reduce((s, x) => s + x, 0);
  const w = b.larguras.map((x) => Math.round((x / total) * LARGURA));
  const cel = (t: string, i: number, cab: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${cab ? '<w:shd w:val="clear" w:color="auto" w:fill="E7E1D3"/>' : ""}</w:tcPr>${(t || " ")
      .split("\n")
      .map((l) => par(run(l, { negrito: cab, tam: 9 }), { depois: 0 }))
      .join("")}</w:tc>`;
  const linha = (cs: string[], cab: boolean) => `<w:tr>${cab ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cs.map((c, i) => cel(c, i, cab)).join("")}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${LARGURA}" w:type="dxa"/><w:tblBorders>${BORDA}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w
    .map((x) => `<w:gridCol w:w="${x}"/>`)
    .join("")}</w:tblGrid>${linha(b.colunas, true)}${b.linhas.map((l) => linha(l, false)).join("")}</w:tbl>${par("")}`;
}

function bloco(b: Bloco): string {
  switch (b.t) {
    case "cabecalho":
      return b.linhas.map((l, i) => par(run(l, { negrito: i < 2, tam: i < 2 ? 11 : 9 }), { centro: true, depois: 0 })).join("") + par("");
    case "titulo":
      return par(run(b.texto, { negrito: true, tam: 13 }), { centro: true, antes: 4, depois: 10 });
    case "campos":
      return b.campos.map(([k, v]) => par(run(`${k}: `, { negrito: true }) + run(v), { depois: 2 })).join("");
    case "secao":
      return par(run(b.texto, { negrito: true }), { antes: 10, depois: 4 });
    case "subsecao":
      return par(run(b.texto, { negrito: true, tam: 10 }), { antes: 6, depois: 2 });
    case "paragrafo":
      return b.texto.split("\n").map((l) => par(run(l))).join("");
    case "lista":
      return b.itens.map((i) => par(run(`•  ${i}`), { recuo: 480, depois: 1 })).join("");
    case "tabela":
      return tabela(b);
  }
}

export function gerarDocx(doc: DocModelo): Blob {
  const enc = new TextEncoder();
  const corpo = doc.blocos.map(bloco).join("");
  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const tipos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const zip = zipar([
    { nome: "[Content_Types].xml", dados: enc.encode(tipos) },
    { nome: "_rels/.rels", dados: enc.encode(rels) },
    { nome: "word/document.xml", dados: enc.encode(documento) },
  ]);
  return new Blob([zip as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
