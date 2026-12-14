import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { buscarPlano } from "@/lib/planos/banco";
import { sincronizarCalendario } from "@/lib/planos/servidor";

export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/planos/:id/calendario { de?: "2026-02-02", semanas?: 6 }
 * Lê no Geduc (só leitura) os dias de aula de algumas semanas e guarda no
 * plano. O cliente repete com `de = proxima` até vir null.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const s = await exigirSessao();
    const { id } = await params;
    const b = await req.json().catch(() => ({}));
    const { plano } = await buscarPlano(s.cpf, id);
    const n = Math.min(8, Math.max(1, Number(b.semanas) || 6));
    const r = await sincronizarCalendario(s.geduc, s.cpf, plano, b.de ? String(b.de) : null, n);
    return NextResponse.json(r);
  } catch (e) {
    return respostaErro(e);
  }
}
