/** Foto do gabarito no navegador: comprime o recorte em JPEG e envia ao servidor. */
import type { ImagemCinza } from "./omr";
import { SemSessao } from "./http";

/** Qualidade do JPEG: o bastante para ler nome e bolinhas, pequeno para guardar. */
const QUALIDADE = 0.6;

export function codificarJpeg(img: ImagemCinza, qualidade = QUALIDADE): Promise<Blob> {
  const c = document.createElement("canvas");
  c.width = img.largura;
  c.height = img.altura;
  const ctx = c.getContext("2d")!;
  const rgba = ctx.createImageData(img.largura, img.altura);
  for (let i = 0, j = 0; i < img.dados.length; i++, j += 4) {
    const v = img.dados[i];
    rgba.data[j] = v;
    rgba.data[j + 1] = v;
    rgba.data[j + 2] = v;
    rgba.data[j + 3] = 255;
  }
  ctx.putImageData(rgba, 0, 0);
  return new Promise((ok, falha) =>
    c.toBlob((b) => (b ? ok(b) : falha(new Error("Não consegui comprimir a foto."))), "image/jpeg", qualidade),
  );
}

/** Envia a foto (tenta 2 vezes). Lança erro se não conseguir. */
export async function enviarFoto(idProva: string, numero: number, img: ImagemCinza): Promise<void> {
  const blob = await codificarJpeg(img);
  let ultimo = "";
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const r = await fetch(`/api/provas/${idProva}/foto?numero=${numero}`, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      if (r.status === 401) throw new SemSessao("Você precisa entrar novamente.");
      if (r.ok) return;
      const d = await r.json().catch(() => ({}));
      ultimo = d.erro ?? "erro";
      if (r.status === 422) break; // recusada de verdade: não adianta repetir
    } catch (e) {
      if (e instanceof SemSessao) throw e;
      ultimo = "Sem conexão.";
    }
  }
  throw new Error(ultimo || "Não consegui guardar a foto.");
}
