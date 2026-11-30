import { NextResponse } from "next/server";
import { listarTurmas } from "@/lib/geduc/cliente";
import { exigirSessao, respostaErro } from "@/lib/api";

export const runtime = "nodejs";

export async function GET() {
  try {
    const s = await exigirSessao();
    const turmas = await listarTurmas(s.geduc);
    return NextResponse.json({ turmas });
  } catch (e) {
    return respostaErro(e);
  }
}
