/**
 * RELATÓRIOS DAS PROVAS — cálculos puros (sem tela, sem banco), usados no
 * navegador e no servidor e testados à parte:
 *  - análise por questão (o que cada aluno marcou, a alternativa que mais
 *    confundiu, se a questão separa quem foi bem de quem foi mal);
 *  - distribuição e resumo das notas;
 *  - boletim da turma (todas as provas lado a lado, por aluno);
 *  - planilha CSV que abre direto no Excel.
 */
import { LETRAS } from "./layout";
import { ANULADA, MULTIPLA, corrigir, formatarNota, type AlunoProva, type RespostaAluno } from "./tipos";

// ------------------------------------------------------------------
// Média da escola
// ------------------------------------------------------------------

/** Média para aprovação da escola, numa escala de 0 a 10 (confirmada pelo Markus em 30/11/2026). */
export const MEDIA_ESCOLA = 7;

/** A média convertida para o valor da prova (prova de 5 pontos → 3). */
export function mediaDaProva(valor: number): number {
  return (valor * MEDIA_ESCOLA) / 10;
}

/** Nota abaixo da média? (com folga de arredondamento) */
export function abaixoDaMedia(nota: number, valor: number): boolean {
  return nota < mediaDaProva(valor) - 1e-9;
}

// ------------------------------------------------------------------
// Bimestre
// ------------------------------------------------------------------

/**
 * Bimestre provável pela data (fev–abr 1º, mai–jul 2º, ago–set 3º, out–dez 4º;
 * janeiro conta como 1º). Devolve 1..4, ou null se a data não serve.
 */
export function bimestreDaData(iso: string | null | undefined): 1 | 2 | 3 | 4 | null {
  const m = /^\d{4}-(\d{2})/.exec(iso ?? "");
  if (!m) return null;
  const mes = Number(m[1]);
  if (!(mes >= 1 && mes <= 12)) return null;
  return mes <= 4 ? 1 : mes <= 7 ? 2 : mes <= 9 ? 3 : 4;
}

// ------------------------------------------------------------------
// Análise por questão
// ------------------------------------------------------------------

/** Opções que aparecem na contagem de cada questão. */
export type Opcao = string; // "A".."E", "" (em branco) ou "#" (2+ marcas)

export interface AnaliseQuestao {
  /** índice (0 = questão 1) */
  q: number;
  /** "A".."E", "*" (anulada) ou "" (sem gabarito) */
  gabarito: string;
  /** quantos cartões entraram na conta */
  total: number;
  /** quantos marcaram cada opção, na ordem: letras da prova, "" e "#" */
  contagem: { opcao: Opcao; n: number }[];
  /** nº dos alunos (numero do cartão) que marcaram cada opção */
  quem: Map<Opcao, number[]>;
  /** % que acertou (0–100), null se a questão não tem gabarito ou ninguém fez */
  acertoPct: number | null;
  /** alternativa ERRADA mais marcada (null se ninguém errou com letra) */
  distrator: { letra: string; n: number } | null;
  /**
   * Discriminação (−1 a 1): acerto do grupo de cima menos o de baixo
   * (27% melhores × 27% piores na prova). null se a turma é pequena demais
   * ou a questão não tem resposta certa definida.
   */
  discriminacao: number | null;
  /** avisos para o professor, já em português */
  alertas: Alerta[];
}

export type Alerta =
  | { tipo: "gabarito"; letra: string; n: number } // mais gente marcou outra letra do que a certa
  | { tipo: "inverte" } // quem foi melhor na prova errou mais esta
  | { tipo: "dificil" }; // menos da metade acertou

/** Turma mínima para calcular a discriminação (abaixo disso é ruído). */
export const MIN_DISCRIMINACAO = 6;

function letrasDa(numAlternativas: number): string[] {
  const n = Math.max(2, Math.min(LETRAS.length, Math.trunc(numAlternativas) || 0));
  return LETRAS.slice(0, n) as unknown as string[];
}

/** Normaliza uma resposta lida: letra válida, "" ou "#". Qualquer outra coisa vira "". */
function opcaoDe(r: string | undefined, letras: string[]): Opcao {
  const v = String(r ?? "").toUpperCase();
  if (v === MULTIPLA) return MULTIPLA;
  return letras.includes(v) ? v : "";
}

