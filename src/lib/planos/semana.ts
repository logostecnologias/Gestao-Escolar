/**
 * A SEMANA DO PLANO: junta o horário do Geduc (que dias tem aula, em cada
 * componente da disciplina) com a agenda do plano. Puro.
 *
 * Um dia de aula = UMA aula da fila, não importa quantos horários (aula dupla)
 * nem quantos componentes (Leit. e Análise + Produção Textual no mesmo dia).
 */
import type { AulaConteudo, HabilidadeGeduc } from "@/lib/geduc/conteudo";
import { agenda, type AulaCalendario, type Plano, type RegistroAula } from "./tipos";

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
  /** horários no Geduc nesse dia (somando componentes; 2 = aula dupla) */
  horarios: number;
  /** componentes com horário no dia */
  componentes: string[];
  /** o que já está no Geduc */
  geduc: { lancado: boolean; codigo: string; utematica: string; objcon: string };
  registro: RegistroAula | null;
  sugestao: SugestaoAula | null;
  antesDoInicio: boolean;
}

export interface SemanaVista {
  segunda: string;
  aulas: AulaVista[];
  /** habilidades BNCC do Geduc para a disciplina, só as do ano da turma */
  habilidades: { codigo: string; texto: string }[];
}

/** Linha do Geduc com o componente de onde veio. */
export type LinhaSemana = AulaConteudo & { componente: string };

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

/** Linhas do Geduc (todos os componentes) → um dia de aula por data. */
export function aulasDasLinhas(linhas: LinhaSemana[]): AulaCalendario[] {
  const m = new Map<string, AulaCalendario>();
  for (const l of linhas) {
    const a = m.get(l.data) ?? { data: l.data, horarios: 0, componentes: [] };
    a.horarios++;
    if (!a.componentes.includes(l.componente)) a.componentes.push(l.componente);
    m.set(l.data, a);
  }
  return [...m.values()].sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * Monta a semana. `datasDoAno` = dias de aula do calendário guardado (para a
 * fila contar as aulas de antes desta semana); as datas da semana lida agora
 * valem por cima.
 */
export function montarSemana(
  plano: Plano,
  registros: RegistroAula[],
  segunda: string,
  linhas: LinhaSemana[],
  habilidadesGeduc: HabilidadeGeduc[],
  datasDoAno: string[],
): SemanaVista {
  const dias = aulasDasLinhas(linhas);
  const fimSemana = (() => {
    const [a, m, d] = segunda.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d + 6)).toISOString().slice(0, 10);
  })();
  // fora desta semana vale o calendário; dentro, o que o Geduc disse agora
  const datas = [...datasDoAno.filter((d) => d < segunda || d > fimSemana), ...dias.map((d) => d.data)];
  const ag = agenda(plano.itens, registros, datas, plano.inicio);

  const aulas: AulaVista[] = dias.map((dia) => {
    const doDia = linhas.filter((l) => l.data === dia.data);
    const l = doDia.find((x) => x.idConteudo) ?? doDia[0];
    const a = ag.get(dia.data);
    const s = a?.sugestao ?? null;
    return {
      data: dia.data,
      horarios: dia.horarios,
      componentes: dia.componentes,
      geduc: { lancado: doDia.some((x) => !!x.idConteudo), codigo: l.codigo, utematica: l.utematica, objcon: l.objcon },
      registro: a?.registro ?? null,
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
      antesDoInicio: dia.data < plano.inicio,
    };
  });

  const vistos = new Set<string>();
  const habilidades = habilidadesGeduc
    .filter((h) => codigoDoAno(h.codigo, plano.anoEscolar))
    .filter((h) => (vistos.has(h.codigo) ? false : (vistos.add(h.codigo), true)))
    .map((h) => ({ codigo: h.codigo, texto: h.texto }));

  return { segunda, aulas, habilidades };
}
