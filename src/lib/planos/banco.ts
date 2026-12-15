import { supabaseAdmin } from "@/lib/supabase";
import { ErroGeduc } from "@/lib/geduc/tipos";
import {
  MAX_TEXTO_DOC,
  MAX_TEXTO_PLANO,
  novoIdItem,
  type Calendario,
  type DocumentoPlano,
  type ItemPlano,
  type Plano,
  type RegistroAula,
  type SituacaoAula,
} from "./tipos";

/**
 * Planos de aula no Supabase. Tudo passa pelo servidor com a chave de serviço
 * e TODA consulta filtra pelo CPF de quem está logado.
 */

interface LinhaPlano {
  id: string;
  id_turma: string;
  nome_turma: string;
  id_disciplina: string;
  nome_disciplina: string;
  ano_escolar: number | null;
  livro: string | null;
  itens: ItemPlano[];
  inicio: string;
  criado_em: string;
  atualizado_em: string;
  /** migração de 15/12/2026: podem não existir */
  calendario?: Calendario | null;
  documento?: DocumentoPlano | null;
}

interface LinhaAula {
  data: string;
  situacao: SituacaoAula;
  item_id: string | null;
  habilidade: string;
  utematica: string;
  objcon: string;
  enviado_em: string | null;
}

const AVISO_MIGRACAO =
  "O banco ainda não tem as tabelas dos planos de aula. Rode o arquivo supabase/migracao-2026-12-14-planos.sql no SQL Editor do Supabase.";

function falha(e: { code?: string; message?: string } | null): never {
  if (e?.code === "42P01" || e?.code === "PGRST205" || /relation .* does not exist|could not find the table/i.test(e?.message ?? "")) {
    throw new ErroGeduc(AVISO_MIGRACAO, "desconhecido");
  }
  throw new Error(`Supabase: ${e?.message ?? "erro"}`);
}

function paraPlano(l: LinhaPlano): Plano {
  return {
    id: l.id,
    idTurma: l.id_turma,
    nomeTurma: l.nome_turma,
    idDisciplina: l.id_disciplina,
    nomeDisciplina: l.nome_disciplina,
    anoEscolar: l.ano_escolar,
    livro: l.livro,
    itens: Array.isArray(l.itens) ? l.itens : [],
    inicio: `${String(l.inicio).slice(0, 4)}-01-01`, // o plano vale o ano letivo todo
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
    calendario: l.calendario && typeof l.calendario === "object" ? l.calendario : {},
    documento: l.documento && typeof l.documento === "object" ? l.documento : {},
  };
}

const AVISO_MIGRACAO_CAL =
  "Falta uma migração dos planos de aula: rode supabase/migracao-2026-12-15-planos-calendario.sql no SQL Editor do Supabase.";

function falhaCal(e: { code?: string; message?: string } | null): never {
  if (/calendario|documento/i.test(e?.message ?? "") && /column|coluna/i.test(e?.message ?? "")) {
    throw new ErroGeduc(AVISO_MIGRACAO_CAL, "desconhecido");
  }
  falha(e);
}

/** Documento vindo da tela: só os campos conhecidos, texto limitado. */
export function validarDocumento(v: unknown): DocumentoPlano {
  const o = (v ?? {}) as Record<string, unknown>;
  const chaves: (keyof DocumentoPlano)[] = [
    "secretaria", "escola", "endereco", "contato", "professor", "cpf", "turno", "titulo", "inicio", "fim",
    "unidadesTematicas", "objetivos", "metodos", "avaliacao", "referencias", "atividades", "recursos", "observacao",
  ];
  const d: DocumentoPlano = {};
  for (const k of chaves) if (o[k] !== undefined) d[k] = texto(o[k], MAX_TEXTO_DOC);
  return d;
}

/** Guarda o calendário (mescla semanas novas por cima). */
export async function salvarCalendario(cpf: string, id: string, c: Calendario): Promise<void> {
  const { error } = await supabaseAdmin().from("planos").update({ calendario: c }).eq("id", id).eq("cpf", cpf);
  if (error) falhaCal(error);
}

