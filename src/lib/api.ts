import { NextResponse } from "next/server";
import { ErroGeduc } from "./geduc/tipos";
import { lerSessao, type Sessao } from "./sessao";

/** Converte um erro em resposta JSON com o status certo. */
export function respostaErro(e: unknown): NextResponse {
  if (e instanceof ErroGeduc) {
    const status =
      e.tipo === "sessao" ? 401 : e.tipo === "credencial" ? 401 : e.tipo === "validacao" ? 422 : 502;
    return NextResponse.json({ erro: e.message, tipo: e.tipo }, { status });
  }
  const msg = e instanceof Error ? e.message : "Erro inesperado.";
  // Nunca vaza detalhe de credencial/dado pessoal: mensagem genérica no 500.
  console.error("[api] erro:", msg);
  return NextResponse.json({ erro: "Algo deu errado. Tente de novo." }, { status: 500 });
}

/** Garante que há sessão; devolve-a ou lança ErroGeduc de sessão. */
export async function exigirSessao(): Promise<Sessao> {
  const s = await lerSessao();
  if (!s) throw new ErroGeduc("Você precisa entrar novamente.", "sessao");
  return s;
}
