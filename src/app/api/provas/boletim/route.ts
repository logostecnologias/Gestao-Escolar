import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { carregarBoletim } from "@/lib/prova/banco";
import { montarBoletim } from "@/lib/prova/relatorio";

export const runtime = "nodejs";

/**
 * GET /api/provas/boletim?turma=123
 * Boletim da turma: todas as provas do professor lado a lado, por aluno.
 * As notas são recalculadas aqui a partir do gabarito atual de cada prova.
 */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const idTurma = req.nextUrl.searchParams.get("turma") ?? "";
    if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
    const { provas, respostas } = await carregarBoletim(s.cpf, idTurma);
    return NextResponse.json(montarBoletim(provas, respostas));
  } catch (e) {
    return respostaErro(e);
  }
}
