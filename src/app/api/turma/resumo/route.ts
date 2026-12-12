import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { listarTodasChamadas } from "@/lib/chamada/historico";
import { carregarBoletim } from "@/lib/prova/banco";
import { montarBoletim, type Boletim } from "@/lib/prova/relatorio";
import { listarAnotacoes } from "@/lib/turma/anotacoes";
import { montarResumoTurma, type Anotacao, type ChamadaEntrada } from "@/lib/turma/resumo";

export const runtime = "nodejs";

/**
 * GET /api/turma/resumo?turma=123
 * Cada aluno da turma com o que o SIEG sabe dele: frequência (chamadas feitas
 * aqui), notas (provas corrigidas aqui), anotações e os sinais de atenção.
 *
 * Uma fonte que falhar (ex.: tabela de anotações ainda não criada) não
 * derruba as outras: vem vazia e com um aviso.
 */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const idTurma = req.nextUrl.searchParams.get("turma") ?? "";
    if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");

    const avisos: string[] = [];
    const mensagem = (e: unknown) => (e instanceof ErroGeduc ? e.message : "");
    const [chamadas, boletim, anotacoes] = await Promise.all([
      listarTodasChamadas(s.cpf, idTurma).catch((e): ChamadaEntrada[] => {
        console.error("[resumo] chamadas:", e instanceof Error ? e.message : e);
        avisos.push(mensagem(e) || "Não consegui ler as chamadas agora.");
        return [];
      }),
      carregarBoletim(s.cpf, idTurma)
        .then(({ provas, respostas }) => montarBoletim(provas, respostas))
        .catch((e): Boletim => {
          console.error("[resumo] provas:", e instanceof Error ? e.message : e);
          avisos.push(mensagem(e) || "Não consegui ler as provas agora.");
          return { colunas: [], linhas: [] };
        }),
      listarAnotacoes(s.cpf, idTurma).catch((e): Anotacao[] => {
        console.error("[resumo] anotações:", e instanceof Error ? e.message : e);
        avisos.push(mensagem(e) || "Não consegui ler as anotações agora.");
        return [];
      }),
    ]);

    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const alunos = montarResumoTurma({ chamadas, boletim, anotacoes, hoje });
    return NextResponse.json({
      alunos,
      fontes: { chamadas: chamadas.length, provas: boletim.colunas.length, anotacoes: anotacoes.length },
      avisos,
      hoje,
    });
  } catch (e) {
    return respostaErro(e);
  }
}
