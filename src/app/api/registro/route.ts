import { NextRequest, NextResponse } from "next/server";
import { abrirRegistro } from "@/lib/geduc/cliente";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { exigirSessao, respostaErro } from "@/lib/api";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const { idTurma } = await req.json();
    if (!/^\d+$/.test(String(idTurma ?? ""))) {
      throw new ErroGeduc("Turma inválida.", "validacao");
    }
    const ctx = await abrirRegistro(s.geduc, String(idTurma));
    return NextResponse.json(ctx);
  } catch (e) {
    return respostaErro(e);
  }
}