export function analisarQuestoes(
  gabarito: string[],
  numAlternativas: number,
  valor: number,
  respostas: RespostaAluno[],
): AnaliseQuestao[] {
  const letras = letrasDa(numAlternativas);
  const opcoes: Opcao[] = [...letras, "", MULTIPLA];
  const n = respostas.length;

  // grupos de cima e de baixo pela nota da prova (mesma régua da nota)
  let cima = new Set<number>();
  let baixo = new Set<number>();
  if (n >= MIN_DISCRIMINACAO) {
    const ordem = respostas
      .map((r, i) => ({ i, nota: corrigir(gabarito, r.respostas ?? [], valor).nota, numero: r.numero }))
      // empate: decide pelo nº do aluno, para o resultado não depender da ordem de chegada
      .sort((a, b) => b.nota - a.nota || a.numero - b.numero);
    const k = Math.max(2, Math.round(n * 0.27));
    cima = new Set(ordem.slice(0, k).map((o) => o.i));
    baixo = new Set(ordem.slice(n - k).map((o) => o.i));
  }

  return gabarito.map((g, q) => {
    const quem = new Map<Opcao, number[]>(opcoes.map((o) => [o, []]));
    respostas.forEach((r) => {
      quem.get(opcaoDe(r.respostas?.[q], letras))!.push(r.numero);
    });
    const contagem = opcoes.map((o) => ({ opcao: o, n: quem.get(o)!.length }));
    const temCerta = letras.includes(g);
    const anulada = g === ANULADA;

    let acertoPct: number | null = null;
    if (n > 0 && (temCerta || anulada)) {
      const certos = anulada ? n : quem.get(g)!.length;
      acertoPct = Math.round((certos / n) * 100);
    }

    let distrator: AnaliseQuestao["distrator"] = null;
    if (temCerta) {
      for (const l of letras) {
        if (l === g) continue;
        const c = quem.get(l)!.length;
        if (c > 0 && (!distrator || c > distrator.n)) distrator = { letra: l, n: c };
      }
    }

    let discriminacao: number | null = null;
    if (temCerta && cima.size > 0) {
      const acertou = (i: number) => opcaoDe(respostas[i].respostas?.[q], letras) === g;
      let a = 0;
      let b = 0;
      cima.forEach((i) => acertou(i) && a++);
      baixo.forEach((i) => acertou(i) && b++);
      discriminacao = Math.round(((a - b) / cima.size) * 100) / 100;
    }

    const alertas: Alerta[] = [];
    if (temCerta && n > 0) {
      const certos = quem.get(g)!.length;
      if (distrator && distrator.n > certos) alertas.push({ tipo: "gabarito", letra: distrator.letra, n: distrator.n });
      if (discriminacao !== null && discriminacao < 0) alertas.push({ tipo: "inverte" });
      if (acertoPct !== null && acertoPct < 50 && alertas.length === 0) alertas.push({ tipo: "dificil" });
    }

    return { q, gabarito: g, total: n, contagem, quem, acertoPct, distrator, discriminacao, alertas };
  });
}

// ------------------------------------------------------------------
// Notas: resumo e distribuição
// ------------------------------------------------------------------

export interface ResumoNotas {
  n: number;
  media: number;
  mediana: number;
  maior: number;
  menor: number;
  /** quantos ficaram abaixo da média da escola */
  abaixo: number;
}

export function resumirNotas(notas: number[], valor: number): ResumoNotas | null {
  const v = notas.filter((x) => Number.isFinite(x));
  if (v.length === 0) return null;
  const ord = [...v].sort((a, b) => a - b);
  const meio = ord.length >> 1;
  const mediana = ord.length % 2 ? ord[meio] : (ord[meio - 1] + ord[meio]) / 2;
  return {
    n: v.length,
    media: v.reduce((s, x) => s + x, 0) / v.length,
    mediana,
    maior: ord[ord.length - 1],
    menor: ord[0],
    abaixo: v.filter((x) => abaixoDaMedia(x, valor)).length,
  };
}

export interface Faixa {
  de: number;
  ate: number;
  /** rótulo pronto: "0 a 2", "8 a 10" */
  rotulo: string;
  n: number;
  /** a faixa fica (inteira ou em parte) abaixo da média */
  abaixo: boolean;
}

/**
 * Notas em 5 faixas iguais do valor da prova ([0,2) [2,4) [4,6) [6,8) [8,10]
 * numa prova de 10). A última faixa inclui a nota máxima.
 */
