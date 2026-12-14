/**
 * LIVROS DIDÁTICOS que geram plano de aula.
 *
 * Cada livro vira um ROTEIRO (JSON em ./livros): unidades → etapas (seções dos
 * capítulos) com a prática de linguagem, as habilidades BNCC da margem do
 * Manual do Professor e quantas aulas o livro sugere. O roteiro do
 * "Português Linguagens 9º ano" (Saraiva) foi extraído do PDF do Manual:
 * sumário do Livro do Estudante + blocos "Habilidades:" da margem; 11 aulas por
 * capítulo, 1 na abertura e 3 no Intervalo (cronograma do próprio Manual),
 * repartidas entre as seções pelo nº de páginas.
 *
 * No 9º ano o Geduc divide Português em dois componentes: "Leit. e Análise
 * Linguística" (eixo AL: leitura, estudo do texto, língua em foco, escrita) e
 * "Leitura e Produção Textual" (eixo PT: oralidade, cruzando linguagens,
 * produção de texto, Intervalo). Cada componente recebe só as etapas do seu
 * eixo; componente único de Português recebe todas.
 */
import linguagens9 from "./livros/linguagens-9.json";
import type { ItemPlano } from "./tipos";

export type EixoLivro = "AL" | "PT";

export interface EtapaLivro {
  capitulo: number | null;
  tituloCapitulo?: string;
  secao: string;
  titulo: string;
  topicos: string[];
  pratica: string;
  eixo: EixoLivro;
  habilidades: string[];
  habilidade: string;
  aulas: number;
  paginas: number[];
}

export interface Livro {
  id: string;
  titulo: string;
  editora: string;
  anoEscolar: number;
  componente: string;
  aulasPorSemana: number;
  unidades: {
    numero: number;
    titulo: string;
    etapas: EtapaLivro[];
    capitulos: { numero: number; titulo: string; objetivos: string[] }[];
  }[];
}

export const LIVROS: Livro[] = [linguagens9 as Livro];

export function livroPorId(id: string | null | undefined): Livro | null {
  return LIVROS.find((l) => l.id === id) ?? null;
}

/** Componente do Geduc que é de Português (os nomes variam: "LEIT. E ANALIS. LINGUISTICA" etc.). */
export function ehPortugues(nomeComponente: string): boolean {
  return /PORTUG|L[ÍI]NGUA PORT|LEIT|AN[ÁA]LIS|PRODU|TEXTUAL|REDA/i.test(nomeComponente) && !/ESTRANG|INGL|ESPANH/i.test(nomeComponente);
}

/** Que parte do livro vai para este componente: AL, PT ou tudo (null). */
export function eixoDoComponente(nomeComponente: string): EixoLivro | null {
  if (/AN[ÁA]LIS/i.test(nomeComponente)) return "AL";
  if (/PRODU/i.test(nomeComponente)) return "PT";
  return null;
}

/** Livros que servem para esta turma + componente. */
export function livrosPara(anoEscolar: number | null, nomeComponente: string): Livro[] {
  return LIVROS.filter((l) => l.anoEscolar === anoEscolar && l.componente === "Língua Portuguesa" && ehPortugues(nomeComponente));
}

function minusculaInicial(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

/** Texto da etapa para o Geduc, no jeito que os professores preenchem ("• Prática (…)" / "• Assunto: …"). */
export function textosDaEtapa(e: EtapaLivro, leituraDoCapitulo: string): { utematica: string; objcon: string } {
  const topicos = e.topicos.filter((t) => !/^(Compreensão e interpretação|A linguagem do texto)$/i.test(t));
  const sec = e.titulo.replace(/^Leitura: /, "");
  let objcon: string;
  switch (e.secao) {
    case "Leitura":
      objcon = `• Leitura e compreensão de texto: ${sec}`;
      break;
    case "Estudo do texto":
      objcon = `• Estudo do texto${leituraDoCapitulo ? ` (${leituraDoCapitulo})` : ""}: compreensão e interpretação; a linguagem do texto`;
      break;
    case "A língua em foco":
      objcon = topicos.length ? `• ${topicos[0]}${topicos.length > 1 ? `: ${topicos.slice(1).map(minusculaInicial).join("; ")}` : ""}` : "• Análise linguística";
      break;
    case "Produção de texto":
      objcon = topicos.length ? `• ${topicos.join("; ")}` : "• Produção de texto";
      break;
    default:
      objcon = `• ${sec}${topicos.length ? `: ${topicos.map(minusculaInicial).join("; ")}` : ""}`;
  }
  const assunto =
    e.secao === "Leitura" || e.secao === "Estudo do texto"
      ? leituraDoCapitulo || sec
      : e.secao === "A língua em foco" && topicos[0]
        ? topicos[0]
        : sec;
  return { utematica: `• ${e.pratica} (${minusculaInicial(assunto)})`, objcon };
}

/** Itens do plano a partir do livro (só as etapas do eixo do componente). Unidade n → bimestre n. */
export function itensDoLivro(livro: Livro, nomeComponente: string, novoId: () => string): ItemPlano[] {
  const eixo = eixoDoComponente(nomeComponente);
  const itens: ItemPlano[] = [];
  for (const u of livro.unidades) {
    const leituraDe = new Map<number, string>();
    for (const e of u.etapas) {
      if (e.secao === "Leitura" && e.capitulo !== null) leituraDe.set(e.capitulo, e.titulo.replace(/^Leitura: /, "").split(",")[0]);
    }
    for (const e of u.etapas) {
      if (eixo && e.eixo !== eixo) continue;
      const { utematica, objcon } = textosDaEtapa(e, e.capitulo !== null ? leituraDe.get(e.capitulo) ?? "" : "");
      const cap = e.capitulo !== null ? `Cap. ${e.capitulo} · ` : "";
      itens.push({
        id: novoId(),
        bimestre: Math.min(4, Math.max(1, u.numero)),
        titulo: `${cap}${e.titulo}`,
        habilidade: e.habilidade,
        utematica,
        objcon,
        aulas: Math.max(1, e.aulas),
        origem: { livro: livro.id, unidade: u.numero, capitulo: e.capitulo, secao: e.secao, paginas: e.paginas },
        habilidades: e.habilidades,
      });
    }
  }
  return itens;
}

export interface DisciplinaTurma {
  /** ids dos componentes do Geduc, separados por vírgula (é o `idDisciplina` do plano) */
  chave: string;
  nome: string;
  componentes: { id: string; nome: string }[];
}

/**
 * Componentes do Geduc → disciplinas. Os de Português (no 9º: "Leit. e Análise
 * Linguística" + "Leitura e Produção Textual") viram UMA disciplina, "Língua
 * Portuguesa"; os demais ficam como estão.
 */
export function agruparDisciplinas(componentes: { id: string; nome: string }[]): DisciplinaTurma[] {
  const pt = componentes.filter((c) => ehPortugues(c.nome));
  const out: DisciplinaTurma[] = [];
  if (pt.length) out.push({ chave: pt.map((c) => c.id).join(","), nome: "Língua Portuguesa", componentes: pt });
  for (const c of componentes) if (!ehPortugues(c.nome)) out.push({ chave: c.id, nome: c.nome, componentes: [c] });
  return out;
}
