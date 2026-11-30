/** Chamada às nossas APIs a partir do navegador. */

export class SemSessao extends Error {}

export async function pedir<T>(url: string, metodo = "GET", corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: corpo !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error("Sem conexão.");
  }
  if (r.status === 401) throw new SemSessao("Você precisa entrar novamente.");
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erro ?? "Algo deu errado. Tente de novo.");
  return d as T;
}

/** yyyy-mm-dd de hoje (fuso local). */
export function hojeIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isoParaBR(iso: string | null): string {
  if (!iso) return "";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
