import { NextRequest, NextResponse } from "next/server";
import { login, listarTurmas } from "@/lib/geduc/cliente";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { gravarSessao } from "@/lib/sessao";
import { registrarAcesso } from "@/lib/supabase";
import { respostaErro } from "@/lib/api";

export const runtime = "nodejs";

function soDigitos(s: string): string {
  return (s ?? "").replace(/\D/g, "");
}

export async function POST(req: NextRequest) {
  try {
    const { cpf, senha, ano } = await req.json();
    const cpfLimpo = soDigitos(cpf);
    const anoLimpo = soDigitos(ano) || String(new Date().getFullYear());

    if (cpfLimpo.length !== 11) {
      throw new ErroGeduc("Informe um CPF válido (11 dígitos).", "credencial");
    }
    if (!senha) {
      throw new ErroGeduc("Informe a senha.", "credencial");
    }

    const cookieGeduc = await login(cpfLimpo, String(senha), anoLimpo);
    await gravarSessao({ cpf: cpfLimpo, geduc: cookieGeduc, ano: anoLimpo });

    // cadastro automático — qualquer professor com login válido é aceito.
    // Uma falha no Supabase não deve impedir o professor de trabalhar.
    try {
      await registrarAcesso(cpfLimpo);
    } catch (e) {
      console.error("[login] registrarAcesso falhou:", e instanceof Error ? e.message : e);
    }

    const turmas = await listarTurmas(cookieGeduc);
    return NextResponse.json({ ok: true, turmas });
  } catch (e) {
    return respostaErro(e);
  }
}
