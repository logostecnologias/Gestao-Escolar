/**
 * DOCUMENTOS DA SEMED — plano anual e plano mensal (para baixar em Word ou
 * PDF; não vão ao Geduc). Puro: monta um modelo de blocos que os geradores
 * (docx.ts / pdfDoc.ts) desenham.
 *
 * Anual: segue o "Plano de Aula Anual" da UEB Galileu Clementino (SEMED São
 * Luís): cabeçalho da escola, identificação, unidades temáticas, conteúdos por
 * unidade, objetivos, métodos, avaliação, referências, atividades permanentes,
 * recursos e observação.
 * Mensal (sem modelo da SEMED): mesmo cabeçalho + as aulas do mês (data,
 * habilidade BNCC, unidade temática, objeto do conhecimento).
 */
import type { Livro } from "./livros";
import {
  agenda,
  diasDoAno,
  bimestreDe,
  type DocumentoPlano,
  type Plano,
  type RegistroAula,
} from "./tipos";

export type Bloco =
  | { t: "cabecalho"; linhas: string[] }
  | { t: "titulo"; texto: string }
  | { t: "campos"; campos: [string, string][] }
  | { t: "secao"; texto: string }
  | { t: "subsecao"; texto: string }
  | { t: "paragrafo"; texto: string }
  | { t: "lista"; itens: string[] }
  | { t: "tabela"; colunas: string[]; larguras: number[]; linhas: string[][] };

export interface DocModelo {
  nomeArquivo: string;
  blocos: Bloco[];
}

const lista = (...xs: string[]) => xs.join("\n");

/** Textos que quase não mudam de um professor para outro (do modelo da SEMED). */
export const TEXTOS_PADRAO: Required<Pick<DocumentoPlano, "metodos" | "avaliacao" | "atividades" | "recursos" | "observacao" | "secretaria">> = {
  secretaria: "SECRETARIA MUNICIPAL DE EDUCAÇÃO – SEMED",
  metodos: lista(
    "Leitura silenciosa, individual e compartilhada",
    "Roda de leitura e roda de conversa",
    "Atividades de interpretação e análise do livro didático (em sala e para casa)",
    "Aulas expositivas e dialogadas",
    "Proposta de produção oral e escrita de textos",
    "Escrita e reescrita",
    "Debate e discussão em sala",
    "Exercícios no caderno e atividades impressas",
    "Dinâmicas e desafios de assimilação dos conteúdos",
    "Exibição de vídeos",
    "Simulados para as provas",
  ),
  avaliacao: lista(
    "Assiduidade e pontualidade",
    "Participação nas aulas",
    "Realização e entrega das atividades propostas",
    "Leitura em voz alta",
    "Apresentação de trabalhos",
    "Escrita e revisão dos textos produzidos",
    "Simulados",
    "Avaliação bimestral",
  ),
  atividades: lista("Acolhimento", "Chamada", "Produção textual", "Resolução de questões", "Roda de conversa", "Roda de leitura", "Debates e discussões"),
  recursos: lista(
    "Livro didático",
    "Quadro branco, pincel e apagador",
    "Jornais, revistas e livros",
    "Cópias de atividades e textos",
    "Caixa de som e notebook",
    "Biblioteca",
  ),
  observacao: "Este instrumento de organização de aulas poderá sofrer alterações.",
};

/** Referência bibliográfica de cada livro. */
const REFERENCIAS: Record<string, string> = {
  "linguagens-9-saraiva": "CEREJA, William; VIANNA, Carolina Dias. Português: linguagens, 9º ano. São Paulo: Saraiva Educação S. A., 2022.",
};

export function formatarCpf(cpf: string): string {
  const d = cpf.replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}

/** Práticas de linguagem do plano ("• Leitura (…)" → "Leitura"), sem repetir. */
function praticas(plano: Plano): string[] {
  const vistos = new Set<string>();
  for (const it of plano.itens) {
    const p = it.utematica.replace(/^[•\-\s]+/, "").split("(")[0].trim();
    if (p) vistos.add(p);
  }
  return [...vistos];
}

