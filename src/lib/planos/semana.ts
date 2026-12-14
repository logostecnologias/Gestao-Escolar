/**
 * A SEMANA DO PLANO: junta o horário do Geduc (que dias tem aula) com o plano
 * (o que dar em cada aula). Puro — recebe a semana já lida do Geduc.
 *
 * Regra da fila: a próxima aula sem registro pega o próximo item do plano,
 * contando só o que já foi DADO (registros "dada"). Aula dupla = uma aula da
 * fila. Aulas antes do `inicio` do plano não recebem sugestão.
 *
 * Fase 1: semanas futuras também partem do ponto atual (não somamos as aulas
 * ainda não registradas das semanas anteriores) — a sugestão é sempre "o que
 * vem agora", e acerta sozinha conforme o professor confirma.
 */
import type { SemanaConteudo } from "@/lib/geduc/conteudo";
import { proximas, type Plano, type RegistroAula } from "./tipos";

export interface SugestaoAula {
  itemId: string;
  titulo: string;
  bimestre: number;
  habilidade: string;
  utematica: string;
  objcon: string;
  /** aula `aula` de `de` do item */
  aula: number;
  de: number;
}

export interface AulaVista {
  /** aaaa-mm-dd */
  data: string;
  /** horários no Geduc nesse dia (2 = aula dupla) */
  horarios: number;
  /** o que já está no Geduc */
  geduc: { lancado: boolean; codigo: string; utematica: string; objcon: string };
  registro: RegistroAula | null;
  sugestao: SugestaoAula | null;
  antesDoInicio: boolean;
}

export interface SemanaVista {
  segunda: string;
  idBimestre: string;
  aulas: AulaVista[];
  /** habilidades BNCC do Geduc para este componente, só as do ano da turma */
  habilidades: { codigo: string; texto: string }[];
}

/** O código serve para o ano? EF09LP05 (9º), EF89LP (8º e 9º), EF69LP (6º ao 9º), EF35… não. */
export function codigoDoAno(codigo: string, ano: number | null): boolean {
  if (!ano) return true;
  const m = codigo.match(/^EF(\d)(\d)/);
  if (!m) return true;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 0) return b === ano;
  return a <= ano && ano <= b;
}

/**
 * Ordem em que tentar os bimestres para uma semana: o pedido, o provável pela
 * data (mesma regra do boletim), o marcado como atual no Geduc, os demais.
 */
export function ordemBimestres(
  bimestres: { id: string; atual: boolean }[],
  segunda: string,
  pedido?: string | null,
): string[] {
  const ids = bimestres.map((b) => b.id);
  const mes = Number(segunda.slice(5, 7));
  const n = mes <= 4 ? 1 : mes <= 7 ? 2 : mes <= 9 ? 3 : 4;
  const ordem = [pedido ?? "", ids[Math.min(n - 1, ids.length - 1)] ?? "", bimestres.find((b) => b.atual)?.id ?? "", ...[...ids].reverse()];
  return [...new Set(ordem.filter((x) => ids.includes(x)))];
}

export function montarSemana(
  plano: Plano,
  registros: RegistroAula[],
  semana: SemanaConteudo,
  idBimestre: string,
): SemanaVista {
  // uma aula por data (aula dupla = 2 linhas no Geduc)
  const porData = new Map<string, SemanaConteudo["aulas"]>();
  for (const a of semana.aulas) porData.set(a.data, [...(porData.get(a.data) ?? []), a]);
  const datas = [...porData.keys()].sort();
  const regDe = new Map(registros.map((r) => [r.data, r]));

  const pendentes = datas.filter((d) => !regDe.has(d) && d >= plano.inicio);
  const sugs = proximas(plano.itens, registros, pendentes.length);
  const sugDe = new Map(pendentes.map((d, i) => [d, sugs[i]]));

  const aulas: AulaVista[] = datas.map((data) => {
    const linhas = porData.get(data)!;
    const l = linhas.find((x) => x.idConteudo) ?? linhas[0];
    const s = sugDe.get(data) ?? null;
    return {
      data,
      horarios: linhas.length,
      geduc: { lancado: linhas.some((x) => !!x.idConteudo), codigo: l.codigo, utematica: l.utematica, objcon: l.objcon },
      registro: regDe.get(data) ?? null,
      sugestao: s
        ? {
            itemId: s.item.id,
            titulo: s.item.titulo,
            bimestre: s.item.bimestre,
            habilidade: s.item.habilidade,
            utematica: s.item.utematica,
            objcon: s.item.objcon,
            aula: s.aula,
            de: s.de,
          }
        : null,
      antesDoInicio: data < plano.inicio,
    };
  });

  const vistos = new Set<string>();
  const habilidades = semana.habilidades
    .filter((h) => codigoDoAno(h.codigo, plano.anoEscolar))
    .filter((h) => (vistos.has(h.codigo) ? false : (vistos.add(h.codigo), true)))
    .map((h) => ({ codigo: h.codigo, texto: h.texto }));

  return { segunda: semana.segunda, idBimestre, aulas, habilidades };
}
