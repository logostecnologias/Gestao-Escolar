import { supabaseAdmin } from "@/lib/supabase";
import type { Registro } from "@/lib/geduc/tipos";

/**
 * HISTÓRICO DE CHAMADAS no Supabase.
 *
 * A chamada é gravada antes de ir ao Geduc (status "pendente") e depois marcada
 * como "enviada" ou "erro". Assim, se o Geduc recusar ou cair, o professor
 * refaz a partir do histórico. Toda consulta filtra pelo CPF do dono.
 */

export type StatusChamada = "pendente" | "enviada" | "erro";

export interface AlunoChamada {
  idAluno: string;
  diaReg: string;
  ordem: number;
  nome: string;
  registro: Registro;
}

export interface ChamadaSalva {
  id: string;
  idTurma: string;
  nomeTurma: string;
  idDisciplina: string;
  nomeDisciplina: string;
  /** aaaa-mm-dd */
  dataAula: string;
  idBimestre: string;
  alunos: AlunoChamada[];
  status: StatusChamada;
  erro: string | null;
  atualizadoEm: string;
  enviadaEm: string | null;
}

interface Linha {
  id: string;
  id_turma: string;
  nome_turma: string;
  id_disciplina: string;
  nome_disciplina: string;
  data_aula: string;
  id_bimestre: string;
  alunos: AlunoChamada[];
  status: StatusChamada;
  erro: string | null;
  atualizado_em: string;
  enviada_em: string | null;
}

function paraChamada(l: Linha): ChamadaSalva {
  return {
    id: l.id,
    idTurma: l.id_turma,
    nomeTurma: l.nome_turma,
    idDisciplina: l.id_disciplina,
    nomeDisciplina: l.nome_disciplina,
    dataAula: l.data_aula,
    idBimestre: l.id_bimestre,
    alunos: l.alunos ?? [],
    status: l.status,
    erro: l.erro,
    atualizadoEm: l.atualizado_em,
    enviadaEm: l.enviada_em,
  };
}

function falha(e: { message?: string } | null): never {
  throw new Error(`Supabase: ${e?.message ?? "erro"}`);
}

/** Grava (ou atualiza) a chamada do dia como pendente, antes do envio. Devolve o id. */
export async function gravarPendente(
  cpf: string,
  c: {
    idTurma: string;
    nomeTurma: string;
    idDisciplina: string;
    nomeDisciplina: string;
    dataAula: string;
    idBimestre: string;
    alunos: AlunoChamada[];
  },
): Promise<string> {
  const agora = new Date().toISOString();
  const { data, error } = await supabaseAdmin()
    .from("chamadas")
    .upsert(
      {
        cpf,
        id_turma: c.idTurma,
        nome_turma: c.nomeTurma,
        id_disciplina: c.idDisciplina,
        nome_disciplina: c.nomeDisciplina,
        data_aula: c.dataAula,
        id_bimestre: c.idBimestre,
        alunos: c.alunos,
        status: "pendente",
        erro: null,
        atualizado_em: agora,
      },
      { onConflict: "cpf,id_turma,id_disciplina,data_aula" },
    )
    .select("id")
    .single();
  if (error || !data) falha(error);
  return (data as { id: string }).id;
}

/** Marca o resultado do envio ao Geduc. */
export async function marcarResultado(cpf: string, id: string, erro: string | null): Promise<void> {
  const agora = new Date().toISOString();
  const { error } = await supabaseAdmin()
    .from("chamadas")
    .update(
      erro
        ? { status: "erro", erro: erro.slice(0, 500), atualizado_em: agora }
        : { status: "enviada", erro: null, atualizado_em: agora, enviada_em: agora },
    )
    .eq("id", id)
    .eq("cpf", cpf);
  if (error) falha(error);
}

/** As chamadas mais recentes do professor nessa turma. */
export async function listarChamadas(cpf: string, idTurma: string, limite = 20): Promise<ChamadaSalva[]> {
  const { data, error } = await supabaseAdmin()
    .from("chamadas")
    .select("id,id_turma,nome_turma,id_disciplina,nome_disciplina,data_aula,id_bimestre,alunos,status,erro,atualizado_em,enviada_em")
    .eq("cpf", cpf)
    .eq("id_turma", idTurma)
    .order("data_aula", { ascending: false })
    .order("atualizado_em", { ascending: false })
    .limit(limite);
  if (error) falha(error);
  return (data as Linha[]).map(paraChamada);
}

/**
 * TODAS as chamadas do professor nessa turma (para a frequência de cada
 * aluno). Pagina para não perder linha no corte de 1000 do Supabase.
 */
export async function listarTodasChamadas(cpf: string, idTurma: string): Promise<ChamadaSalva[]> {
  const PAGINA = 1000;
  const saida: ChamadaSalva[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabaseAdmin()
      .from("chamadas")
      .select("id,id_turma,nome_turma,id_disciplina,nome_disciplina,data_aula,id_bimestre,alunos,status,erro,atualizado_em,enviada_em")
      .eq("cpf", cpf)
      .eq("id_turma", idTurma)
      .order("data_aula", { ascending: true })
      .order("id", { ascending: true })
      .range(de, de + PAGINA - 1);
    if (error) falha(error);
    saida.push(...(data as Linha[]).map(paraChamada));
    if (!data || data.length < PAGINA) break;
  }
  return saida;
}
