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
  /** dias de aula lidos do Geduc (pode estar vazio até a 1ª leitura) */
  calendario: Calendario;
  /** dados dos documentos da SEMED (cabeçalho e textos) */
  documento: DocumentoPlano;
}

/**
 * Documentos mensal/anual (vão para a SEMED, não para o Geduc). Modelo: o
 * "Plano de Aula Anual" da UEB Galileu Clementino (SEMED São Luís). Tudo texto
 * livre; o que é comum a todo plano vem preenchido e o professor ajusta.
 */
export interface DocumentoPlano {
  secretaria?: string;
  escola?: string;
  endereco?: string;
  contato?: string;
  professor?: string;
  cpf?: string;
  turno?: string;
  titulo?: string;
  inicio?: string;
  fim?: string;
  unidadesTematicas?: string;
  objetivos?: string;
  metodos?: string;
  avaliacao?: string;
  referencias?: string;
  atividades?: string;
  recursos?: string;
  observacao?: string;
}

/** Campos do cabeçalho que são do professor/escola (reaproveitados entre planos). */
export const CAMPOS_ESCOLA = ["secretaria", "escola", "endereco", "contato", "professor", "cpf", "turno"] as const;
export const MAX_TEXTO_DOC = 6000;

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

// ----------------------------------------------------------------------
// Disciplina × componentes do Geduc
// ----------------------------------------------------------------------

/**
 * O plano é por DISCIPLINA (decisão do Markus, 15/12/2026). No 9º ano o Geduc
 * divide Língua Portuguesa em dois componentes ("Leit. e Análise Linguística"
 * e "Leitura e Produção Textual"), mas o plano é um só: cada aula, de qualquer
 * um dos horários, pega o próximo item, e o conteúdo vai para o(s)
 * componente(s) que têm horário naquele dia. `idDisciplina` do plano guarda os
 * ids dos componentes separados por vírgula.
 */
export function componentesDoPlano(p: Pick<Plano, "idDisciplina">): string[] {
  return p.idDisciplina.split(",").filter(Boolean);
}

// ----------------------------------------------------------------------
// Calendário (lido do Geduc e guardado no plano)
// ----------------------------------------------------------------------

export interface IntervaloBim {
  id: string;
  /** aaaa-mm-dd */
  inicio: string;
  fim: string;
}

export interface AulaCalendario {
  /** aaaa-mm-dd */
  data: string;
  /** horários no dia, somando os componentes (2 = aula dupla) */
  horarios: number;
  /** componentes com horário nesse dia */
  componentes: string[];
}

/**
 * Os dias de aula do professor, como o Geduc mostra (feriados e folgas da
 * SEMED já vêm de fora). `semanas` é por segunda-feira; semana lida e sem aula
 * = lista vazia; semana nunca lida = ausente.
 */
export interface Calendario {
  bimestres?: IntervaloBim[];
  semanas?: Record<string, AulaCalendario[]>;
  atualizadoEm?: string;
}

/** Bimestre (1–4) de uma data pelos intervalos do Geduc (null = fora / desconhecido). */
export function bimestreDe(data: string, bims: IntervaloBim[] | undefined): number | null {
  const i = (bims ?? []).findIndex((b) => b.inicio <= data && data <= b.fim);
  return i < 0 ? null : i + 1;
}

/** Todas as aulas do calendário, em ordem. */
export function aulasDoCalendario(c: Calendario | null | undefined): AulaCalendario[] {
  return Object.values(c?.semanas ?? {})
    .flat()
    .sort((a, b) => a.data.localeCompare(b.data));
}

/**
 * A AGENDA: para cada dia de aula (a partir do início do plano), o registro ou
 * o item previsto. As aulas sem registro, em ordem de data, pegam a fila a
 * partir do que já foi dado — inclusive as que ficaram para trás sem
 * confirmar (aparecem como "falta confirmar").
 */
export function agenda(
  itens: ItemPlano[],
  registros: RegistroAula[],
  datas: string[],
  inicio: string,
): Map<string, { registro: RegistroAula | null; sugestao: Sugestao | null }> {
  const reg = new Map(registros.map((r) => [r.data, r]));
  const todas = [...new Set([...datas, ...registros.map((r) => r.data)])].sort();
  const livres = todas.filter((d) => !reg.has(d) && d >= inicio);
  const sugs = proximas(itens, registros, livres.length);
  const sugDe = new Map(livres.map((d, i) => [d, sugs[i]]));
  const out = new Map<string, { registro: RegistroAula | null; sugestao: Sugestao | null }>();
  for (const d of todas) out.set(d, { registro: reg.get(d) ?? null, sugestao: sugDe.get(d) ?? null });
  return out;
}