export function distribuirNotas(notas: number[], valor: number, faixas = 5): Faixa[] {
  const passo = valor / faixas;
  const out: Faixa[] = Array.from({ length: faixas }, (_, i) => {
    const de = Math.round(passo * i * 100) / 100;
    const ate = Math.round(passo * (i + 1) * 100) / 100;
    return { de, ate, rotulo: `${formatarNota(de)} a ${formatarNota(ate)}`, n: 0, abaixo: de < mediaDaProva(valor) - 1e-9 };
  });
  if (!(passo > 0)) return out;
  for (const x of notas) {
    if (!Number.isFinite(x)) continue;
    // folga para 2 virar faixa "2 a 4" mesmo com 1.9999999 de ponto flutuante
    const i = Math.floor(x / passo + 1e-9);
    out[Math.max(0, Math.min(faixas - 1, i))].n++;
  }
  return out;
}

// ------------------------------------------------------------------
// Boletim da turma
// ------------------------------------------------------------------

/** O mínimo de uma prova que o boletim precisa. */
export interface ProvaBoletim {
  id: string;
  /** "trabalho": a nota é a digitada (notasAjustadas), sem cartão */
  tipo?: "prova" | "trabalho";
  titulo: string;
  dataProva: string | null;
  criadoEm: string;
  idDisciplina: string;
  nomeDisciplina: string;
  valor: number;
  /** valor das discursivas (0/ausente = só objetivas) */
  valorDiscursiva?: number;
  gabarito: string[];
  alunos: AlunoProva[];
  /** nº do aluno → nota final ajustada pelo professor (vale no lugar da do cartão) */
  notasAjustadas?: Record<string, number>;
}

export interface ColunaBoletim {
  id: string;
  tipo: "prova" | "trabalho";
  titulo: string;
  dataProva: string | null;
  idDisciplina: string;
  nomeDisciplina: string;
  valor: number;
  bimestre: 1 | 2 | 3 | 4 | null;
  gabaritoCompleto: boolean;
}

/**
 * Situação do aluno numa prova:
 *  - número: a nota;
 *  - "falta": estava na lista da prova, mas não tem cartão corrigido;
 *  - "fora": não estava na lista daquela prova (entrou depois, mudou de turma…).
 */
export type Celula = number | "falta" | "fora";

export interface LinhaBoletim {
  chave: string;
  nome: string;
  idAluno: string;
  /** provaId → situação */
  celulas: Record<string, Celula>;
  /**
   * provaId → true quando a nota daquela prova ainda está sem a das
   * discursivas (a célula mostra só as objetivas). Ausente = completa.
   */
  parciais?: Record<string, true>;
  /** provaId → true quando a nota foi ajustada pelo professor (ponto extra…) */
  ajustadas?: Record<string, true>;
}

export interface Boletim {
  colunas: ColunaBoletim[];
  linhas: LinhaBoletim[];
}

