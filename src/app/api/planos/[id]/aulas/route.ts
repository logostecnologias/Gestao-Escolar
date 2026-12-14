import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { buscarPlano, desfazerAula, registrarAula, validarData } from "@/lib/planos/banco";
import { enviarAula, semanaDoPlano } from "@/lib/planos/servidor";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/planos/:id/aulas?data=2026-12-14&bimestre=44
 * As aulas da semana de `data` no Geduc (só leitura) com a sugestão do plano.
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const { plano, aulas } = await buscarPlano(s.cpf, id);
    const data = req.nextUrl.searchParams.get("data") ?? new Date().toISOString().slice(0, 10);
    const semana = await semanaDoPlano(s.geduc, plano, aulas, data, req.nextUrl.searchParams.get("bimestre"));
    return NextResponse.json({ semana });
  } catch (e) {
    return respostaErro(e);
  }
}

/**
 * POST /api/planos/:id/aulas
 *  { acao: "enviar", data, idBimestre, situacao: "dada"|"outro", itemId?, habilidade, utematica, objcon }
 *    → registra e lança no Geduc (as duas linhas da aula dupla);
 *  { acao: "sem_aula", data } → não houve aula (não gasta item; nada vai ao Geduc);
 *  { acao: "desfazer", data } → apaga o registro no SIEG (o que já foi ao Geduc fica lá).
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const b = await req.json();
    const { plano } = await buscarPlano(s.cpf, id);
    if (b.acao === "enviar") {
      const r = await enviarAula(s.cpf, s.geduc, plano, b);
      return NextResponse.json(r);
    }
    const data = validarData(b.data);
    if (b.acao === "sem_aula") {
      await registrarAula(s.cpf, plano.id, { data, situacao: "sem_aula", itemId: null, habilidade: "", utematica: "", objcon: "" });
      return NextResponse.json({ ok: true });
    }
    if (b.acao === "desfazer") {
      await desfazerAula(s.cpf, plano.id, data);
      return NextResponse.json({ ok: true });
    }
    throw new ErroGeduc("Ação inválida.", "validacao");
  } catch (e) {
    return respostaErro(e);
  }
}
