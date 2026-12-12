"use client";

/**
 * Lado do navegador das telas de alunos (lista, ficha, atenção):
 *  - o resumo da turma (o que o SIEG sabe de cada aluno);
 *  - a lista de alunos do Geduc, para mostrar também quem ainda não tem
 *    nada registrado aqui (chamada da semana atual, a mesma da Frequência).
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AlunoDia, ContextoRegistro } from "@/lib/geduc/tipos";
import { SemSessao, pedir } from "@/lib/prova/http";
import { normalizarNome } from "@/lib/prova/relatorio";
import { chaveDoAluno, ehTransferido, limparNome, type ResumoAluno } from "./resumo";

export interface ResumoTurma {
  alunos: ResumoAluno[];
  fontes: { chamadas: number; provas: number; anotacoes: number };
  avisos: string[];
  hoje: string;
}

/** Aluno "vazio" (só da lista do Geduc, sem nada registrado no SIEG). */
export function alunoVazio(idAluno: string, nome: string): ResumoAluno {
  return {
    chave: chaveDoAluno(idAluno, nome),
    idAluno,
    nome: limparNome(nome),
    transferido: ehTransferido(nome),
    aulas: 0,
    faltas: 0,
    justificadas: 0,
    frequenciaPct: null,
    faltasSeguidas: 0,
    listaFaltas: [],
    notas: [],
    medias: [],
    anotacoes: [],
    sinais: [],
  };
}

/** Lista de alunos do Geduc pela chamada da semana atual (vazia se não houver aula). */
export async function buscarListaGeduc(idTurma: string): Promise<{ idAluno: string; nome: string }[]> {
  const ctx = await pedir<ContextoRegistro>("/api/registro", "POST", { idTurma });
  const disc = ctx.disciplinas[0];
  if (!disc || ctx.bimestres.length === 0) return [];
  const d = await pedir<{ alunos: AlunoDia[] }>("/api/alunos", "POST", {
    idTurma,
    idDisciplina: disc.id,
    dtInicio: ctx.dataInicioPadrao,
    dtFim: ctx.dataFimPadrao,
    bimestres: ctx.bimestres.map((b) => b.id),
  });
  const vistos = new Set<string>();
  return [...d.alunos]
    .sort((a, b) => a.ordem - b.ordem)
    .filter((a) => (vistos.has(a.idAluno) ? false : (vistos.add(a.idAluno), true)))
    .map((a) => ({ idAluno: a.idAluno, nome: a.nome }));
}

/** Junta os alunos do Geduc que ainda não aparecem no resumo. */
export function juntarComGeduc(alunos: ResumoAluno[], geduc: { idAluno: string; nome: string }[]): ResumoAluno[] {
  const chaves = new Set(alunos.map((a) => a.chave));
  const nomes = new Set(alunos.map((a) => normalizarNome(a.nome)));
  // o Geduc pode saber de uma transferência que ainda não chegou ao SIEG
  const saiu = new Set(geduc.filter((g) => ehTransferido(g.nome)).map((g) => chaveDoAluno(g.idAluno, g.nome)));
  const atualizados = saiu.size
    ? alunos.map((a) => (saiu.has(a.chave) && !a.transferido ? { ...a, transferido: true, sinais: [] } : a))
    : alunos;
  const novos = geduc
    .filter((g) => !chaves.has(chaveDoAluno(g.idAluno, g.nome)) && !nomes.has(normalizarNome(limparNome(g.nome))))
    .map((g) => alunoVazio(g.idAluno, g.nome));
  // transferidos no fim da lista
  return [...atualizados, ...novos].sort(
    (a, b) => Number(a.transferido) - Number(b.transferido) || a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }),
  );
}

/** Endereço da ficha de um aluno. */
export function linkFicha(idTurma: string, nomeTurma: string, a: Pick<ResumoAluno, "chave" | "idAluno" | "nome">): string {
  const p = new URLSearchParams({ turma: idTurma, nome: nomeTurma, aluno: a.chave, n: a.nome, id: a.idAluno });
  return `/alunos/ficha?${p.toString()}`;
}

/** Carrega o resumo da turma; erro de sessão leva ao login. */
export function useResumoTurma(idTurma: string) {
  const router = useRouter();
  const [dados, setDados] = useState<ResumoTurma | null>(null);
  const [erro, setErro] = useState("");

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  useEffect(() => {
    if (!/^\d+$/.test(idTurma)) {
      router.replace("/turmas");
      return;
    }
    pedir<ResumoTurma>(`/api/turma/resumo?turma=${idTurma}`)
      .then(setDados)
      .catch((e) => {
        setDados({ alunos: [], fontes: { chamadas: 0, provas: 0, anotacoes: 0 }, avisos: [], hoje: "" });
        tratar(e);
      });
  }, [idTurma, router, tratar]);

  return { dados, setDados, erro, setErro, tratar };
}
