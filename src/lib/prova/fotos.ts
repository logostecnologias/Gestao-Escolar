/**
 * FOTOS DOS GABARITOS no Supabase Storage (pasta privada "gabaritos").
 *
 * Uma foto por aluno por prova: `<idProva>/<numero>.jpg` — o recorte do
 * gabarito lido, endireitado, em tons de cinza (≈ 30–80 KB). Serve para o
 * professor se resguardar se o aluno questionar a nota. Só passa pelo
 * servidor, com a chave de serviço, e sempre depois de conferir que a prova
 * é do professor logado. Para ver, o servidor gera um link que expira.
 *
 * O bucket é criado sozinho na primeira foto (privado, só JPEG, até 1 MB).
 */
import { supabaseAdmin } from "@/lib/supabase";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { buscarProva } from "./banco";

export const BUCKET = "gabaritos";
export const TAMANHO_MAX_FOTO = 1024 * 1024;
const VALIDADE_LINK_S = 10 * 60;

function caminho(idProva: string, numero: number): string {
  return `${idProva}/${numero}.jpg`;
}

/** JPEG de verdade? (começa com FF D8 FF e termina com FF D9) */
export function ehJpeg(b: Uint8Array): boolean {
  return b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9;
}

async function criarBucketSeFaltar(): Promise<void> {
  const db = supabaseAdmin();
  const { error } = await db.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: TAMANHO_MAX_FOTO,
    allowedMimeTypes: ["image/jpeg"],
  });
  // já existe: ok
  if (error && !/already exists|duplicate/i.test(error.message)) throw new Error(`Storage: ${error.message}`);
}

/** O aluno tem leitura salva nesta prova? (a foto só existe junto com a leitura) */
async function temLeitura(idProva: string, numero: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("prova_respostas")
    .select("numero")
    .eq("prova_id", idProva)
    .eq("numero", numero)
    .maybeSingle();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return !!data;
}

function validarNumero(n: unknown): number {
  const numero = Math.trunc(Number(n));
  if (!(numero >= 1 && numero < 100000)) throw new ErroGeduc("Aluno inválido.", "validacao");
  return numero;
}

export async function salvarFoto(cpf: string, idProva: string, numeroBruto: unknown, bytes: Uint8Array): Promise<void> {
  const numero = validarNumero(numeroBruto);
  await buscarProva(cpf, idProva); // dono da prova
  if (bytes.length > TAMANHO_MAX_FOTO) throw new ErroGeduc("Foto grande demais.", "validacao");
  if (!ehJpeg(bytes)) throw new ErroGeduc("A foto precisa ser JPEG.", "validacao");
  if (!(await temLeitura(idProva, numero))) throw new ErroGeduc("Salve a correção antes da foto.", "validacao");

  const enviar = () =>
    supabaseAdmin().storage.from(BUCKET).upload(caminho(idProva, numero), bytes, { contentType: "image/jpeg", upsert: true });
  let { error } = await enviar();
  if (error && /bucket not found|not found/i.test(error.message)) {
    await criarBucketSeFaltar();
    ({ error } = await enviar());
  }
  if (error) throw new Error(`Storage: ${error.message}`);
}

/** Link temporário da foto, ou null se o aluno não tem foto (corrigido antes da foto existir). */
export async function linkDaFoto(cpf: string, idProva: string, numeroBruto: unknown): Promise<string | null> {
  const numero = validarNumero(numeroBruto);
  await buscarProva(cpf, idProva);
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(caminho(idProva, numero), VALIDADE_LINK_S);
  if (error) {
    if (/not found|does not exist|bucket/i.test(error.message)) return null;
    throw new Error(`Storage: ${error.message}`);
  }
  return data?.signedUrl ?? null;
}

/**
 * Apaga fotos (sem conferir dono: chame só depois do buscarProva).
 * `numeros` vazio/omitido = todas as fotos da prova. Nunca lança: foto
 * órfã não pode impedir apagar a correção ou a prova.
 */
export async function apagarFotos(idProva: string, numeros?: number[]): Promise<void> {
  try {
    const st = supabaseAdmin().storage.from(BUCKET);
    let caminhos: string[];
    if (numeros && numeros.length) {
      caminhos = numeros.map((n) => caminho(idProva, n));
    } else {
      caminhos = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await st.list(idProva, { limit: 1000, offset: de });
        if (error || !data) break;
        caminhos.push(...data.map((f) => `${idProva}/${f.name}`));
        if (data.length < 1000) break;
      }
    }
    if (caminhos.length) await st.remove(caminhos);
  } catch (e) {
    console.error("[fotos] não apaguei:", e instanceof Error ? e.message : e);
  }
}
