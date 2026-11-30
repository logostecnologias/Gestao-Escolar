import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { apagarResposta, salvarResposta } from "@/lib/prova/banco";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** PUT /api/provas/:id/respostas — grava (ou regrava) o cartão de um aluno. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    await salvarResposta(s.cpf, id, await req.json());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}

/** DELETE /api/provas/:id/respostas?numero=3 — descarta o cartão de um aluno. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const numero = Number(req.nextUrl.searchParams.get("numero"));
    if (!Number.isInteger(numero) || numero < 0) throw new ErroGeduc("Aluno inválido.", "validacao");
    await apagarResposta(s.cpf, id, numero);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
