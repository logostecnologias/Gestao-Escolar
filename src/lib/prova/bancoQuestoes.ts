/**
 * BANCO DE QUESTÕES — cálculo puro (sem banco, sem tela).
 *
 * Junta TODAS as provas do professor, de todas as turmas, e responde:
 *  - cada questão já aplicada: assunto, resposta certa e quanto a turma acertou;
 *  - cada assunto: quanto os alunos acertam, somando todas as questões dele;
 *  - cada prova reaproveitada (a "família": a original e as cópias): a média
 *    de cada turma, lado a lado.
 *
 * As questões não têm enunciado aqui (a prova é o PDF do professor): o que
 * identifica a questão é a prova, o número e o assunto que ele marcou.
 */
import { ANULADA, corrigir, type Prova, type RespostaAluno } from "./tipos";

export interface QuestaoBanco {
  provaId: string;
  titulo: string;
  idTurma: string;
  nomeTurma: string;
  nomeDisciplina: string;
  dataProva: string | null;
  /** índice (0 = questão 1) */
  q: number;
  assunto: string;
  gabarito: string;
  /** % de acerto (0–100); null se não tem gabarito ou ninguém fez */
  acertoPct: number | null;
  /** quantos cartões entraram na conta */
  respondidas: number;
}

export interface AssuntoBanco {
  assunto: string;
  /** chave para comparar (sem acento, minúsculo) */
  chave: string;
  questoes: number;
  provas: number;
  /** % de acerto somando todas as respostas de todas as questões do assunto */
  acertoPct: number | null;
  respondidas: number;
  disciplinas: string[];
}

export interface UsoProva {
  provaId: string;
  idTurma: string;
  nomeTurma: string;
  dataProva: string | null;
  corrigidas: number;
  /** média da turma em 10 (null se ninguém corrigido) */
  media: number | null;
}

export interface FamiliaProva {
  /** id da prova original */
  raiz: string;
  titulo: string;
  nomeDisciplina: string;
  numQuestoes: number;
  usos: UsoProva[];
}

export interface BancoQuestoes {
  questoes: QuestaoBanco[];
  assuntos: AssuntoBanco[];
  /** só as provas usadas em mais de uma turma (ou mais de uma vez) */
  familias: FamiliaProva[];
  totalProvas: number;
  /** questões com assunto marcado */
  comAssunto: number;
}

