import { redirect } from "next/navigation";

/** "Alunos em atenção" virou o filtro "Em atenção" da tela de Alunos. */
export default async function AtencaoPagina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (typeof v === "string") q.set(k, v);
  q.set("filtro", "atencao");
  redirect(`/alunos?${q}`);
}
