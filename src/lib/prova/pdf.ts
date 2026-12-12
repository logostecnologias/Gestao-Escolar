/**
 * PROVA EM PDF — personaliza o PDF do professor, uma cópia por aluno.
 *
 * Cada cópia ganha:
 *  - na última página: o bloco de gabarito (bolinhas + marcadores + código do
 *    aluno), o mesmo que o leitor da câmera procura. A posição vem da tela
 *    (espaço livre achado sozinho ou arrastado pelo professor); sem posição,
 *    vai centralizado no pé da página;
 *  - no topo da primeira página: nome e nº do aluno, pequeno.
 * O número de páginas nunca muda.
 *
 * Roda no navegador (pdf-lib, sem servidor): o PDF não sai do aparelho.
 * As páginas do original entram uma única vez no arquivo final e são
 * reaproveitadas em todas as cópias, então 40 alunos não viram 40× o tamanho.
 */
import type { PDFDocument as TPDFDocument, PDFFont, PDFPage, PDFEmbeddedPage } from "pdf-lib";
import { TITULO_DISCURSIVA_CURTO, alturaImpressa, bitsDoCodigo, codigoDaProva, moldeBloco, type Molde } from "./layout";

const MM = 72 / 25.4; // pontos por milímetro
/** Distância do bloco até a borda de baixo do papel (impressoras não imprimem rente). */
const MARGEM_BAIXO = 9;
const MARGEM_LADOS = 10;
/** Folga branca em volta do bloco (cobre o que houver por baixo). */
const FOLGA = 2.5;

export interface DadosProvaPdf {
  id: string;
  titulo: string;
  numQuestoes: number;
  numAlternativas: number;
  /** valor das discursivas (0 = sem a linha da nota delas no bloco) */
  valorDiscursiva?: number;
}

export interface CopiaAluno {
  numero: number; // 0 = cópia sem nome
  nome?: string;
}

/** Canto superior-esquerdo da caixa do bloco (com a folga branca), em mm a partir do topo-esquerdo da página. */
export interface PosicaoBloco {
  x: number;
  y: number;
}

export interface InfoPdf {
  paginas: number;
  /** Tamanho da última página como aparece na tela, em mm. */
  larguraMm: number;
  alturaMm: number;
  /** Caixa do bloco (com a folga branca) no tamanho 1, em mm. */
  blocoLarguraBase: number;
  blocoAlturaBase: number;
  /** Tamanho inicial (1, ou menos em papel estreito) e o maior que cabe na largura. */
  tamanhoPadrao: number;
  tamanhoMax: number;
}

/** Margem mínima entre a caixa do bloco e a borda do papel. */
export const MARGEM_PAPEL = 4;

/**
 * Limites do tamanho do bloco (1 = 100%). O mínimo foi medido com fotos
 * simuladas da página inteira a meia distância: 85% ainda lê tudo, 80% já
 * falha — 90% deixa folga (marcador de 4,5 mm, bolinha de 3,2 mm). Travado.
 */
export const TAMANHO_MIN = 0.9;
export const TAMANHO_MAX = 1.5;

/** Caixa do bloco num tamanho, em mm. */
export function caixaBloco(info: InfoPdf, tamanho: number) {
  return { largura: info.blocoLarguraBase * tamanho, altura: info.blocoAlturaBase * tamanho };
}

/** Escala do conteúdo da última página quando "encolher" abre espaço para o bloco nesse tamanho. */
export function escalaEncolher(info: InfoPdf, tamanho: number): number {
  const reservado = MARGEM_BAIXO + (info.blocoAlturaBase - FOLGA) * tamanho + 3;
  return Math.max(0.5, 1 - reservado / info.alturaMm);
}

/** Lugar padrão: centralizado no pé da página. */
export function posicaoPadrao(info: InfoPdf, tamanho: number): PosicaoBloco {
  const c = caixaBloco(info, tamanho);
  return { x: (info.larguraMm - c.largura) / 2, y: info.alturaMm - MARGEM_BAIXO - c.altura };
}

export class ErroPdf extends Error {}

async function libPdf() {
  return import("pdf-lib");
}

async function abrir(bytes: ArrayBuffer): Promise<TPDFDocument> {
  const { PDFDocument } = await libPdf();
  let doc: TPDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new ErroPdf("Não consegui abrir esse arquivo. Confira se é um PDF.");
  }
  if (doc.isEncrypted) {
    throw new ErroPdf(
      "Esse PDF está protegido. Salve de novo sem senha/proteção (no Word: Salvar como → PDF) e envie outra vez.",
    );
  }
  if (doc.getPageCount() === 0) throw new ErroPdf("O PDF não tem páginas.");
  return doc;
}