/**
 * O documento como o professor vê para editar: o que ele já salvou por cima
 * dos padrões (escola reaproveitada de outro plano, objetivos do livro, etc.).
 */
export function documentoCompleto(
  plano: Plano,
  livro: Livro | null,
  cpf: string,
  daEscola: DocumentoPlano = {},
): Required<DocumentoPlano> {
  const d = plano.documento ?? {};
  const bims = plano.calendario.bimestres ?? [];
  const objetivos = livro
    ? livro.unidades.flatMap((u) => u.capitulos.flatMap((c) => c.objetivos.map((o) => o[0].toUpperCase() + o.slice(1))))
    : [];
  const base: Required<DocumentoPlano> = {
    ...TEXTOS_PADRAO,
    escola: "",
    endereco: "",
    contato: "",
    professor: "",
    turno: "",
    ...Object.fromEntries(Object.entries(daEscola).filter(([, v]) => v)),
    cpf: formatarCpf(cpf),
    titulo: `Planejamento Anual de ${plano.nomeDisciplina}${plano.anoEscolar ? ` - ${plano.anoEscolar}º ano` : ""}`,
    inicio: bims[0]?.inicio ?? plano.inicio,
    fim: bims[bims.length - 1]?.fim ?? "",
    unidadesTematicas: praticas(plano).join(" / "),
    objetivos: [...new Set(objetivos)].join("\n"),
    referencias: livro ? REFERENCIAS[livro.id] ?? `${livro.titulo}. ${livro.editora}.` : "",
  };
  const out = { ...base };
  for (const [k, v] of Object.entries(d)) if (typeof v === "string" && v.trim()) (out as Record<string, string>)[k] = v;
  return out;
}

