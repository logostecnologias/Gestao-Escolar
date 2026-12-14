import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { apagarPlano, atualizarPlano, buscarPlano, listarPlanos } from "@/lib/planos/banco";
import { livroPorId } from "@/lib/planos/livros";
import { documentoCompleto } from "@/lib/planos/documento";
import { CAMPOS_ESCOLA, type DocumentoPlano, type Plano } from "@/lib/planos/tipos";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function resposta(cpf: string, plano: Plano, aulas: unknown) {
  const l = livroPorId(plano.livro);
  // escola/professor de outro plano, para quem ainda não preencheu neste
  let daEscola: DocumentoPlano = {};
  if (!plano.documento.escola) {
    const outro = (await listarPlanos(cpf, null)).reverse().find((p) => p.id !== plano.id && p.documento?.escola);
    if (outro) for (const k of CAMPOS_ESCOLA) if (outro.documento[k]) daEscola[k] = outro.documento[k];
  }
  return {
    plano,
    aulas,
    livro: l ? { id: l.id, titulo: l.titulo, editora: l.editora } : null,
    documento: documentoCompleto(plano, l, cpf, daEscola),
  };
}

/** GET /api/planos/:id — o plano, as aulas registradas, o calendário e o documento (com os padrões). */
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const { plano, aulas } = await buscarPlano(s.cpf, id);
    return NextResponse.json(await resposta(s.cpf, plano, aulas));
  } catch (e) {
    return respostaErro(e);
  }
}

/** PATCH /api/planos/:id — { itens?, inicio?, documento? } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    await atualizarPlano(s.cpf, id, await req.json());
    const { plano, aulas } = await buscarPlano(s.cpf, id);
    return NextResponse.json(await resposta(s.cpf, plano, aulas));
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
