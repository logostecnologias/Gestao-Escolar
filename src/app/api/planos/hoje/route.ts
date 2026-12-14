import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { buscarPlano, planoDoComponente, validarData } from "@/lib/planos/banco";
import { semanaDoPlano } from "@/lib/planos/servidor";

export const runtime = "nodejs";

/**
 * GET /api/planos/hoje?turma=1&disciplina=2&data=2026-12-14&bimestre=44
 * Para o fim da chamada: a aula do dia no plano (ou `plano: null` se o
 * componente não tem plano — aí o cartão nem aparece).
 */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const q = req.nextUrl.searchParams;
    const turma = q.get("turma") ?? "";
    const disciplina = q.get("disciplina") ?? "";
    if (!/^\d+$/.test(turma) || !/^\d+$/.test(disciplina)) throw new ErroGeduc("Turma inválida.", "validacao");
    const data = validarData(q.get("data"));
    const id = await planoDoComponente(s.cpf, turma, disciplina);
    if (!id) return NextResponse.json({ plano: null });
    const { plano, aulas } = await buscarPlano(s.cpf, id);
    const semana = await semanaDoPlano(s.geduc, plano, aulas, data, q.get("bimestre"));
    return NextResponse.json({
      plano: { id: plano.id, nomeDisciplina: plano.nomeDisciplina, itens: plano.itens },
      idBimestre: semana.idBimestre,
      aula: semana.aulas.find((a) => a.data === data) ?? null,
      habilidades: semana.habilidades,
    });
  } catch (e) {
    return respostaErro(e);
  }
}
