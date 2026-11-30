import { NextRequest, NextResponse } from "next/server";
import { salvarChamada } from "@/lib/geduc/cliente";
import { ErroGeduc, type LinhaSalvar, type Registro } from "@/lib/geduc/tipos";
import { exigirSessao, respostaErro } from "@/lib/api";
import { gravarPendente, marcarResultado } from "@/lib/chamada/historico";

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

    // 1) histórico ANTES do Geduc — se o Geduc falhar, o professor refaz daqui.
    //    Uma falha no Supabase não pode impedir a chamada de ir ao Geduc.
    let idHistorico: string | null = null;
    try {
      const [d, m, a] = String(dtInicio).split("/");
      idHistorico = await gravarPendente(s.cpf, {
        idTurma: String(idTurma),
        nomeTurma: String(body.nomeTurma ?? "").slice(0, 120),
        idDisciplina: String(idDisciplina),
        nomeDisciplina: String(body.nomeDisciplina ?? "").slice(0, 160),
        dataAula: `${a}-${m}-${d}`,
        idBimestre: String(idBimestre),
        alunos: linhas.map((l: Record<string, unknown>, i: number) => ({
          idAluno: limpas[i].idAluno,
          diaReg: limpas[i].diaReg,
          ordem: Number(l.ordem) || i + 1,
          nome: String(l.nome ?? "").slice(0, 160),
          registro: limpas[i].registro,
        })),
      });
    } catch (e) {
      console.error("[salvar] histórico não gravado:", e instanceof Error ? e.message : e);
    }

    // 2) envia ao Geduc e registra o resultado
    try {
      await salvarChamada(s.geduc, {
        idTurma: String(idTurma),
        idDisciplina: String(idDisciplina),
        idBimestre: String(idBimestre),
        dtInicio: String(dtInicio),
        dtFim: String(dtFim),
        linhas: limpas,
      });
    } catch (e) {
      if (idHistorico) {
        const msg = e instanceof Error ? e.message : "Falha ao enviar ao Geduc.";
        await marcarResultado(s.cpf, idHistorico, msg).catch(() => {});
      }
      throw e;
    }
    if (idHistorico) await marcarResultado(s.cpf, idHistorico, null).catch(() => {});

    return NextResponse.json({ ok: true, historico: !!idHistorico });
  } catch (e) {
    return respostaErro(e);
  }
}
