/**
 * NOTAS NO GEDUC — tela "Registrar Notas" (RegNotasForm).
 *
 * Como o Geduc organiza (mapeado em 30/11/2026, só leitura):
 *  - cada bimestre de cada disciplina tem sub-avaliações já criadas pela
 *    escola ("Nota 1" … "Nota 4"), cada uma de 0 a 10; pontos = soma;
 *    média do bimestre = pontos ÷ nº de notas LANÇADAS (nota vazia não conta
 *    — regra da escola, confirmada pelo Markus em 11/12/2026). Média para
 *    aprovação: 7 (MEDIA_ESCOLA em src/lib/prova/relatorio.ts);
 *  - o que cada Nota representa (prova, trabalho…) é escolha do professor.
 *    Juntar várias atividades numa mesma Nota e a recuperação o professor
 *    faz no próprio Geduc — o SIEG manda uma prova inteira para UMA Nota e
 *    não automatiza esses dois casos (decisão do Markus);
 *  - `CarregaAluno` devolve uma grade: uma linha por aluno, um campo por
 *    sub-avaliação, com o nome `NOTA_<idAluno>_<idSubAvaliacao>_<situação>_<idRegistro>`.
 *    Situação 19 = transferido (campo vem somente leitura — vai no POST com o
 *    valor que já tem, e o SIEG nunca o altera);
 *  - `onSave` recebe o FORMULÁRIO INTEIRO (todos os campos de todos os alunos).
 *    Por isso o envio sempre recarrega a grade na hora e reenvia tudo como
 *    está, trocando só a coluna escolhida dos alunos escolhidos — nada do que
 *    já estava lá se perde;
 *  - depois, a nota só vai ao boletim com o "Fechamento Bimestral" (outra tela,
 *    que o SIEG não mexe).
 *
 * O idAluno, a disciplina (IDTURMASDISP) e o bimestre (IDAVALIACOES) são os
 * mesmos da frequência.
 */
import { ErroGeduc } from "./tipos";

const BASE = process.env.GEDUC_BASE_URL ?? "https://professor.geduc.com.br/";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

async function postar(url: string, campos: URLSearchParams, cookie: string): Promise<string> {
  const res = await fetch(BASE + url, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookie,
    },
    body: campos,
    cache: "no-store",
  });
  const html = await res.text();
  if (/sess[aã]o\s+expirou/i.test(html)) throw new ErroGeduc("Sua sessão no Geduc expirou. Entre novamente.", "sessao");
  return html;
}

