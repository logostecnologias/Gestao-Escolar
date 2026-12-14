/**
 * PLANOS DE AULA — tipos e regras puras (servem ao navegador e ao servidor).
 *
 * A ideia (Markus, 14/12/2026): o professor monta UMA vez o plano do ano de
 * cada turma + componente (de um livro, de outra turma ou do zero). O plano é
 * uma FILA de itens em ordem, cada um com quantas aulas leva. As datas vêm do
 * horário do professor no Geduc: cada aula pega o próximo item da fila. No dia,
 * o professor só confirma (ou altera) e o SIEG lança no Geduc. Aula que não
 * aconteceu ("Não teve aula") não gasta item — o plano nunca fica descompassado
 * e não precisa do calendário da SEMED.
 *
 * Aula dupla (dois horários no mesmo dia) conta como UMA aula da fila e o
 * mesmo conteúdo vai para os dois horários no Geduc (decisão do Markus).
 *
 * O Geduc pede, por aula: data, UM código BNCC (lista fechada dele), unidade
 * temática e objeto do conhecimento (textos livres). Campos extras (objetivos
 * etc.) só nos documentos mensal/anual.
 */

export interface ItemPlano {
  /** id estável (não muda ao reordenar) — as aulas dadas apontam para ele */
  id: string;
  /** 1–4 */
  bimestre: number;
  /** como aparece na lista ("Cap. 1 · A língua em foco") */
  titulo: string;
  /** código BNCC que vai ao Geduc (ex.: EF09LP05) */
  habilidade: string;
  /** "Unidade Temática/Práticas de Linguagem/Eixos" no Geduc */
  utematica: string;
  /** "Obj. de Conhecimento/Conteúdo" no Geduc */
  objcon: string;
  /** quantas aulas o item leva (≥ 1) */
  aulas: number;
  /** de onde veio (livro), para os documentos */
  origem?: { livro: string; unidade: number; capitulo: number | null; secao: string; paginas?: number[] };
  /** outras habilidades trabalhadas (documentos) */
  habilidades?: string[];
}

export interface Plano {
  id: string;
  idTurma: string;
  nomeTurma: string;
  idDisciplina: string;
  nomeDisciplina: string;
  anoEscolar: number | null;
  livro: string | null;
  itens: ItemPlano[];
  /** aaaa-mm-dd: aulas a partir deste dia seguem o plano */
  inicio: string;
  criadoEm: string;
  atualizadoEm: string;
}

/**
 * O que aconteceu numa aula:
 *  - "dada": seguiu um item do plano (gasta uma aula dele);
 *  - "outro": deu outra coisa (não gasta item; o conteúdo vai ao Geduc);
 *  - "sem_aula": não houve aula (não gasta nada; nada vai ao Geduc).
 */
export type SituacaoAula = "dada" | "outro" | "sem_aula";

export interface RegistroAula {
  /** aaaa-mm-dd */
  data: string;
  situacao: SituacaoAula;
  itemId: string | null;
  habilidade: string;
  utematica: string;
  objcon: string;
  /** quando foi lançado no Geduc (null = ainda não) */
  enviadoEm: string | null;
}

/** Ano escolar pelo nome da turma: "Turma 91" → 9 (1º dígito do número). */
export function anoDaTurma(nome: string): number | null {
  const m = String(nome ?? "").match(/(\d)\d\b/);
  const n = m ? Number(m[1]) : NaN;
  return n >= 1 && n <= 9 ? n : null;
}

/** Quantas aulas de cada item já foram dadas (pelos registros "dada"). */
export function aulasDadas(registros: RegistroAula[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of registros) if (r.situacao === "dada" && r.itemId) m.set(r.itemId, (m.get(r.itemId) ?? 0) + 1);
  return m;
}

export interface Sugestao {
  item: ItemPlano;
  /** índice do item na fila (0…) */
  indice: number;
  /** esta é a aula `aula` de `de` do item */
  aula: number;
  de: number;
}

/**
 * Próximos itens da fila para `n` aulas ainda sem registro, em ordem. Começa
 * no primeiro item que ainda tem aula por dar (pelos registros) e avança uma
 * aula por vez. Acabou o plano → null.
 */
export function proximas(itens: ItemPlano[], registros: RegistroAula[], n: number): (Sugestao | null)[] {
  const dadas = aulasDadas(registros);
  const out: (Sugestao | null)[] = [];
  let i = 0;
  let usadas = 0; // aulas já projetadas no item i
  for (let k = 0; k < n; k++) {
    while (i < itens.length && (dadas.get(itens[i].id) ?? 0) + usadas >= Math.max(1, itens[i].aulas)) {
      i++;
      usadas = 0;
    }
    if (i >= itens.length) {
      out.push(null);
      continue;
    }
    const feitas = (dadas.get(itens[i].id) ?? 0) + usadas;
    out.push({ item: itens[i], indice: i, aula: feitas + 1, de: Math.max(1, itens[i].aulas) });
    usadas++;
  }
  return out;
}

/** Progresso do plano: aulas dadas / aulas planejadas. */
export function progresso(itens: ItemPlano[], registros: RegistroAula[]): { dadas: number; total: number } {
  const dadas = aulasDadas(registros);
  let d = 0;
  let t = 0;
  for (const it of itens) {
    const a = Math.max(1, it.aulas);
    t += a;
    d += Math.min(a, dadas.get(it.id) ?? 0);
  }
  return { dadas: d, total: t };
}

/** Segunda-feira da semana de uma data (aaaa-mm-dd). O Geduc lança conteúdo por semana (seg → sáb). */
export function segundaDaSemana(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  const dia = dt.getUTCDay(); // 0 = domingo
  dt.setUTCDate(dt.getUTCDate() - (dia === 0 ? 6 : dia - 1));
  return dt.toISOString().slice(0, 10);
}

export function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Limites dos textos (o Geduc aceita textos longos, mas o professor lê no celular). */
export const MAX_TEXTO_PLANO = 600;

/** id curto e estável para um item novo */
export function novoIdItem(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