/** Tamanho de uma página como aparece (já girada), em pontos. */
function tamanhoVisivel(p: PDFPage) {
  const caixa = p.getCropBox();
  const giro = ((p.getRotation().angle % 360) + 360) % 360;
  const deitada = giro === 90 || giro === 270;
  return {
    caixa,
    giro,
    largura: deitada ? caixa.height : caixa.width,
    altura: deitada ? caixa.width : caixa.height,
  };
}

/** O maior tamanho que cabe na largura da página. */
function tamanhoQueCabe(molde: Molde, larguraPaginaMm: number): number {
  return (larguraPaginaMm - 2 * MARGEM_LADOS) / (molde.largura + 2 * FOLGA);
}

/** Tamanho final do bloco: o pedido, travado entre o mínimo legível e o que cabe na página. */
function medidasBloco(molde: Molde, larguraPaginaMm: number, tamanho?: number) {
  const cabe = tamanhoQueCabe(molde, larguraPaginaMm);
  const pedido = tamanho ?? 1;
  const escala = Math.max(TAMANHO_MIN, Math.min(pedido, TAMANHO_MAX, cabe));
  const reservado = MARGEM_BAIXO + (alturaImpressa(molde) + FOLGA) * escala + 3;
  return { escala, reservado };
}

/** Mantém a caixa do bloco dentro do papel. */
export function limitarPosicao(p: PosicaoBloco, info: InfoPdf, tamanho: number): PosicaoBloco {
  const c = caixaBloco(info, tamanho);
  const lim = (v: number, max: number) => Math.min(Math.max(v, MARGEM_PAPEL), Math.max(MARGEM_PAPEL, max));
  return {
    x: lim(p.x, info.larguraMm - c.largura - MARGEM_PAPEL),
    y: lim(p.y, info.alturaMm - c.altura - MARGEM_PAPEL),
  };
}

/**
 * Onde o bloco fica numa página (larguraPt × alturaPt): origem do molde em pt
 * (x0 da esquerda, yTopo de baixo, como o PDF conta) e escala.
 */
export function posicaoBloco(
  molde: Molde,
  larguraPt: number,
  alturaPt: number,
  posicao?: PosicaoBloco,
  tamanho?: number,
) {
  const larguraMm = larguraPt / MM;
  const alturaMm = alturaPt / MM;
  const { escala: k } = medidasBloco(molde, larguraMm, tamanho);
  const p = posicao ?? {
    x: (larguraMm - (molde.largura + 2 * FOLGA) * k) / 2,
    y: alturaMm - MARGEM_BAIXO - (alturaImpressa(molde) + 2 * FOLGA) * k,
  };
  return {
    k,
    x0: (p.x + FOLGA * k) * MM,
    yTopo: (alturaMm - p.y - FOLGA * k) * MM,
    mm: MM,
  };
}

export async function analisarPdf(bytes: ArrayBuffer, prova: DadosProvaPdf): Promise<InfoPdf> {
  const doc = await abrir(bytes);
  const ultima = doc.getPage(doc.getPageCount() - 1);
  const t = tamanhoVisivel(ultima);
  const larguraMm = t.largura / MM;
  const alturaMm = t.altura / MM;
  if (larguraMm < 90 || alturaMm < 120) throw new ErroPdf("A página do PDF é pequena demais para o gabarito.");
  const molde = moldeBloco(prova.numQuestoes, prova.numAlternativas, prova.valorDiscursiva ?? 0);
  const cabe = tamanhoQueCabe(molde, larguraMm);
  if (cabe < TAMANHO_MIN) throw new ErroPdf("A página do PDF é estreita demais para o gabarito.");
  return {
    paginas: doc.getPageCount(),
    larguraMm,
    alturaMm,
    blocoLarguraBase: molde.largura + 2 * FOLGA,
    blocoAlturaBase: alturaImpressa(molde) + 2 * FOLGA,
    tamanhoPadrao: Math.min(1, cabe),
    tamanhoMax: Math.min(TAMANHO_MAX, cabe),
  };
}