function texto(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

/** Mensagem do Adianti (sucesso ou erro), se houver. */
function mensagemAdianti(html: string): { tipo: "ok" | "erro"; texto: string } | null {
  const m = html.match(/__adianti_(message|warning|error)\("[^"]*",\s*"([^"]*)"/);
  if (!m) return null;
  const t = texto(m[2].replace(/\\u003C/gi, "<").replace(/\\(.)/g, "$1"));
  return { tipo: m[1] === "message" ? "ok" : "erro", texto: t };
}

export interface ColunaNota {
  id: string; // id da sub-avaliação
  nome: string; // "Nota 1"
}

export interface AlunoNotas {
  idAluno: string;
  nome: string;
  transferido: boolean;
  /** valor atual de cada coluna ("" = vazio), na ordem de `colunas` */
  notas: string[];
}

export interface GradeNotas {
  colunas: ColunaNota[];
  alunos: AlunoNotas[];
  notaMaxima: number;
  /** todos os campos habilitados com o valor atual — é o que o onSave espera */
  campos: [string, string][];
  /** nome do campo de cada aluno × coluna */
  campoDe: Map<string, string[]>;
}

export interface Alvo {
  idTurma: string;
  idDisciplina: string;
  idBimestre: string;
}

function corpoBase(a: Alvo): URLSearchParams {
  return new URLSearchParams({
    IDTURMA: a.idTurma,
    IDTURMASDISP: a.idDisciplina,
    IDAVALIACOES: a.idBimestre,
  });
}

/** Bimestres da turma (os mesmos ids da frequência). */
export async function bimestresDeNotas(cookie: string, idTurma: string): Promise<{ id: string; nome: string }[]> {
  const res = await fetch(BASE + `engine.php?class=RegNotasForm&IDTURMA=${idTurma}`, {
    headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
    cache: "no-store",
  });
  const html = await res.text();
  if (/sess[aã]o\s+expirou/i.test(html)) throw new ErroGeduc("Sua sessão no Geduc expirou. Entre novamente.", "sessao");
  const out: { id: string; nome: string }[] = [];
  const re = /name="IDAVALIACOES"\s+value="(\d+)"[^>]*\/>\s*<label[^>]*>([^<]+)</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push({ id: m[1], nome: texto(m[2]) });
  return out;
}

/** Lê a grade de notas de um bimestre + disciplina (não grava nada). */
export async function carregarNotas(cookie: string, a: Alvo): Promise<GradeNotas> {
  const html = await postar(`engine.php?class=RegNotasForm&method=CarregaAluno&IDTURMA=${a.idTurma}`, corpoBase(a), cookie);

  const max = html.match(/NOTA M[ÁA]XIMA S[ÓO] PODE CHEGAR AT[ÉE]:\s*([\d.,]+)/i);
  const notaMaxima = max ? Number(max[1].replace(",", ".")) : 10;

  // cabeçalho: os títulos entre "ALUNO" e "PONTOS"
  const cab = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => texto(m[1]));
  const iAluno = cab.findIndex((t) => /^aluno$/i.test(t));
  const iPontos = cab.findIndex((t) => /^pontos$/i.test(t));
  const nomesColunas = iAluno >= 0 && iPontos > iAluno ? cab.slice(iAluno + 1, iPontos) : [];

  const alunos: AlunoNotas[] = [];
  const campos: [string, string][] = [];
  const campoDe = new Map<string, string[]>();
  let idsColunas: string[] = [];

  for (const linha of html.split(/<tr class="tdatagrid_row_(?:even|odd)">/).slice(1)) {
    const nome = linha.match(/reg-notas-student-name">([^<]*)</);
    const inputs = [...linha.matchAll(/<input([^>]*name="NOTA_[^"]+"[^>]*)>/g)].map((m) => m[1]);
    if (!nome || inputs.length === 0) continue;
    const notas: string[] = [];
    const nomesCampos: string[] = [];
    let idAluno = "";
    let transferido = false;
    const colsLinha: string[] = [];
    for (const inp of inputs) {
      const n = inp.match(/name="(NOTA_(\d+)_(\d+)_(\d+)_\d+)"/);
      if (!n) continue;
      const v = inp.match(/value="([^"]*)"/)?.[1] ?? "";
      const bloqueado = /\bdisabled\b|\breadonly\b/i.test(inp);
      idAluno = n[2];
      colsLinha.push(n[3]);
      notas.push(v);
      nomesCampos.push(n[1]);
      if (bloqueado || n[4] === "19") transferido = true;
      // igual ao navegador: somente leitura vai no POST; desabilitado, não
      if (!/\bdisabled\b/i.test(inp)) campos.push([n[1], v]);
    }
    if (idsColunas.length === 0) idsColunas = colsLinha;
    campoDe.set(idAluno, nomesCampos);
    alunos.push({ idAluno, nome: texto(nome[1]).replace(/\(\s*Transfer[^)]*\)/i, "").trim(), transferido, notas });
  }

  const colunas = idsColunas.map((id, i) => ({ id, nome: nomesColunas[i] || `Nota ${i + 1}` }));
  return { colunas, alunos, notaMaxima, campos, campoDe };
}

/** Formata a nota como o Geduc mostra ("7.50"). */
export function formatarNotaGeduc(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

/**
 * Monta o corpo do onSave: a grade inteira como está agora, trocando só a
 * coluna `coluna` dos alunos em `notas`. Exportado para dar para conferir
 * (simular) sem gravar.
 */
export function montarEnvio(
  a: Alvo,
  grade: GradeNotas,
  coluna: number,
  notas: Map<string, number>,
): { corpo: URLSearchParams; trocados: { idAluno: string; antes: string; depois: string }[] } {
  const novos = new Map<string, string>();
  const trocados: { idAluno: string; antes: string; depois: string }[] = [];
  for (const [idAluno, nota] of notas) {
    const aluno = grade.alunos.find((x) => x.idAluno === idAluno);
    const campo = grade.campoDe.get(idAluno)?.[coluna];
    if (!aluno || !campo || aluno.transferido) continue;
    if (!(nota >= 0 && nota <= grade.notaMaxima)) {
      throw new ErroGeduc(`Nota ${nota} fora do limite do Geduc (0 a ${grade.notaMaxima}).`, "validacao");
    }
    const depois = formatarNotaGeduc(nota);
    novos.set(campo, depois);
    trocados.push({ idAluno, antes: aluno.notas[coluna] ?? "", depois });
  }
  const corpo = corpoBase(a);
  corpo.set("DISCIPLINA_SELECIONADA", a.idDisciplina);
  for (const [nome, valor] of grade.campos) corpo.append(nome, novos.get(nome) ?? valor);
  return { corpo, trocados };
}

/**
 * Grava as notas na coluna escolhida e confere relendo a grade.
 * Recarrega a grade na hora (nunca usa uma cópia antiga) para não apagar
 * nada que alguém tenha lançado no meio tempo.
 */
export async function salvarNotas(
  cookie: string,
  a: Alvo,
  coluna: number,
  notas: Map<string, number>,
): Promise<{ mensagem: string; gravadas: number; esperadas: number; divergentes: string[] }> {
  const grade = await carregarNotas(cookie, a);
  if (coluna < 0 || coluna >= grade.colunas.length) throw new ErroGeduc("Coluna de nota inválida.", "validacao");
  const { corpo, trocados } = montarEnvio(a, grade, coluna, notas);
  if (trocados.length === 0) throw new ErroGeduc("Nenhuma nota para enviar.", "validacao");

  const html = await postar(`engine.php?class=RegNotasForm&method=onSave`, corpo, cookie);
  const msg = mensagemAdianti(html);
  if (msg?.tipo === "erro") throw new ErroGeduc(msg.texto || "O Geduc recusou as notas.", "desconhecido");

  // confere: relê e compara
  const depois = await carregarNotas(cookie, a);
  const divergentes: string[] = [];
  let gravadas = 0;
  for (const t of trocados) {
    const al = depois.alunos.find((x) => x.idAluno === t.idAluno);
    const v = al?.notas[coluna] ?? "";
    if (v !== "" && Math.abs(Number(v) - Number(t.depois)) < 0.001) gravadas++;
    else divergentes.push(al?.nome ?? t.idAluno);
  }
  return { mensagem: msg?.texto ?? "", gravadas, esperadas: trocados.length, divergentes };
}
