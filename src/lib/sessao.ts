import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

/**
 * A SESSÃO DO PROFESSOR, sem guardar credencial.
 *
 * Depois do login no Geduc, a única coisa que precisamos reter é o cookie de
 * sessão dele (PHPSESSID_PROFGEDUC) e o CPF de quem entrou. Como o Vercel é
 * serverless (sem memória entre requisições) e a gente não guarda senha, isso
 * vive cifrado (AES-256-GCM) dentro de um cookie httpOnly no navegador do
 * professor. Só o servidor, com o SESSION_SECRET, consegue ler.
 */

const NOME_COOKIE = "logos_sessao";

interface Sessao {
  cpf: string;
  /** cookie de sessão do Geduc, ex.: "PHPSESSID_PROFGEDUC=abc123" */
  geduc: string;
  ano: string;
}

function chave(): Buffer {
  const b64 = process.env.SESSION_SECRET ?? "";
  const buf = Buffer.from(b64, "base64");
  if (buf.length !== 32) {
    throw new Error(
      "SESSION_SECRET inválido: gere 32 bytes em base64 com " +
        'node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"',
    );
  }
  return buf;
}

function cifrar(dados: Sessao): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", chave(), iv);
  const texto = Buffer.concat([
    cipher.update(JSON.stringify(dados), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, texto]).toString("base64url");
}

function decifrar(valor: string): Sessao | null {
  try {
    const raw = Buffer.from(valor, "base64url");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const texto = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", chave(), iv);
    decipher.setAuthTag(tag);
    const aberto = Buffer.concat([decipher.update(texto), decipher.final()]);
    return JSON.parse(aberto.toString("utf8")) as Sessao;
  } catch {
    return null;
  }
}

/** Grava a sessão cifrada no cookie httpOnly (chamar numa Route Handler). */
export async function gravarSessao(dados: Sessao): Promise<void> {
  const jar = await cookies();
  jar.set(NOME_COOKIE, cifrar(dados), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 2, // 2h, como a própria sessão do Geduc
  });
}

/** Lê a sessão do cookie, ou null se não houver / for inválida. */
export async function lerSessao(): Promise<Sessao | null> {
  const jar = await cookies();
  const c = jar.get(NOME_COOKIE);
  return c ? decifrar(c.value) : null;
}

/** Apaga a sessão (logout). */
export async function limparSessao(): Promise<void> {
  const jar = await cookies();
  jar.delete(NOME_COOKIE);
}

export type { Sessao };