/** Nome para comparar: sem acento, maiúsculo, espaços simples. */
export function normalizarNome(nome: string): string {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Junta as provas da turma numa tabela aluno × prova. O aluno é o mesmo
 * entre provas pelo id do Geduc; quem não tem id (prova sem lista) é
 * casado pelo nome. Colunas em ordem de data (a mais antiga primeiro).
 */
export function montarBoletim(provas: ProvaBoletim[], respostas: Map<string, RespostaAluno[]>): Boletim {
  const ordenadas = [...provas].sort(
    (a, b) =>
      (a.dataProva ?? a.criadoEm.slice(0, 10)).localeCompare(b.dataProva ?? b.criadoEm.slice(0, 10)) ||
      a.criadoEm.localeCompare(b.criadoEm) ||
      a.id.localeCompare(b.id),
  );

  const linhas = new Map<string, LinhaBoletim>();
  const porNome = new Map<string, string>(); // nome normalizado → chave (dos que têm id)

  function linha(idAluno: string, nome: string): LinhaBoletim {
    const nomeN = normalizarNome(nome);
    let chave = idAluno ? `id:${idAluno}` : porNome.get(nomeN) ?? `nome:${nomeN}`;
    let l = linhas.get(chave);
    if (!l && idAluno && linhas.has(`nome:${nomeN}`)) {
      // já tinha aparecido só pelo nome (prova sem lista): promove para o id
      l = linhas.get(`nome:${nomeN}`)!;
      linhas.delete(`nome:${nomeN}`);
      l.chave = chave;
      l.idAluno = idAluno;
      linhas.set(chave, l);
    }
    if (!l) {
      l = { chave, nome: nome.trim(), idAluno, celulas: {} };
      linhas.set(chave, l);
    }
    if (idAluno && nomeN && !porNome.has(nomeN)) porNome.set(nomeN, chave);
    chave = l.chave;
    return l;
  }

  // 1º passo: todos os alunos com id, para os sem id casarem com eles depois
  for (const p of ordenadas) for (const a of p.alunos ?? []) if (a.idAluno) linha(a.idAluno, a.nome);

  for (const p of ordenadas) {
    const rs = respostas.get(p.id) ?? [];
    const porNumero = new Map(rs.map((r) => [r.numero, r]));
    const daLista = new Set<number>();
    for (const a of p.alunos ?? []) {
      daLista.add(a.numero);
      const l = linha(a.idAluno, a.nome);
      const r = porNumero.get(a.numero);
      // nota ajustada pelo professor: é a nota final, com ou sem cartão
      const ajuste = p.notasAjustadas?.[String(a.numero)];
      if (p.tipo === "trabalho") {
        l.celulas[p.id] = ajuste !== undefined ? ajuste : melhor(l.celulas[p.id], "falta");
        continue;
      }
      if (ajuste !== undefined) {
        l.celulas[p.id] = ajuste;
        (l.ajustadas ??= {})[p.id] = true;
        if (l.parciais) delete l.parciais[p.id];
        continue;
      }
      if (l.ajustadas?.[p.id]) continue; // o mesmo aluno duas vezes: o ajuste manda
      if (!r) {
        l.celulas[p.id] = melhor(l.celulas[p.id], "falta");
        continue;
      }
      anotar(l, p, r);
    }
    // cartões avulsos (prova sem lista): pelo nome digitado
    for (const r of rs) {
      if (daLista.has(r.numero) || !normalizarNome(r.nome)) continue;
      anotar(linha("", r.nome), p, r);
    }
  }

  const colunas: ColunaBoletim[] = ordenadas.map((p) => ({
    id: p.id,
    tipo: p.tipo === "trabalho" ? "trabalho" : "prova",
    titulo: p.titulo,
    dataProva: p.dataProva,
    idDisciplina: p.idDisciplina,
    nomeDisciplina: p.nomeDisciplina,
    valor: p.valor,
    bimestre: bimestreDaData(p.dataProva ?? p.criadoEm),
    gabaritoCompleto: p.gabarito.length > 0 && p.gabarito.every((g) => g !== ""),
  }));
  for (const l of linhas.values()) for (const c of colunas) if (!(c.id in l.celulas)) l.celulas[c.id] = "fora";

  const lista = [...linhas.values()].sort(
    (a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }) || a.chave.localeCompare(b.chave),
  );
  return { colunas, linhas: lista };
}

/** Põe a nota de um cartão na linha (marcando se falta a discursiva). */
function anotar(l: LinhaBoletim, p: ProvaBoletim, r: RespostaAluno) {
  const c = corrigir(p.gabarito, r.respostas ?? [], p.valor, p.valorDiscursiva ?? 0, r.discursiva ?? null);
  const antes = l.celulas[p.id];
  const fica = melhor(antes, c.nota);
  l.celulas[p.id] = fica;
  // a marca acompanha a nota que ficou na célula
  if (fica === c.nota && (typeof antes !== "number" || c.nota >= antes)) {
    if (c.discursivaPendente) (l.parciais ??= {})[p.id] = true;
    else if (l.parciais) delete l.parciais[p.id];
  }
}

/** Se o mesmo aluno aparecer duas vezes na mesma prova, vale o que tem nota (a maior). */
function melhor(a: Celula | undefined, b: Celula): Celula {
  if (a === undefined) return b;
  if (typeof a === "number" && typeof b === "number") return Math.max(a, b);
  if (typeof a === "number") return a;
  if (typeof b === "number") return b;
  return a === "falta" || b === "falta" ? "falta" : "fora";
}

export interface MediaAluno {
  /** média das provas feitas, em 10 (null se não fez nenhuma) */
  media: number | null;
  feitas: number;
  /** provas em que estava na lista e não tem cartão */
  faltas: number;
}

/**
 * Média do aluno nas colunas dadas, cada prova convertida para 0–10.
 *
 * Mesma regra do Geduc: divide só pelas provas que o aluno FEZ — prova sem
 * cartão não entra como zero (no Geduc, a média do bimestre divide só pelas
 * notas lançadas). Diferença conhecida: aqui uma prova que vale 5 entra
 * convertida para 10 (4 de 5 → 8); no Geduc entra o número que o professor
 * lançou. Com provas valendo 10, as duas médias batem.
 */
export function mediaDoAluno(l: LinhaBoletim, colunas: ColunaBoletim[]): MediaAluno {
  let soma = 0;
  let feitas = 0;
  let faltas = 0;
  for (const c of colunas) {
    const v = l.celulas[c.id];
    if (typeof v === "number" && c.valor > 0) {
      // nota ajustada pode passar do valor da prova (ponto extra): no máximo 10
      soma += Math.min(10, (v / c.valor) * 10);
      feitas++;
    } else if (v === "falta") faltas++;
  }
  return { media: feitas ? Math.round((soma / feitas) * 10) / 10 : null, feitas, faltas };
}

