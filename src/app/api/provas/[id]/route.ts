import { NextRequest, NextResponse } from "next/server";
import { apagarFotos } from "@/lib/prova/fotos";
import { exigirSessao, respostaErro } from "@/lib/api";
import { apagarProva, atualizarProva, buscarProva, listarRespostas, salvarNotasTrabalho } from "@/lib/prova/banco";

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

/**
 * PATCH /api/provas/:id — muda gabarito, título, data ou valor.
 * Trabalho: { notas: {"nº": nota} } grava as notas digitadas.
 */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const b = (await req.json()) as Record<string, unknown>;
    const { notas, ...resto } = b;
    if (Object.keys(resto).length > 0) await atualizarProva(s.cpf, id, resto);
    if (notas !== undefined) return NextResponse.json({ ok: true, notas: await salvarNotasTrabalho(s.cpf, id, notas) });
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
