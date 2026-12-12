import { NextRequest, NextResponse } from "next/server";
import { apagarFotos } from "@/lib/prova/fotos";
import { exigirSessao, respostaErro } from "@/lib/api";
import { apagarProva, atualizarProva, buscarProva, listarRespostas } from "@/lib/prova/banco";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/provas/:id — a prova e os cartões já corrigidos. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const prova = await buscarProva(s.cpf, id);
    const respostas = await listarRespostas(id);
    return NextResponse.json({ prova, respostas });
  } catch (e) {
    return respostaErro(e);
  }
}

/** PATCH /api/provas/:id — muda gabarito, título ou valor. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    await atualizarProva(s.cpf, id, await req.json());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    await apagarProva(s.cpf, id);
    await apagarFotos(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
