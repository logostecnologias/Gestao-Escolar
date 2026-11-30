import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { listarChamadas } from "@/lib/chamada/historico";

export const runtime = "nodejs";

/** GET /api/chamadas?turma=123 — histórico de chamadas do professor nessa turma. */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const idTurma = req.nextUrl.searchParams.get("turma") ?? "";
    if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
    return NextResponse.json({ chamadas: await listarChamadas(s.cpf, idTurma) });
  } catch (e) {
    return respostaErro(e);
  }
}
