import { createClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase no servidor, com a chave service_role.
 *
 * Usamos SÓ no servidor (Route Handlers). A chave service_role nunca vai para o
 * navegador. A única tabela por enquanto é `professores`, que guarda apenas o
 * CPF de quem já entrou — nenhuma senha.
 */
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  // chave de servidor: formato novo (sb_secret_...) ou o antigo service_role
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase não configurado: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY.");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Registra (ou atualiza o último acesso de) um professor pelo CPF.
 * Qualquer professor com login válido no Geduc é aceito — isto é só o cadastro
 * automático de quem usou o app.
 */
export async function registrarAcesso(cpf: string): Promise<void> {
  const db = supabaseAdmin();
  const { error } = await db
    .from("professores")
    .upsert(
      { cpf, ultimo_acesso: new Date().toISOString() },
      { onConflict: "cpf" },
    );
  // o supabase-js devolve o erro em vez de lançar: sem isto a falha some calada
  if (error) throw new Error(`${error.code ?? ""} ${error.message}`.trim());
}
