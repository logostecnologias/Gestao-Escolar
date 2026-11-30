import { NextRequest, NextResponse } from "next/server";
import { salvarChamada } from "@/lib/geduc/cliente";
import { ErroGeduc, type LinhaSalvar, type Registro } from "@/lib/geduc/tipos";
import { exigirSessao, respostaErro } from "@/lib/api";

export const runtime = "nodejs";

const DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const VALIDO: Registro[] = ["P", "F", "FJ", ""];

export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const body = await req.json();
    const { idTurma, idDisciplina, idBimestre, dtInicio, dtFim, linhas } = body;

    if (!/^\d+$/.test(String(idTurma ?? "")) || !String(idDisciplina ?? "") || !String(idBimestre ?? "")) {
      throw new ErroGeduc("Dados da chamada incompletos.", "validacao");
    }
    if (!DATA.test(String(dtInicio ?? "")) || !DATA.test(String(dtFim ?? ""))) {
      throw new ErroGeduc("Datas inválidas.", "validacao");
    }
    if (!Array.isArray(linhas) || linhas.length === 0) {
      throw new ErroGeduc("Nenhum aluno para salvar.", "validacao");
    }

    const limpas: LinhaSalvar[] = linhas.map((l: unknown) => {
      const o = l as Record<string, unknown>;
      const registro = String(o.registro ?? "") as Registro;
      if (!VALIDO.includes(registro)) {
        throw new ErroGeduc("Marcação de presença inválida.", "validacao");
      }
      return {
        idAluno: String(o.idAluno ?? ""),
        diaReg: String(o.diaReg ?? ""),
        idPresenca: String(o.idPresenca ?? ""),
        registro,
      };
    });

    await salvarChamada(s.geduc, {
      idTurma: String(idTurma),
      idDisciplina: String(idDisciplina),
      idBimestre: String(idBimestre),
      dtInicio: String(dtInicio),
      dtFim: String(dtFim),
      linhas: limpas,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return respostaErro(e);
  }
}
