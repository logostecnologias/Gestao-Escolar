import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { apagarPlano, atualizarPlano, buscarPlano } from "@/lib/planos/banco";
import { livroPorId } from "@/lib/planos/livros";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/planos/:id — o plano, as aulas registradas e os objetivos do livro (para os documentos). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const { plano, aulas } = await buscarPlano(s.cpf, id);
    const l = livroPorId(plano.livro);
    return NextResponse.json({ plano, aulas, livro: l ? { id: l.id, titulo: l.titulo, editora: l.editora } : null });
  } catch (e) {
    return respostaErro(e);
  }
}

/** PATCH /api/planos/:id — { itens?, inicio? } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    await atualizarPlano(s.cpf, id, await req.json());
    const { plano, aulas } = await buscarPlano(s.cpf, id);
    return NextResponse.json({ plano, aulas });
  } catch (e) {
    return respostaErro(e);
  }
}

/** DELETE /api/planos/:id — apaga o plano e o registro das aulas (o que já foi ao Geduc fica lá). */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    await apagarPlano(s.cpf, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
