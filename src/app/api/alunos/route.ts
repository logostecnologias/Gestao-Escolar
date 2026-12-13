import { NextRequest, NextResponse } from "next/server";
import { carregarAlunosAuto } from "@/lib/geduc/cliente";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { exigirSessao, respostaErro } from "@/lib/api";

export const runtime = "nodejs";

const DATA = /^\d{2}\/\d{2}\/\d{4}$/;

export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const { idTurma, idDisciplina, dtInicio, dtFim, bimestres } = await req.json();

    if (!/^\d+$/.test(String(idTurma ?? "")) || !String(idDisciplina ?? "")) {
      throw new ErroGeduc("Selecione turma e componente curricular.", "validacao");
    }
    if (!DATA.test(String(dtInicio ?? "")) || !DATA.test(String(dtFim ?? ""))) {
      throw new ErroGeduc("Datas inválidas (use dd/mm/aaaa, na mesma semana).", "validacao");
    }
    const bims = Array.isArray(bimestres) ? bimestres.map(String).filter((b) => /^\d+$/.test(b)) : [];
    if (bims.length === 0) {
      throw new ErroGeduc("Bimestres indisponíveis. Reabra a turma.", "validacao");
    }

    const { alunos, idBimestre } = await carregarAlunosAuto(s.geduc, {
      idTurma: String(idTurma),
      idDisciplina: String(idDisciplina),
      dtInicio: String(dtInicio),
      dtFim: String(dtFim),
      bimestres: bims,
    });
    return NextResponse.json({ alunos, idBimestre });
  } catch (e) {
    return respostaErro(e);
  }
}
