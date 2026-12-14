/**
 * CONTEÚDO DE AULA NO GEDUC — tela "Registrar Conteúdo" (RegistrarConteudoFormNew).
 *
 * Como o Geduc organiza (mapeado em 14/12/2026, só leitura):
 *  - lança-se por SEMANA, de segunda a sábado (outro período dá o aviso
 *    "Selecione um período que inicie na segunda-feira e termine no sábado");
 *  - `CarregaAlunoAbas` (IDTURMA, IDTURMASDISP, IDAVALIACOES, DTINICIO, DTFIM)
 *    devolve uma linha por AULA do horário do professor naquela semana (aula
 *    dupla = duas linhas com a mesma data). Cada linha tem:
 *      DATAREGISTRO[] (aaaa-mm-dd), IDCONTEUDO[] (vazio = ainda não lançado),
 *      HABILIDADE[] (select com o id interno do Geduc; a lista traz o código
 *      BNCC e a descrição, de todos os anos do componente),
 *      UTEMATICA[] e OBJCON[] (textos livres);
 *  - `onSave` recebe o FORMULÁRIO INTEIRO da semana. Por isso o envio sempre
 *    recarrega a semana na hora e reenvia todas as linhas como estão, trocando
 *    só as da data escolhida — nada do que já estava lá se perde.
 *
 * NUNCA chamar `salvarConteudo` em teste: é o registro oficial da aula.
 */
import { ErroGeduc } from "./tipos";

const BASE = process.env.GEDUC_BASE_URL ?? "https://professor.geduc.com.br/";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

/** O Geduc mistura páginas em UTF-8 e em Latin-1. */
function decodificar(buf: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("latin1").decode(buf);
  }
}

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
  const html = decodificar(await res.arrayBuffer());
  if (/sess[aã]o\s+expirou/i.test(html)) throw new ErroGeduc("Sua sessão no Geduc expirou. Entre novamente.", "sessao");
  return html;
}

