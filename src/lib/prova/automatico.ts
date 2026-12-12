/**
 * CORREÇÃO AUTOMÁTICA — decide se um cartão lido pela câmera pode ser salvo
 * sozinho ou se o professor precisa conferir.
 *
 * Regra de ouro: na dúvida, pergunta. Só salva sozinho quando TUDO bate:
 *  - a câmera leu o cartão duas vezes seguidas e as duas leituras são
 *    idênticas (aluno, prova e todas as respostas);
 *  - o código do aluno passou na paridade, é desta prova e é de um aluno da lista;
 *  - todas as questões têm exatamente uma letra marcada, com marca firme;
 *  - o aluno ainda não tinha sido corrigido.
 * Se o aluno já foi corrigido com as MESMAS respostas, não faz nada (é a
 * mesma folha passando de novo). Qualquer outra coisa abre o painel.
 */
import { MULTIPLA } from "./tipos";

/** Marca abaixo disso (0..1, distância entre a mais escura e a 2ª) não é "firme". */
export const CONFIANCA_MIN = 0.35;

export interface Leitura {
  respostas: string[];
  confianca: number[];
  numero: number;
  codProva: number;
  paridadeOk: boolean;
}

/** As duas leituras dizem exatamente a mesma coisa? */
export function leiturasIguais(a: Leitura, b: Leitura): boolean {
  return (
    a.paridadeOk === b.paridadeOk &&
    a.numero === b.numero &&
    a.codProva === b.codProva &&
    a.respostas.length === b.respostas.length &&
    a.respostas.every((x, i) => x === b.respostas[i])
  );
}

export type Decisao =
  | { acao: "salvar" }
  | { acao: "ignorar" } // mesma folha de novo, já salva igual
  | { acao: "conferir"; motivos: string[] };

export function decidir(opts: {
  leitura: Leitura;
  /** a câmera confirmou com uma 2ª leitura idêntica */
  confirmada: boolean;
  /** números dos alunos da lista da prova */
  numerosDaLista: number[];
  /** código (4 bits) desta prova */
  codigoDaProva: number;
  /** respostas já salvas para esse aluno (undefined = ainda não corrigido) */
  jaSalvas: string[] | undefined;
}): Decisao {
  const { leitura: r, confirmada, numerosDaLista, codigoDaProva, jaSalvas } = opts;
  const motivos: string[] = [];

  // quem é (sem lista, o professor sempre digita o nome)
  if (numerosDaLista.length === 0) return { acao: "conferir", motivos: ["Prova sem lista de alunos: digite o nome."] };
  const idOk = r.paridadeOk && numerosDaLista.includes(r.numero);
  if (!idOk) motivos.push("Não consegui ler o número do aluno.");
  else if (r.codProva !== codigoDaProva) motivos.push("Este gabarito parece ser de outra prova.");

  // mesma folha passando de novo: nada a fazer
  if (idOk && r.codProva === codigoDaProva && jaSalvas && mesmas(jaSalvas, r.respostas)) return { acao: "ignorar" };
  if (idOk && jaSalvas) {
    motivos.push(
      mesmas(jaSalvas, r.respostas)
        ? "Este aluno já foi corrigido — salvar substitui."
        : "Este aluno já foi corrigido com outras respostas — salvar substitui.",
    );
  }

  const brancas = r.respostas.filter((x) => !x).length;
  const duplas = r.respostas.filter((x) => x === MULTIPLA).length;
  if (brancas) motivos.push(brancas === 1 ? "1 questão ficou em branco." : `${brancas} questões ficaram em branco.`);
  if (duplas) motivos.push(duplas === 1 ? "1 questão com 2+ marcas." : `${duplas} questões com 2+ marcas.`);
  const fracas = r.respostas
    .map((x, i) => (x && x !== MULTIPLA && !((r.confianca[i] ?? 0) >= CONFIANCA_MIN) ? i + 1 : 0))
    .filter(Boolean);
  if (fracas.length) {
    motivos.push(
      fracas.length === 1
        ? `Marca fraca ou rasurada na questão ${fracas[0]} — confira na foto.`
        : `Marcas fracas ou rasuradas nas questões ${fracas.join(", ")} — confira na foto.`,
    );
  }
  if (!confirmada && motivos.length === 0) motivos.push("A leitura oscilou — confira antes de salvar.");

  return motivos.length ? { acao: "conferir", motivos } : { acao: "salvar" };
}

function mesmas(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => (x ?? "") === (b[i] ?? ""));
}