/** Assunto para comparar: sem acento, minúsculo, espaços simples. */
export function chaveAssunto(a: string): string {
  return String(a ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function pct(certos: number, total: number): number | null {
  return total > 0 ? Math.round((certos / total) * 100) : null;
}

function dataDe(p: Prova): string {
  return p.dataProva ?? p.criadoEm.slice(0, 10);
}

export function montarBancoQuestoes(provas: Prova[], respostas: Map<string, RespostaAluno[]>): BancoQuestoes {
  const questoes: QuestaoBanco[] = [];
  const assuntos = new Map<
    string,
    { nomes: Map<string, number>; questoes: number; provas: Set<string>; certos: number; total: number; disciplinas: Set<string> }
  >();

  // mais recentes primeiro
  const ordenadas = [...provas].sort((a, b) => dataDe(b).localeCompare(dataDe(a)) || b.criadoEm.localeCompare(a.criadoEm));

  for (const p of ordenadas) {
    const rs = respostas.get(p.id) ?? [];
    p.gabarito.forEach((g, q) => {
      const assunto = (p.assuntos?.[q] ?? "").trim();
      let certos = 0;
      // anulada: todo mundo ganha o ponto, mas isso não diz nada do assunto
      const conta = !!g && g !== ANULADA;
      if (conta) for (const r of rs) if (r.respostas?.[q] === g) certos++;
      const total = conta ? rs.length : 0;
      questoes.push({
        provaId: p.id,
        titulo: p.titulo,
        idTurma: p.idTurma,
        nomeTurma: p.nomeTurma,
        nomeDisciplina: p.nomeDisciplina,
        dataProva: p.dataProva,
        q,
        assunto,
        gabarito: g,
        acertoPct: g === ANULADA ? null : pct(certos, total),
        respondidas: total,
      });

      if (!assunto) return;
      const chave = chaveAssunto(assunto);
      let a = assuntos.get(chave);
      if (!a) {
        a = { nomes: new Map(), questoes: 0, provas: new Set(), certos: 0, total: 0, disciplinas: new Set() };
        assuntos.set(chave, a);
      }
      a.nomes.set(assunto, (a.nomes.get(assunto) ?? 0) + 1);
      a.questoes++;
      a.provas.add(p.id);
      a.certos += certos;
      a.total += total;
      if (p.nomeDisciplina) a.disciplinas.add(p.nomeDisciplina);
    });
  }

  const listaAssuntos: AssuntoBanco[] = [...assuntos].map(([chave, a]) => ({
    // o jeito de escrever mais usado
    assunto: [...a.nomes].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0][0],
    chave,
    questoes: a.questoes,
    provas: a.provas.size,
    acertoPct: pct(a.certos, a.total),
    respondidas: a.total,
    disciplinas: [...a.disciplinas].sort(),
  }));
  // menos acerto primeiro (o que mais precisa de revisão); sem dado vai para o fim
  listaAssuntos.sort(
    (a, b) => (a.acertoPct ?? 101) - (b.acertoPct ?? 101) || a.assunto.localeCompare(b.assunto, "pt-BR"),
  );

  return {
    questoes,
    assuntos: listaAssuntos,
    familias: montarFamilias(ordenadas, respostas),
    totalProvas: provas.length,
    comAssunto: questoes.filter((q) => q.assunto).length,
  };
}

function montarFamilias(provas: Prova[], respostas: Map<string, RespostaAluno[]>): FamiliaProva[] {
  const ids = new Set(provas.map((p) => p.id));
  const grupos = new Map<string, Prova[]>();
  for (const p of provas) {
    // cópia cuja original foi apagada: vira a raiz da própria família
    const raiz = p.origemId && ids.has(p.origemId) ? p.origemId : p.id;
    const g = grupos.get(raiz) ?? [];
    g.push(p);
    grupos.set(raiz, g);
  }
  const familias: FamiliaProva[] = [];
  for (const [raiz, g] of grupos) {
    if (g.length < 2) continue;
    const original = g.find((p) => p.id === raiz) ?? g[0];
    const usos = g
      .map((p): UsoProva => {
        const rs = respostas.get(p.id) ?? [];
        // em 10; sem a discursiva lançada, conta só a parte das objetivas (na escala delas)
        const notas =
          p.valor > 0
            ? rs.map((r) => {
                const c = corrigir(p.gabarito, r.respostas ?? [], p.valor, p.valorDiscursiva ?? 0, r.discursiva ?? null);
                const base = c.discursivaPendente ? p.valor - (p.valorDiscursiva ?? 0) : p.valor;
                return base > 0 ? ((c.discursivaPendente ? c.notaObjetiva : c.nota) / base) * 10 : 0;
              })
            : [];
        return {
          provaId: p.id,
          idTurma: p.idTurma,
          nomeTurma: p.nomeTurma,
          dataProva: p.dataProva,
          corrigidas: rs.length,
          media: notas.length ? Math.round((notas.reduce((s, x) => s + x, 0) / notas.length) * 10) / 10 : null,
        };
      })
      .sort((a, b) => (a.dataProva ?? "").localeCompare(b.dataProva ?? "") || a.nomeTurma.localeCompare(b.nomeTurma, "pt-BR"));
    familias.push({
      raiz,
      titulo: original.titulo,
      nomeDisciplina: original.nomeDisciplina,
      numQuestoes: original.numQuestoes,
      usos,
    });
  }
  return familias;
}
