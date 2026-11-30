import { createHash } from "node:crypto";

/**
 * O captcha do Geduc é um proof-of-work no estilo ALTCHA.
 *
 * A tela de login manda um desafio: um `salt`, um `challenge` (um hash SHA-256)
 * e um teto `maxnumber`. O navegador tem de achar o número `n` tal que
 * `sha256(salt + n) === challenge`, testando de 0 até o teto. Aqui isso roda no
 * servidor em milissegundos (o próprio navegador fazia o mesmo em JS puro).
 *
 * O que devolvemos é o mesmo pacote base64 que o campo oculto `captcha` do
 * formulário espera.
 */
export interface DesafioCaptcha {
  algorithm: string;
  challenge: string;
  maxnumber: number;
  salt: string;
  signature: string;
}

/** Extrai o desafio de dentro do HTML da tela de login. */
export function extrairDesafio(htmlLogin: string): DesafioCaptcha {
  const m = htmlLogin.match(/geducCaptcha\("geduc_captcha",\s*(\{.*?\})\);/s);
  if (!m) {
    throw new Error("Não encontrei o desafio do captcha na tela de login do Geduc.");
  }
  return JSON.parse(m[1]) as DesafioCaptcha;
}

/** Acha o número que satisfaz o desafio e monta o pacote base64 do campo `captcha`. */
export function resolverCaptcha(d: DesafioCaptcha): string {
  for (let n = 0; n <= d.maxnumber; n++) {
    const hash = createHash("sha256").update(d.salt + n).digest("hex");
    if (hash === d.challenge) {
      const pacote = {
        algorithm: "SHA-256",
        challenge: d.challenge,
        number: n,
        salt: d.salt,
        signature: d.signature,
      };
      return Buffer.from(JSON.stringify(pacote)).toString("base64");
    }
  }
  throw new Error("Não consegui resolver o captcha do Geduc (número fora do teto).");
}