/** Um PDF de uma página só com o bloco (do tamanho da caixa) — para a prévia arrastável. */
export async function gerarPdfBloco(prova: DadosProvaPdf, copia: CopiaAluno): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await libPdf();
  const doc = await PDFDocument.create();
  const molde = moldeBloco(prova.numQuestoes, prova.numAlternativas, prova.valorDiscursiva ?? 0);
  const k = 1; // a prévia escala a imagem
  const w = (molde.largura + 2 * FOLGA) * k * MM;
  const h = (alturaImpressa(molde) + 2 * FOLGA) * k * MM;
  const pagina = doc.addPage([w, h]);
  const fontes: Fontes = {
    normal: await doc.embedFont(StandardFonts.Helvetica),
    negrito: await doc.embedFont(StandardFonts.HelveticaBold),
  };
  desenharBloco(pagina, molde, copia, codigoDaProva(prova.id), FOLGA * k * MM, h - FOLGA * k * MM, k, fontes, rgb);
  return doc.save();
}

/** Desenha uma página do original numa página nova (desfaz o /Rotate e, se pedido, encolhe). */
function desenharOriginal(
  destino: PDFPage,
  emb: PDFEmbeddedPage,
  t: ReturnType<typeof tamanhoVisivel>,
  escala: number,
  degrees: typeof import("pdf-lib").degrees,
) {
  const W = t.largura;
  const H = t.altura;
  // conteúdo encolhido fica centralizado e colado no topo
  const bx = (W - W * escala) / 2;
  const by = H - H * escala;
  const wo = t.caixa.width;
  const ho = t.caixa.height;
  const desloc: Record<number, [number, number]> = { 0: [0, 0], 90: [0, wo], 180: [wo, ho], 270: [ho, 0] };
  const [dx, dy] = desloc[t.giro] ?? [0, 0];
  destino.drawPage(emb, {
    x: bx + dx * escala,
    y: by + dy * escala,
    xScale: escala,
    yScale: escala,
    rotate: degrees(-t.giro),
  });
}

/** Troca o que a fonte padrão (WinAnsi) não sabe escrever. */
function limpar(fonte: PDFFont, texto: string): string {
  let s = "";
  for (const ch of texto.normalize("NFC")) {
    try {
      fonte.widthOfTextAtSize(ch, 10);
      s += ch;
    } catch {
      s += "?";
    }
  }
  return s;
}

function caber(fonte: PDFFont, texto: string, tamanho: number, largura: number): string {
  let s = texto;
  if (fonte.widthOfTextAtSize(s, tamanho) <= largura) return s;
  while (s.length > 1 && fonte.widthOfTextAtSize(s + "…", tamanho) > largura) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}

interface Fontes {
  normal: PDFFont;
  negrito: PDFFont;
}