function desescapar(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

/** Mensagem do Adianti (aviso/erro/sucesso), se houver. */
function mensagemAdianti(html: string): { tipo: "ok" | "erro"; texto: string } | null {
  const m = html.match(/__adianti_(message|warning|error)\("[^"]*",\s*"([^"]*)"/);
  if (!m) return null;
  const t = m[2]
    .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\\[rnt]/g, " ")
    .replace(/\\(.)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return { tipo: m[1] === "message" ? "ok" : "erro", texto: desescapar(t) };
}

export interface AlvoConteudo {
  idTurma: string;
  idDisciplina: string;
  idBimestre: string;
}

export interface HabilidadeGeduc {
  /** id interno do Geduc (o que vai no POST) */
  id: string;
  /** código BNCC (EF09LP05) */
  codigo: string;
  texto: string;
}

export interface AulaConteudo {
  /** aaaa-mm-dd */
  data: string;
  /** id do registro no Geduc ("" = ainda não lançado) */
  idConteudo: string;
  /** id interno da habilidade escolhida ("" = nenhuma) */
  habilidadeId: string;
  /** código BNCC da habilidade escolhida ("" = nenhuma) */
  codigo: string;
  utematica: string;
  objcon: string;
}

export interface SemanaConteudo {
  /** segunda-feira (aaaa-mm-dd) */
  segunda: string;
  /**
   * Período pedido ao Geduc (aaaa-mm-dd). Normalmente segunda → sábado; na
   * semana que cruza a virada de bimestre, recortado ao bimestre (o Geduc
   * recusa período fora do intervalo do bimestre).
   */
  inicio?: string;
  fim?: string;
  aulas: AulaConteudo[];
  habilidades: HabilidadeGeduc[];
}

function br(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

function sabado(segunda: string): string {
  const [a, m, d] = segunda.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 5)).toISOString().slice(0, 10);
}

function corpoBase(a: AlvoConteudo, inicio: string, fim: string): URLSearchParams {
  return new URLSearchParams({
    IDTURMA: a.idTurma,
    IDTURMASDISP: a.idDisciplina,
    IDAVALIACOES: a.idBimestre,
    DTINICIO: br(inicio),
    DTFIM: br(fim),
  });
}

/** A semana (seg → sáb) recortada ao intervalo do bimestre, se houver. */
export function periodoDaSemana(segunda: string, iv?: { inicio: string; fim: string } | null): { inicio: string; fim: string } {
  const sab = sabado(segunda);
  if (!iv) return { inicio: segunda, fim: sab };
  return { inicio: segunda < iv.inicio ? iv.inicio : segunda, fim: sab > iv.fim ? iv.fim : sab };
}

/** Valores de um campo de array (`NOME[]`) na ordem do formulário. */
function valoresHidden(html: string, nome: string): string[] {
  const re = new RegExp(`<input[^>]*name="${nome}\\[\\]"[^>]*>`, "g");
  return [...html.matchAll(re)].map((m) => desescapar(m[0].match(/value="([^"]*)"/)?.[1] ?? ""));
}

function valoresTextarea(html: string, nome: string): string[] {
  const re = new RegExp(`<textarea[^>]*name="${nome}\\[\\]"[^>]*>([\\s\\S]*?)</textarea>`, "g");
  return [...html.matchAll(re)].map((m) => desescapar(m[1]).trim());
}

/** Lê a semana (não grava nada). Semana sem aula do professor → `aulas` vazio. */
export function lerSemanaHtml(html: string, segunda: string): SemanaConteudo {
  const semCss = html.replace(/<style[\s\S]*?<\/style>/g, " ");
  const datas = valoresHidden(semCss, "DATAREGISTRO");
  const ids = valoresHidden(semCss, "IDCONTEUDO");
  const selects = [...semCss.matchAll(/<select[^>]*name="HABILIDADE\[\]"[^>]*>([\s\S]*?)<\/select>/g)].map((m) => m[1]);
  const ut = valoresTextarea(semCss, "UTEMATICA");
  const obj = valoresTextarea(semCss, "OBJCON");
  if (datas.length === 0) {
    const msg = mensagemAdianti(html);
    if (msg && msg.tipo === "erro" && /segunda|s[áa]bado|per[íi]odo/i.test(msg.texto)) throw new ErroGeduc(msg.texto, "validacao");
    return { segunda, aulas: [], habilidades: [] };
  }
  if (![ids, selects, ut, obj].every((x) => x.length === datas.length)) {
    throw new ErroGeduc("Não consegui ler o conteúdo desta semana no Geduc (formato inesperado).", "desconhecido");
  }
  const habilidades: HabilidadeGeduc[] = [];
  for (const m of selects[0].matchAll(/<option value="(\d+)"[^>]*>([^<]*)/g)) {
    const t = desescapar(m[2]).trim();
    const c = t.match(/^(\S+)\s*(.*)$/);
    habilidades.push({ id: m[1], codigo: c?.[1] ?? t, texto: c?.[2] ?? "" });
  }
  const porId = new Map(habilidades.map((h) => [h.id, h]));
  const aulas = datas.map((data, i) => {
    const sel = selects[i].match(/<option value="(\d+)"[^>]*selected[^>]*>/);
    const habilidadeId = sel?.[1] ?? "";
    return {
      data,
      idConteudo: ids[i],
      habilidadeId,
      codigo: porId.get(habilidadeId)?.codigo ?? "",
      utematica: ut[i],
      objcon: obj[i],
    };
  });
  return { segunda, aulas, habilidades };
}

/** Abre a tela (como o menu do Geduc faz) — o Adianti guarda estado do form na sessão. */
async function abrirTela(cookie: string, idTurma: string): Promise<void> {
  const res = await fetch(`${BASE}engine.php?class=RegistrarConteudoFormNew&IDTURMA=${idTurma}`, {
    headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
    cache: "no-store",
  });
  const html = decodificar(await res.arrayBuffer());
  if (/sess[aã]o\s+expirou/i.test(html)) throw new ErroGeduc("Sua sessão no Geduc expirou. Entre novamente.", "sessao");
}

/**
 * Carrega a semana descobrindo o bimestre (o Geduc não diz as datas de cada
 * um): tenta os `bimestres` na ordem dada até um devolver aulas.
 */
export async function carregarSemanaAuto(
  cookie: string,
  a: Omit<AlvoConteudo, "idBimestre">,
  segunda: string,
  bimestres: string[],
): Promise<{ semana: SemanaConteudo; idBimestre: string }> {
  for (const idBimestre of bimestres) {
    try {
      const semana = await carregarSemana(cookie, { ...a, idBimestre }, segunda);
      if (semana.aulas.length > 0) return { semana, idBimestre };
    } catch (e) {
      // "Periodo Selecionado fora do intervalo do 1º BIMESTRE…": tenta o próximo
      if (e instanceof ErroGeduc && /fora do intervalo/i.test(e.message)) {
        continue;
      }
      throw e;
    }
  }
  return { semana: { segunda, aulas: [], habilidades: [] }, idBimestre: bimestres[0] ?? "" };
}

/** Carrega a semana de aulas de uma turma + componente (não grava). */
export async function carregarSemana(
  cookie: string,
  a: AlvoConteudo,
  segunda: string,
  abrir = true,
  periodo?: { inicio: string; fim: string },
): Promise<SemanaConteudo> {
  if (abrir) await abrirTela(cookie, a.idTurma);
  const p = periodo ?? periodoDaSemana(segunda);
  const html = await postar(
    `engine.php?class=RegistrarConteudoFormNew&method=CarregaAlunoAbas&IDTURMA=${a.idTurma}`,
    corpoBase(a, p.inicio, p.fim),
    cookie,
  );
  return { ...lerSemanaHtml(html, segunda), inicio: p.inicio, fim: p.fim };
}

export interface IntervaloBimestre {
  id: string;
  /** aaaa-mm-dd */
  inicio: string;
  fim: string;
}

/** "…fora do intervalo do 1º BIMESTRE que compreende de: 26/01/2026 até 10/04/2026" → datas. */
export function intervaloDaMensagem(msg: string): { inicio: string; fim: string } | null {
  const m = msg.match(/(\d{2})\/(\d{2})\/(\d{4})\D+?(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? { inicio: `${m[3]}-${m[2]}-${m[1]}`, fim: `${m[6]}-${m[5]}-${m[4]}` } : null;
}

/**
 * As datas de cada bimestre. O Geduc só as revela no aviso de "período fora do
 * intervalo": pedimos uma semana fora do ano letivo (só leitura) e lemos o aviso.
 */
export async function intervalosBimestres(
  cookie: string,
  a: Omit<AlvoConteudo, "idBimestre">,
  bimestres: string[],
  ano: number,
): Promise<IntervaloBimestre[]> {
  await abrirTela(cookie, a.idTurma);
  const fora = segundaAntes(`${ano}-01-05`);
  const out: IntervaloBimestre[] = [];
  for (const id of bimestres) {
    try {
      await carregarSemana(cookie, { ...a, idBimestre: id }, fora, false);
    } catch (e) {
      const iv = e instanceof ErroGeduc ? intervaloDaMensagem(e.message) : null;
      if (iv) out.push({ id, ...iv });
      else if (!(e instanceof ErroGeduc && e.tipo === "validacao")) throw e;
    }
  }
  return out.sort((x, y) => x.inicio.localeCompare(y.inicio));
}

function segundaAntes(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

export interface ConteudoNovo {
  /** código BNCC (EF09LP05): vira o id interno pela lista do Geduc da semana */
  codigo: string;
  utematica: string;
  objcon: string;
}

/** Id interno do Geduc para um código BNCC (a lista vem na própria semana). */
export function idDaHabilidade(semana: SemanaConteudo, codigo: string): string {
  const h = semana.habilidades.find((x) => x.codigo.toUpperCase() === codigo.toUpperCase());
  if (!h) throw new ErroGeduc(`O Geduc não tem a habilidade ${codigo} neste componente. Escolha outra.`, "validacao");
  return h.id;
}

/**
 * Corpo do onSave: a semana inteira como está, trocando só as linhas das datas
 * em `novos` (aula dupla: as duas linhas do dia recebem o mesmo conteúdo).
 * Exportado para conferir sem gravar.
 */
export function montarEnvioConteudo(
  a: AlvoConteudo,
  semana: SemanaConteudo,
  novos: Map<string, ConteudoNovo>,
): { corpo: URLSearchParams; trocadas: number } {
  const corpo = corpoBase(a, semana.inicio ?? semana.segunda, semana.fim ?? sabado(semana.segunda));
  let trocadas = 0;
  for (const au of semana.aulas) {
    const n = novos.get(au.data);
    if (n) trocadas++;
    corpo.append("DATAREGISTRO[]", au.data);
    corpo.append("IDCONTEUDO[]", au.idConteudo);
    corpo.append("HABILIDADE[]", n ? idDaHabilidade(semana, n.codigo) : au.habilidadeId);
    corpo.append("UTEMATICA[]", n ? n.utematica : au.utematica);
    corpo.append("OBJCON[]", n ? n.objcon : au.objcon);
  }
  return { corpo, trocadas };
}

/**
 * Lança o conteúdo das datas no Geduc e confere relendo. Recarrega a semana na
 * hora (nunca usa cópia antiga). As datas têm que estar na mesma semana.
 */
export async function salvarConteudo(
  cookie: string,
  a: AlvoConteudo,
  segunda: string,
  novos: Map<string, ConteudoNovo>,
  periodo?: { inicio: string; fim: string },
): Promise<{ mensagem: string; gravadas: number; esperadas: number }> {
  const semana = await carregarSemana(cookie, a, segunda, true, periodo);
  for (const d of novos.keys()) {
    if (!semana.aulas.some((x) => x.data === d)) throw new ErroGeduc(`O Geduc não tem aula sua neste componente em ${br(d)}.`, "validacao");
  }
  for (const n of novos.values()) {
    idDaHabilidade(semana, n.codigo);
    if (!n.utematica.trim() || !n.objcon.trim()) throw new ErroGeduc("Preencha a unidade temática e o objeto do conhecimento.", "validacao");
  }
  const { corpo, trocadas } = montarEnvioConteudo(a, semana, novos);
  if (trocadas === 0) throw new ErroGeduc("Nenhuma aula para lançar.", "validacao");

  const html = await postar("engine.php?class=RegistrarConteudoFormNew&method=onSave", corpo, cookie);
  const msg = mensagemAdianti(html);
  if (msg?.tipo === "erro") throw new ErroGeduc(msg.texto || "O Geduc recusou o conteúdo.", "desconhecido");

  // confere relendo: as linhas das datas têm a habilidade e os textos enviados
  const depois = await carregarSemana(cookie, a, segunda, false, periodo);
  let gravadas = 0;
  for (const au of depois.aulas) {
    const n = novos.get(au.data);
    if (n && au.codigo === n.codigo && au.idConteudo) gravadas++;
  }
  return { mensagem: msg?.texto ?? "", gravadas, esperadas: trocadas };
}
