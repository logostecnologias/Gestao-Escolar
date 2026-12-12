import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { apagarAnotacao, criarAnotacao } from "@/lib/turma/anotacoes";

export const runtime = "nodejs";

/** POST /api/anotacoes — nova anotação/ocorrência de um aluno. */
export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const anotacao = await criarAnotacao(s.cpf, await req.json());
    return NextResponse.json({ anotacao });
  } catch (e) {
    return respostaErro(e);
  }
}

/** DELETE /api/anotacoes?id=… — apaga uma anotação (só a do próprio professor). */
export async function DELETE(req: NextRequest) {
  try {
    const s = await exigirSessao();
    await apagarAnotacao(s.cpf, req.nextUrl.searchParams.get("id") ?? "");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
