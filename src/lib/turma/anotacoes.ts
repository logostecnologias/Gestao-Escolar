import { supabaseAdmin } from "@/lib/supabase";
import { ErroGeduc } from "@/lib/geduc/tipos";
import type { Anotacao, TipoAnotacao } from "./resumo";

/**
 * ANOTAÇÕES E OCORRÊNCIAS por aluno, no Supabase. São do professor que
 * escreveu: toda consulta filtra pelo CPF de quem está logado.
 */

const TIPOS: TipoAnotacao[] = ["ocorrencia", "elogio", "responsavel", "observacao"];
export const MAX_TEXTO_ANOTACAO = 2000;

interface Linha {
  id: string;
  id_aluno: string;
  nome_aluno: string;
  tipo: TipoAnotacao;
  texto: string;
  data: string;
  criado_em: string;
}

function paraAnotacao(l: Linha): Anotacao {
  return {
    id: l.id,
    idAluno: l.id_aluno,
    nomeAluno: l.nome_aluno,
    tipo: l.tipo,
    texto: l.texto,
    data: l.data,
    criadoEm: l.criado_em,
  };
}

function falha(e: { code?: string; message?: string } | null): never {
  const msg = e?.message ?? "";
  if (e?.code === "42P01" || e?.code === "PGRST205" || /does not exist|could not find the table/i.test(msg)) {
    throw new ErroGeduc(
      "O banco ainda não tem a tabela de anotações. Rode o arquivo supabase/migracao-2026-12-12.sql no SQL Editor do Supabase.",
      "desconhecido",
    );
  }
  throw new Error(`Supabase: ${msg || "erro"}`);
}

function texto(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

export async function listarAnotacoes(cpf: string, idTurma: string): Promise<Anotacao[]> {
  const PAGINA = 1000;
  const saida: Anotacao[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabaseAdmin()
      .from("anotacoes")
      .select("id,id_aluno,nome_aluno,tipo,texto,data,criado_em")
      .eq("cpf", cpf)
      .eq("id_turma", idTurma)
      .order("data", { ascending: false })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) falha(error);
    saida.push(...(data as Linha[]).map(paraAnotacao));
    if (!data || data.length < PAGINA) break;
  }
  return saida;
}

export async function criarAnotacao(cpf: string, b: Record<string, unknown>): Promise<Anotacao> {
  const idTurma = texto(b.idTurma, 20);
  if (!/^\d+$/.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
  const idAluno = texto(b.idAluno, 30);
  if (idAluno && !/^[\w-]+$/.test(idAluno)) throw new ErroGeduc("Aluno inválido.", "validacao");
  const nomeAluno = texto(b.nomeAluno, 160);
  if (!nomeAluno) throw new ErroGeduc("Aluno inválido.", "validacao");
  const tipo = String(b.tipo ?? "") as TipoAnotacao;
  if (!TIPOS.includes(tipo)) throw new ErroGeduc("Escolha o tipo da anotação.", "validacao");
  const corpo = texto(b.texto, MAX_TEXTO_ANOTACAO);
  if (!corpo) throw new ErroGeduc("Escreva a anotação.", "validacao");
  const data = texto(b.data, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) throw new ErroGeduc("Data inválida.", "validacao");

  const { data: linha, error } = await supabaseAdmin()
    .from("anotacoes")
    .insert({
      cpf,
      id_turma: idTurma,
      nome_turma: texto(b.nomeTurma, 80),
      id_aluno: idAluno,
      nome_aluno: nomeAluno,
      tipo,
      texto: corpo,
      data,
    })
    .select("id,id_aluno,nome_aluno,tipo,texto,data,criado_em")
    .single();
  if (error || !linha) falha(error);
  return paraAnotacao(linha as Linha);
}

export async function apagarAnotacao(cpf: string, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroGeduc("Anotação não encontrada.", "validacao");
  const { error } = await supabaseAdmin().from("anotacoes").delete().eq("id", id).eq("cpf", cpf);
  if (error) falha(error);
}
