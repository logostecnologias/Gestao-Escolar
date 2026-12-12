import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { TAMANHO_MAX_FOTO, linkDaFoto, salvarFoto } from "@/lib/prova/fotos";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** PUT /api/provas/:id/foto?numero=3 (corpo: image/jpeg) — guarda a foto do gabarito do aluno. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const tamanho = Number(req.headers.get("content-length") ?? 0);
    if (tamanho > TAMANHO_MAX_FOTO) throw new ErroGeduc("Foto grande demais.", "validacao");
    const bytes = new Uint8Array(await req.arrayBuffer());
    await salvarFoto(s.cpf, id, req.nextUrl.searchParams.get("numero"), bytes);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}

/** GET /api/provas/:id/foto?numero=3 — link temporário da foto (url: null se não houver). */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const url = await linkDaFoto(s.cpf, id, req.nextUrl.searchParams.get("numero"));
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return respostaErro(e);
  }
}