/** Média da turma numa prova (só quem fez). */
export function mediaDaColuna(linhas: LinhaBoletim[], c: ColunaBoletim): number | null {
  const v = linhas.map((l) => l.celulas[c.id]).filter((x): x is number => typeof x === "number");
  return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
}

// ------------------------------------------------------------------
// Planilha (CSV para Excel em português)
// ------------------------------------------------------------------

/**
 * CSV com ";" e vírgula decimal (o Excel em português abre direto, com
 * acentos certos por causa do BOM). Célula que começa com = + - @ ganha um
 * apóstrofo para o Excel não executar como fórmula.
 */
export function gerarCsv(linhas: (string | number | null | undefined)[][]): string {
  const cel = (v: string | number | null | undefined): string => {
    let s = v === null || v === undefined ? "" : typeof v === "number" ? formatarNumeroCsv(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + linhas.map((l) => l.map(cel).join(";")).join("\r\n") + "\r\n";
}

function formatarNumeroCsv(n: number): string {
  if (!Number.isFinite(n)) return "";
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

/** Nome de arquivo seguro: "Prova 1 — Frações" → "Prova 1 - Fracoes". */
export function nomeArquivo(base: string): string {
  const s = String(base ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[—–]/g, "-")
    .replace(/[^\w .()-]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return s || "planilha";
}

/** Linhas da planilha de uma prova: aluno, acertos, nota e a resposta de cada questão. */
export function planilhaDaProva(
  prova: { alunos: AlunoProva[]; numQuestoes: number; valorDiscursiva?: number; notasAjustadas?: Record<string, number> },
  gabarito: string[],
  valor: number,
  respostas: RespostaAluno[],
): (string | number | null)[][] {
  const porNumero = new Map(respostas.map((r) => [r.numero, r]));
  const lista = [
    ...prova.alunos.map((a) => ({ numero: a.numero, nome: a.nome })),
    ...respostas.filter((r) => !prova.alunos.some((a) => a.numero === r.numero)).map((r) => ({ numero: r.numero, nome: r.nome })),
  ];
  const qs = Array.from({ length: prova.numQuestoes }, (_, i) => `Q${i + 1}`);
  const vd = prova.valorDiscursiva ?? 0;
  // com discursivas: colunas Objetivas e Discursivas antes da nota final
  const extraCab = vd > 0 ? ["Objetivas", "Discursivas"] : [];
  // nota ajustada pelo professor (ao enviar ao Geduc): coluna só se houver alguma
  const ajustes = prova.notasAjustadas ?? {};
  const ajCab = Object.keys(ajustes).length > 0 ? ["Nota ajustada"] : [];
  const aj = (n: number) => (ajCab.length ? [ajustes[String(n)] ?? ""] : []);
  const cab = ["Nº", "Aluno", "Acertos", ...extraCab, "Nota", ...ajCab, ...qs];
  const extraGab = vd > 0 ? [formatarNota(valor - vd), formatarNota(vd)] : [];
  const gab = [
    "",
    "GABARITO",
    "",
    ...extraGab,
    formatarNota(valor),
    ...ajCab.map(() => ""),
    ...qs.map((_, i) => rotuloResposta(gabarito[i], true)),
  ];
  const linhas = lista.map((a) => {
    const r = porNumero.get(a.numero);
    if (!r) {
      return [a.numero < 1000 ? a.numero : "", a.nome, "", ...extraCab.map(() => ""), "sem cartão", ...aj(a.numero), ...qs.map(() => "")];
    }
    const c = corrigir(gabarito, r.respostas ?? [], valor, vd, r.discursiva ?? null);
    const extra = vd > 0 ? [c.notaObjetiva, c.discursiva ?? "pendente"] : [];
    return [
      a.numero < 1000 ? a.numero : "",
      a.nome,
      c.acertos,
      ...extra,
      c.nota,
      ...aj(a.numero),
      ...qs.map((_, i) => rotuloResposta(r.respostas?.[i], false)),
    ];
  });
  return [cab, gab, ...linhas];
}

function rotuloResposta(v: string | undefined, ehGabarito: boolean): string {
  if (v === ANULADA) return "anulada";
  if (v === MULTIPLA) return "2+";
  if (!v) return ehGabarito ? "?" : "branco";
  return v;
}
