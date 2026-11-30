import { NextResponse } from "next/server";
import { limparSessao } from "@/lib/sessao";

export const runtime = "nodejs";

export async function POST() {
  await limparSessao();
  return NextResponse.json({ ok: true });
}