/** Desenha o bloco de gabarito com o canto superior-esquerdo em (x0, yTopo), em pontos. */
function desenharBloco(
  pagina: PDFPage,
  molde: Molde,
  copia: CopiaAluno,
  codProva: number,
  x0: number,
  yTopo: number,
  k: number,
  f: Fontes,
  rgb: typeof import("pdf-lib").rgb,
) {
  const P = (x: number, y: number) => ({ x: x0 + x * k * MM, y: yTopo - y * k * MM });
  const L = (mm: number) => mm * k * MM;
  const preto = rgb(0, 0, 0);
  const cinza = (v: number) => rgb(v / 255, v / 255, v / 255);

  // fundo branco com contorno leve
  const fundo = P(-FOLGA, alturaImpressa(molde) + FOLGA);
  pagina.drawRectangle({
    x: fundo.x,
    y: fundo.y,
    width: L(molde.largura + 2 * FOLGA),
    height: L(alturaImpressa(molde) + 2 * FOLGA),
    color: rgb(1, 1, 1),
    borderColor: cinza(150),
    borderWidth: L(0.25),
  });

  const quadrado = (cx: number, cy: number, lado: number) => {
    const p = P(cx - lado / 2, cy + lado / 2);
    pagina.drawRectangle({ x: p.x, y: p.y, width: L(lado), height: L(lado), color: preto });
  };
  for (const [x, y] of molde.marcadores) quadrado(x, y, molde.ladoMarcador);
  quadrado(molde.orientacao.x, molde.orientacao.y, molde.orientacao.lado);

  // faixa de código
  const bits = bitsDoCodigo(copia.numero, codProva);
  molde.layout.codigo.forEach((c, i) => {
    if (bits[i]) quadrado(c.x, c.y, c.lado);
    else {
      const p = P(c.x - c.lado / 2 + 0.15, c.y + c.lado / 2 - 0.15);
      pagina.drawRectangle({
        x: p.x,
        y: p.y,
        width: L(c.lado - 0.3),
        height: L(c.lado - 0.3),
        borderColor: cinza(170),
        borderWidth: L(0.25),
      });
    }
  });

  // linha de cima: "GABARITO" só se sobrar espaço entre a orientação e o código
  const xTexto = molde.orientacao.x + molde.orientacao.lado / 2 + 2.5;
  const xFimTexto = molde.layout.codigo[0].x - molde.layout.codigo[0].lado / 2 - 2;
  const tamTitulo = L(2.9);
  if (f.negrito.widthOfTextAtSize("GABARITO", tamTitulo) <= L(xFimTexto - xTexto)) {
    const pt = P(xTexto, molde.marcadores[0][1] + 1.05);
    pagina.drawText("GABARITO", { x: pt.x, y: pt.y, size: tamTitulo, font: f.negrito, color: cinza(20) });
  }

  // linha de baixo: nº + nome (ou espaço para escrever)
  const xFimNome = molde.marcadores[1][0] - molde.ladoMarcador / 2 - 1;
  const tamNome = L(2.7);
  let x = xTexto;
  const pn = (xm: number) => P(xm, 8.6);
  if (copia.numero) {
    const rot = `nº ${copia.numero}`;
    pagina.drawText(rot, { ...pn(x), size: tamNome, font: f.negrito, color: cinza(20) });
    x += f.negrito.widthOfTextAtSize(rot, tamNome) / (k * MM) + 2;
  }
  if (copia.nome) {
    // nome comprido: diminui a letra (até ~2,1 mm) antes de cortar com "…"
    const nome = limpar(f.normal, copia.nome);
    const cabe = L(xFimNome - x);
    const tam = Math.max(L(2.1), Math.min(tamNome, (tamNome * cabe) / f.normal.widthOfTextAtSize(nome, tamNome)));
    pagina.drawText(caber(f.normal, nome, tam, cabe), {
      ...pn(x),
      size: tam,
      font: f.normal,
      color: cinza(30),
    });
  } else {
    const tam = L(2.4);
    pagina.drawText("Nome:", { ...pn(x), size: tam, font: f.normal, color: cinza(90) });
    const xl = x + f.normal.widthOfTextAtSize("Nome:", tam) / (k * MM) + 1.5;
    pagina.drawLine({ start: P(xl, 8.8), end: P(xFimNome, 8.8), thickness: L(0.2), color: cinza(160) });
  }

  // letras no topo das colunas
  const tamLetra = L(2.3);
  for (const h of molde.layout.cabecalhos) {
    const w = f.negrito.widthOfTextAtSize(h.letra, tamLetra);
    const p = P(h.x, h.y);
    pagina.drawText(h.letra, { x: p.x - w / 2, y: p.y, size: tamLetra, font: f.negrito, color: cinza(85) });
  }

  // números das questões
  const tamNum = L(2.7);
  for (const n of molde.layout.numeros) {
    const s = String(n.questao + 1).padStart(2, "0");
    const w = f.negrito.widthOfTextAtSize(s, tamNum);
    const p = P(n.x, n.y + 0.95);
    pagina.drawText(s, { x: p.x - w, y: p.y, size: tamNum, font: f.negrito, color: cinza(34) });
  }

  // bolinhas (letra dentro em cinza claro — o leitor desconta)
  const tamDentro = L(1.9);
  for (const linha of molde.layout.bolinhas) {
    for (const b of linha) {
      const c = P(b.x, b.y);
      pagina.drawCircle({ x: c.x, y: c.y, size: L(b.r), borderColor: cinza(100), borderWidth: L(0.25) });
      const letra = "ABCDE"[b.alternativa];
      const w = f.normal.widthOfTextAtSize(letra, tamDentro);
      const pl = P(b.x, b.y + 0.68);
      pagina.drawText(letra, { x: pl.x - w / 2, y: pl.y, size: tamDentro, font: f.normal, color: cinza(181) });
    }
  }

  // nota das discursivas: a SOMA de todas, pintada pelo professor
  const d = molde.layout.discursiva;
  if (d) {
    const titulo = limpar(f.negrito, TITULO_DISCURSIVA_CURTO);
    // abaixo do quadro: pode usar a largura toda (menos uma folga)
    const cabe = L(molde.largura - 2);
    const tam = Math.min(L(2.2), (L(2.2) * cabe) / f.negrito.widthOfTextAtSize(titulo, L(2.2)));
    const wt = f.negrito.widthOfTextAtSize(titulo, tam);
    const pt = P(d.titulo.x, d.titulo.y);
    pagina.drawText(titulo, { x: pt.x - wt / 2, y: pt.y, size: tam, font: f.negrito, color: cinza(20) });
    const bolinha = (b: { x: number; y: number; r: number }, rotulo: string) => {
      const c = P(b.x, b.y);
      pagina.drawCircle({ x: c.x, y: c.y, size: L(b.r), borderColor: cinza(100), borderWidth: L(0.25) });
      const tr = rotulo.length > 1 ? L(1.6) : tamDentro;
      const w = f.normal.widthOfTextAtSize(rotulo, tr);
      const pl = P(b.x, b.y + 0.62);
      pagina.drawText(rotulo, { x: pl.x - w / 2, y: pl.y, size: tr, font: f.normal, color: cinza(181) });
    };
    for (const b of d.inteiros) bolinha(b, String(b.alternativa));
    bolinha(d.meio, ",5");
  }
}

