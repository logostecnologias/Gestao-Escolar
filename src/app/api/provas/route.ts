import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { criarProva, criarTrabalho, listarProvas, listarProvasAnteriores, validarNovaProva, validarNovoTrabalho } from "@/lib/prova/banco";

export const runtime = "nodejs";

/**
 * GET /api/provas?turma=123 — provas do professor nessa turma.
 * GET /api/provas?todas=1   — todas as provas dele, de qualquer turma (para reaproveitar).
 */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    if (req.nextUrl.searchParams.get("todas") === "1") {
      return NextResponse.json({ provas: await listarProvasAnteriores(s.cpf) });
    }
    const idTurma = req.nextUrl.searchParams.get("turma") ?? "";
    if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
    return NextResponse.json({ provas: await listarProvas(s.cpf, idTurma) });
  } catch (e) {
    return respostaErro(e);
  }
}

/** POST /api/provas — cria a prova (com a lista de alunos congelada). */
export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const b = await req.json();
    // { tipo: "trabalho", … }: seminário, trabalho etc. (nota digitada)
    const id = b?.tipo === "trabalho" ? await criarTrabalho(s.cpf, validarNovoTrabalho(b)) : await criarProva(s.cpf, validarNovaProva(b));
    return NextResponse.json({ id });
  } catch (e) {
    return respostaErro(e);
  }
}