function br(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

const linhas = (t: string) =>
  t
    .split("\n")
    .map((x) => x.replace(/^[•o\-–\s]+/, "").replace(/;$/, "").trim())
    .filter(Boolean);

function cabecalho(d: Required<DocumentoPlano>): Bloco {
  return { t: "cabecalho", linhas: [d.secretaria, d.escola, d.endereco, d.contato].filter((x) => x.trim()) };
}

function identificacao(d: Required<DocumentoPlano>, plano: Plano, extra: [string, string][]): Bloco {
  return {
    t: "campos",
    campos: [
      ["PROFESSOR(A)", d.professor],
      ["CPF", d.cpf],
      ["DISCIPLINA", plano.nomeDisciplina],
      ["TURMA", [plano.nomeTurma, d.turno].filter(Boolean).join(" - ")],
      ...extra,
    ],
  };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function nomeMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]}/${a}`;
}

function arquivo(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Plano anual (modelo SEMED). */
export function documentoAnual(plano: Plano, livro: Livro | null, d: Required<DocumentoPlano>): DocModelo {
  const ano = (d.inicio || plano.inicio).slice(0, 4);
  const blocos: Bloco[] = [
    cabecalho(d),
    { t: "titulo", texto: `PLANO DE AULA ANUAL - ${ano}` },
    identificacao(d, plano, [
      ["INÍCIO", br(d.inicio)],
      ["FINAL", br(d.fim)],
      ["TÍTULO", d.titulo],
    ]),
    { t: "secao", texto: "UNIDADES TEMÁTICAS / PRÁTICAS DE LINGUAGEM" },
    { t: "paragrafo", texto: d.unidadesTematicas },
    { t: "secao", texto: "CONTEÚDOS" },
  ];
  for (const b of [1, 2, 3, 4]) {
    const itens = plano.itens.filter((i) => i.bimestre === b);
    if (!itens.length) continue;
    const un = livro?.unidades.find((u) => u.numero === b);
    blocos.push({ t: "subsecao", texto: `${b}º BIMESTRE${un ? ` – UNIDADE ${un.numero} – ${un.titulo.toUpperCase()}` : ""}` });
    const conteudos = [...new Set(itens.map((i) => i.objcon.replace(/^[•\s]+/, "").trim()).filter(Boolean))];
    blocos.push({ t: "lista", itens: conteudos });
  }
  const sec = (titulo: string, texto: string) => {
    const l = linhas(texto);
    if (!l.length) return;
    blocos.push({ t: "secao", texto: titulo });
    blocos.push(l.length > 1 ? { t: "lista", itens: l } : { t: "paragrafo", texto: l[0] });
  };
  sec("OBJETIVOS", d.objetivos);
  sec("MÉTODOS / ESTRATÉGIAS", d.metodos);
  sec("AVALIAÇÃO", d.avaliacao);
  sec("REFERÊNCIAS BIBLIOGRÁFICAS", d.referencias);
  sec("ATIVIDADES PERMANENTES", d.atividades);
  sec("RECURSOS UTILIZADOS", d.recursos);
  if (d.observacao.trim()) blocos.push({ t: "campos", campos: [["OBS. DO PLANO DE AULA", d.observacao.trim()]] });
  return { nomeArquivo: arquivo(`Plano anual ${plano.nomeDisciplina} ${plano.nomeTurma} ${ano}`), blocos };
}

/** As aulas de um mês (aaaa-mm), registradas ou previstas, em ordem. */
function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function aulasDoMes(plano: Plano, registros: RegistroAula[], mes: string, hoje = hojeLocal()) {
  const datas = diasDoAno(plano.calendario, hoje).datas;
  const ag = agenda(plano.itens, registros, datas, plano.inicio);
  return [...ag.entries()]
    .filter(([data]) => data.startsWith(mes) && data >= plano.inicio)
    .map(([data, a]) => {
      const r = a.registro;
      if (r?.situacao === "sem_aula") return { data, semAula: true, habilidade: "", utematica: "", objcon: "" };
      const c = r ?? (a.sugestao ? a.sugestao.item : null);
      return { data, semAula: false, habilidade: c?.habilidade ?? "", utematica: c?.utematica ?? "", objcon: c?.objcon ?? "" };
    });
}

/** Meses (aaaa-mm) que têm aula no plano. */
export function mesesDoPlano(plano: Plano, registros: RegistroAula[], hoje = hojeLocal()): string[] {
  const datas = [...diasDoAno(plano.calendario, hoje).datas, ...registros.map((r) => r.data)].filter((d) => d >= plano.inicio);
  return [...new Set(datas.map((d) => d.slice(0, 7)))].sort();
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Plano mensal. */
export function documentoMensal(plano: Plano, registros: RegistroAula[], mes: string, d: Required<DocumentoPlano>, hoje = hojeLocal()): DocModelo {
  const aulas = aulasDoMes(plano, registros, mes, hoje);
  const bims = [...new Set(aulas.map((a) => bimestreDe(a.data, plano.calendario.bimestres)).filter(Boolean))];
  const nome = nomeMes(mes);
  const blocos: Bloco[] = [
    cabecalho(d),
    { t: "titulo", texto: `PLANO DE AULA MENSAL - ${nome.toUpperCase()}` },
    identificacao(d, plano, [
      ["MÊS", nome],
      ["BIMESTRE", bims.map((b) => `${b}º`).join(" e ")],
      ["AULAS NO MÊS", String(aulas.filter((a) => !a.semAula).length)],
    ]),
    { t: "secao", texto: "AULAS" },
    {
      t: "tabela",
      colunas: ["DATA", "HABILIDADE BNCC", "UNIDADE TEMÁTICA", "OBJETO DO CONHECIMENTO"],
      larguras: [13, 15, 30, 42],
      linhas: aulas.map((a) => {
        const [, m, dd] = a.data.split("-").map(Number);
        const [y] = a.data.split("-").map(Number);
        const dia = DIAS[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
        const data = `${String(dd).padStart(2, "0")}/${String(m).padStart(2, "0")} (${dia})`;
        return a.semAula ? [data, "—", "Não houve aula", ""] : [data, a.habilidade, a.utematica.replace(/^•\s*/, ""), a.objcon.replace(/^•\s*/, "")];
      }),
    },
  ];
  if (d.observacao.trim()) blocos.push({ t: "campos", campos: [["OBS.", d.observacao.trim()]] });
  return { nomeArquivo: arquivo(`Plano mensal ${plano.nomeDisciplina} ${plano.nomeTurma} ${mes}`), blocos };
}
