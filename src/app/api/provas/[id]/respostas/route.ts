import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { apagarResposta, salvarDiscursiva, salvarResposta } from "@/lib/prova/banco";
import { apagarFotos } from "@/lib/prova/fotos";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/provas/:id/respostas — grava (ou regrava) o cartão de um aluno.
 * `?leitura=nova` (vindo da câmera): a foto antiga sai, porque a nova vem
 * logo depois — assim nunca fica a foto de uma leitura junto das respostas
 * de outra. Sem isso (ajuste à mão na aba Notas), a foto é mantida.
 */
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const corpo = await req.json();
    await salvarResposta(s.cpf, id, corpo);
    if (req.nextUrl.searchParams.get("leitura") === "nova") await apagarFotos(id, [Math.trunc(Number(corpo?.numero))]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}

/**
 * PATCH /api/provas/:id/respostas — { numero, discursiva } lança (ou apaga, com
 * null) só a nota das discursivas de um aluno já corrigido. Não mexe na foto.
 */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const corpo = await req.json();
    await salvarDiscursiva(s.cpf, id, corpo?.numero, corpo?.discursiva ?? null);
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
    await apagarFotos(id, [numero]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