function paraAula(l: LinhaAula): RegistroAula {
  return {
    data: String(l.data).slice(0, 10),
    situacao: l.situacao,
    itemId: l.item_id,
    habilidade: l.habilidade,
    utematica: l.utematica,
    objcon: l.objcon,
    enviadoEm: l.enviado_em,
  };
}

function texto(v: unknown, max = MAX_TEXTO_PLANO): string {
  return String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, max);
}

const RE_CODIGO = /^[A-Z]{2,3}\d{2}[A-Z]{2}\d{2,3}$/;

export function validarCodigo(v: unknown): string {
  const c = texto(v, 20).toUpperCase();
  if (c && !RE_CODIGO.test(c)) throw new ErroGeduc(`Código BNCC inválido: ${c}.`, "validacao");
  return c;
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;

export function validarData(v: unknown): string {
  const d = String(v ?? "");
  if (!RE_DATA.test(d) || Number.isNaN(Date.parse(d))) throw new ErroGeduc("Data inválida.", "validacao");
  return d;
}

/** Itens vindos da tela: limpa, garante id, bimestre 1–4 e aulas ≥ 1. Máx. 400. */
export function validarItens(v: unknown): ItemPlano[] {
  if (!Array.isArray(v)) throw new ErroGeduc("Plano inválido.", "validacao");
  if (v.length > 400) throw new ErroGeduc("O plano pode ter no máximo 400 itens.", "validacao");
  const vistos = new Set<string>();
  return v.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    let id = texto(o.id, 40).replace(/[^\w-]/g, "");
    if (!id || vistos.has(id)) id = novoIdItem();
    vistos.add(id);
    const item: ItemPlano = {
      id,
      bimestre: Math.min(4, Math.max(1, Math.round(Number(o.bimestre) || 1))),
      titulo: texto(o.titulo, 200) || "Aula",
      habilidade: validarCodigo(o.habilidade),
      utematica: texto(o.utematica),
      objcon: texto(o.objcon),
      aulas: Math.min(60, Math.max(1, Math.round(Number(o.aulas) || 1))),
    };
    const og = o.origem as ItemPlano["origem"] | undefined;
    if (og && typeof og === "object" && typeof og.livro === "string") {
      item.origem = {
        livro: texto(og.livro, 60),
        unidade: Number(og.unidade) || 0,
        capitulo: og.capitulo === null ? null : Number(og.capitulo) || null,
        secao: texto(og.secao, 60),
        paginas: Array.isArray(og.paginas) ? og.paginas.slice(0, 2).map(Number).filter(Number.isFinite) : undefined,
      };
    }
    if (Array.isArray(o.habilidades)) item.habilidades = o.habilidades.slice(0, 30).map((h) => validarCodigo(h)).filter(Boolean);
    return item;
  });
}

export async function listarPlanos(cpf: string, idTurma: string | null): Promise<(Plano & { aulas: RegistroAula[] })[]> {
  const db = supabaseAdmin();
  let q = db.from("planos").select("*").eq("cpf", cpf);
  if (idTurma) q = q.eq("id_turma", idTurma);
  const { data, error } = await q.order("criado_em");
  if (error) falha(error);
  const planos = ((data ?? []) as LinhaPlano[]).map(paraPlano);
  if (planos.length === 0) return [];
  const { data: au, error: e2 } = await db
    .from("plano_aulas")
    .select("plano_id, data, situacao, item_id, habilidade, utematica, objcon, enviado_em")
    .in(
      "plano_id",
      planos.map((p) => p.id),
    )
    .order("data");
  if (e2) falha(e2);
  const porPlano = new Map<string, RegistroAula[]>();
  for (const l of (au ?? []) as (LinhaAula & { plano_id: string })[]) {
    porPlano.set(l.plano_id, [...(porPlano.get(l.plano_id) ?? []), paraAula(l)]);
  }
  return planos.map((p) => ({ ...p, aulas: porPlano.get(p.id) ?? [] }));
}

export async function buscarPlano(cpf: string, id: string): Promise<{ plano: Plano; aulas: RegistroAula[] }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroGeduc("Plano não encontrado.", "validacao");
  const db = supabaseAdmin();
  const { data, error } = await db.from("planos").select("*").eq("id", id).eq("cpf", cpf).maybeSingle();
  if (error) falha(error);
  if (!data) throw new ErroGeduc("Plano não encontrado.", "validacao");
  const { data: au, error: e2 } = await db.from("plano_aulas").select("*").eq("plano_id", id).order("data");
  if (e2) falha(e2);
  return { plano: paraPlano(data as LinhaPlano), aulas: ((au ?? []) as LinhaAula[]).map(paraAula) };
}

