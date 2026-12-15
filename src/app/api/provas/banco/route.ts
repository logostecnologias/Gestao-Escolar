import { NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { carregarProvasComRespostas } from "@/lib/prova/banco";
import { montarBancoQuestoes } from "@/lib/prova/bancoQuestoes";

export const runtime = "nodejs";

/**
 * GET /api/provas/banco — banco de questões do professor: todas as questões
 * de todas as provas (de todas as turmas), com o acerto de cada uma, os
 * assuntos e as provas reaproveitadas em mais de uma turma.
 */
export async function GET() {
  try {
    const s = await exigirSessao();
    const { provas, respostas } = await carregarProvasComRespostas(s.cpf, null);
    // trabalhos não têm questões
    return NextResponse.json(montarBancoQuestoes(provas.filter((p) => p.tipo !== "trabalho"), respostas));
  } catch (e) {
    return respostaErro(e);
  }
}