/**
 * Gera um PDF só com as cópias pedidas, na ordem. `encolher` reduz a última
 * página (centralizada, colada no topo) para abrir espaço ao bloco quando a
 * prova vai até o fim da folha.
 */
export async function gerarProvasPdf(
  bytes: ArrayBuffer,
  prova: DadosProvaPdf,
  copias: CopiaAluno[],
  opcoes: { encolher: boolean; soUltimaPagina?: boolean; posicao?: PosicaoBloco; tamanho?: number },
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await libPdf();
  const orig = await abrir(bytes);
  const saida = await PDFDocument.create();
  saida.setTitle(prova.titulo);
  saida.setProducer("SIEG");
  saida.setCreator("SIEG");

  const paginasOrig = orig.getPages();
  const tamanhos = paginasOrig.map(tamanhoVisivel);
  const indices = opcoes.soUltimaPagina ? [paginasOrig.length - 1] : paginasOrig.map((_, i) => i);
  const embutidas = await saida.embedPages(
    indices.map((i) => paginasOrig[i]),
    indices.map((i) => {
      const c = tamanhos[i].caixa;
      return { left: c.x, bottom: c.y, right: c.x + c.width, top: c.y + c.height };
    }),
  );
  const fontes: Fontes = {
    normal: await saida.embedFont(StandardFonts.Helvetica),
    negrito: await saida.embedFont(StandardFonts.HelveticaBold),
  };

  const molde = moldeBloco(prova.numQuestoes, prova.numAlternativas, prova.valorDiscursiva ?? 0);
  const codProva = codigoDaProva(prova.id);
  const ultimaIdx = paginasOrig.length - 1;

  for (const copia of copias) {
    indices.forEach((iOrig, j) => {
      const t = tamanhos[iOrig];
      const pagina = saida.addPage([t.largura, t.altura]);
      const ehUltima = iOrig === ultimaIdx;
      const larguraMm = t.largura / MM;
      const { escala: k, reservado } = medidasBloco(molde, larguraMm, opcoes.tamanho);
      const escalaConteudo = ehUltima && opcoes.encolher ? Math.max(0.5, 1 - (reservado * MM) / t.altura) : 1;
      desenharOriginal(pagina, embutidas[j], t, escalaConteudo, degrees);

      // nome no topo da primeira página (se a prova tem mais de uma)
      if (iOrig === 0 && ultimaIdx > 0 && (copia.nome || copia.numero)) {
        const tam = 7.5;
        const txt = caber(
          fontes.normal,
          limpar(fontes.normal, [copia.nome, copia.numero ? `nº ${copia.numero}` : ""].filter(Boolean).join("  ·  ")),
          tam,
          t.largura * 0.6,
        );
        const w = fontes.normal.widthOfTextAtSize(txt, tam);
        pagina.drawText(txt, {
          x: t.largura - MARGEM_LADOS * MM - w,
          y: t.altura - 7 * MM - tam,
          size: tam,
          font: fontes.normal,
          color: rgb(0.25, 0.25, 0.25),
        });
      }

      if (ehUltima) {
        const { x0, yTopo } = posicaoBloco(molde, t.largura, t.altura, opcoes.posicao, opcoes.tamanho);
        desenharBloco(pagina, molde, copia, codProva, x0, yTopo, k, fontes, rgb);
      }
    });
  }
  return saida.save();
}