/** Datas (registradas ou previstas) de cada item. */
export function datasDosItens(ag: ReturnType<typeof agenda>): Map<string, { data: string; previsto: boolean }[]> {
  const m = new Map<string, { data: string; previsto: boolean }[]>();
  for (const [data, a] of ag) {
    const id = a.registro?.situacao === "dada" ? a.registro.itemId : a.registro ? null : a.sugestao?.item.id;
    if (!id) continue;
    m.set(id, [...(m.get(id) ?? []), { data, previsto: !a.registro }]);
  }
  return m;
}

/**
 * Horário semanal (dias da semana com aula, 1 = seg … 6 = sáb), aprendido das
 * últimas semanas com aula antes de `ate`.
 */
export function horarioSemanal(c: Calendario | null | undefined, ate: string): number[] {
  const semanas = Object.entries(c?.semanas ?? {})
    .filter(([seg, aulas]) => seg < ate && aulas.length > 0)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 4);
  const conta = new Map<number, number>();
  for (const [, aulas] of semanas) {
    for (const a of aulas) {
      const [y, m, d] = a.data.split("-").map(Number);
      const dia = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      conta.set(dia, (conta.get(dia) ?? 0) + 1);
    }
  }
  // dia que aparece em pelo menos metade das semanas olhadas
  return [...conta.entries()].filter(([, n]) => n * 2 >= semanas.length).map(([d]) => d).sort();
}

/**
 * Os dias de aula do ano para a agenda. Até a semana de hoje vale o que o
 * Geduc mostra. Daqui para a frente, semana que o Geduc ainda não mostra
 * (vazia ou não lida) recebe o horário semanal do professor como PREVISÃO,
 * dentro dos bimestres e a partir de hoje.
 */
export function diasDoAno(c: Calendario | null | undefined, hoje: string): { datas: string[]; previstasPorHorario: Set<string> } {
  const reais = aulasDoCalendario(c).map((a) => a.data);
  const bims = c?.bimestres ?? [];
  const previstas = new Set<string>();
  if (bims.length) {
    const horario = horarioSemanal(c, segundaDaSemana(hoje));
    if (horario.length) {
      for (let seg = segundaDaSemana(hoje); seg <= bims[bims.length - 1].fim; seg = somarDias(seg, 7)) {
        if ((c?.semanas?.[seg]?.length ?? 0) > 0) continue;
        for (const dia of horario) {
          const d = somarDias(seg, dia - 1);
          if (d >= hoje && bims.some((b) => b.inicio <= d && d <= b.fim)) previstas.add(d);
        }
      }
    }
  }
  return { datas: [...reais, ...previstas].sort(), previstasPorHorario: previstas };
}

/**
 * Encaixa o plano no calendário: em cada bimestre, reparte as aulas dos itens
 * proporcionalmente aos dias de aula que o bimestre tem (cada item ≥ 1 aula;
 * itens já dados mantêm as aulas dadas).
 */
export function ajustarAoCalendario(itens: ItemPlano[], diasPorBimestre: Record<number, number>, dadas: Map<string, number>): ItemPlano[] {
  const out = itens.map((i) => ({ ...i }));
  for (const b of [1, 2, 3, 4]) {
    const doBim = out.filter((i) => i.bimestre === b);
    const dias = diasPorBimestre[b] ?? 0;
    const total = doBim.reduce((s, i) => s + i.aulas, 0);
    if (!doBim.length || !dias || total <= dias) continue;
    // mínimo: 1 por item ou o que já foi dado
    const min = doBim.map((i) => Math.max(1, Math.min(i.aulas, dadas.get(i.id) ?? 0)));
    const sobra = Math.max(0, dias - min.reduce((s, x) => s + x, 0));
    const extra = doBim.map((i, k) => i.aulas - min[k]);
    const somaExtra = extra.reduce((s, x) => s + x, 0) || 1;
    // maiores restos (Hamilton) para fechar a conta exata
    const bruto = extra.map((e) => (e / somaExtra) * sobra);
    const base = bruto.map(Math.floor);
    let falta = sobra - base.reduce((s, x) => s + x, 0);
    const ordem = bruto.map((x, k) => [x - Math.floor(x), k] as const).sort((a, z) => z[0] - a[0]);
    for (const [, k] of ordem) {
      if (falta <= 0) break;
      base[k]++;
      falta--;
    }
    doBim.forEach((i, k) => (i.aulas = min[k] + base[k]));
  }
  return out;
}