/** O plano da disciplina que contém este componente, nesta turma (ou null). */
export async function planoDoComponente(cpf: string, idTurma: string, idDisciplina: string): Promise<string | null> {
  // o plano é da disciplina: `id_disciplina` guarda os componentes ("308971,308972")
  const { data, error } = await supabaseAdmin().from("planos").select("id, id_disciplina").eq("cpf", cpf).eq("id_turma", idTurma);
  if (error) falha(error);
  const p = ((data ?? []) as { id: string; id_disciplina: string }[]).find((x) => x.id_disciplina.split(",").includes(idDisciplina));
  return p?.id ?? null;
}

export async function criarPlano(
  cpf: string,
  p: {
    idTurma: string;
    nomeTurma: string;
    idDisciplina: string;
    nomeDisciplina: string;
    anoEscolar: number | null;
    livro: string | null;
    itens: ItemPlano[];
    inicio: string;
    documento?: DocumentoPlano;
  },
): Promise<string> {
  const { data, error } = await supabaseAdmin()
    .from("planos")
    .insert({
      cpf,
      id_turma: p.idTurma,
      nome_turma: p.nomeTurma,
      id_disciplina: p.idDisciplina,
      nome_disciplina: p.nomeDisciplina,
      ano_escolar: p.anoEscolar,
      livro: p.livro,
      itens: p.itens,
      inicio: p.inicio,
      ...(p.documento && Object.keys(p.documento).length ? { documento: p.documento } : {}),
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") throw new ErroGeduc("Já existe um plano para este componente nesta turma.", "validacao");
    falha(error);
  }
  return (data as { id: string }).id;
}

export async function atualizarPlano(cpf: string, id: string, b: Record<string, unknown>): Promise<void> {
  await buscarPlano(cpf, id);
  const mud: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (b.itens !== undefined) mud.itens = validarItens(b.itens);
  if (b.inicio !== undefined) mud.inicio = validarData(b.inicio);
  if (b.documento !== undefined) mud.documento = validarDocumento(b.documento);
  const { error } = await supabaseAdmin().from("planos").update(mud).eq("id", id).eq("cpf", cpf);
  if (error) falhaCal(error);
}

export async function apagarPlano(cpf: string, id: string): Promise<void> {
  await buscarPlano(cpf, id);
  const { error } = await supabaseAdmin().from("planos").delete().eq("id", id).eq("cpf", cpf);
  if (error) falha(error);
}

/** Grava o que aconteceu numa aula (antes de ir ao Geduc). */
export async function registrarAula(
  cpf: string,
  planoId: string,
  r: { data: string; situacao: SituacaoAula; itemId: string | null; habilidade: string; utematica: string; objcon: string },
): Promise<void> {
  await buscarPlano(cpf, planoId);
  const { error } = await supabaseAdmin()
    .from("plano_aulas")
    .upsert(
      {
        plano_id: planoId,
        data: r.data,
        situacao: r.situacao,
        item_id: r.situacao === "dada" ? r.itemId : null,
        habilidade: r.habilidade,
        utematica: r.utematica,
        objcon: r.objcon,
        enviado_em: null,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: "plano_id,data" },
    );
  if (error) falha(error);
}

export async function marcarEnviada(cpf: string, planoId: string, data: string): Promise<void> {
  await buscarPlano(cpf, planoId);
  const agora = new Date().toISOString();
  const { error } = await supabaseAdmin()
    .from("plano_aulas")
    .update({ enviado_em: agora, atualizado_em: agora })
    .eq("plano_id", planoId)
    .eq("data", data);
  if (error) falha(error);
}

export async function desfazerAula(cpf: string, planoId: string, data: string): Promise<void> {
  await buscarPlano(cpf, planoId);
  const { error } = await supabaseAdmin().from("plano_aulas").delete().eq("plano_id", planoId).eq("data", data);
  if (error) falha(error);
}
