import { extrairDesafio, resolverCaptcha } from "./captcha";
import {
  AlunoDia,
  Bimestre,
  ContextoRegistro,
  Disciplina,
  ErroGeduc,
  LinhaSalvar,
  Registro,
  Turma,
} from "./tipos";

const BASE = process.env.GEDUC_BASE_URL ?? "https://professor.geduc.com.br/";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

/**
 * O CLIENTE HTTP DO GEDUC.
 *
 * O Geduc roda em Adianti (PHP): tudo é `engine.php?class=...&method=...`, as
 * respostas são HTML/JS e a sessão é um cookie `PHPSESSID_PROFGEDUC`. Não há API
 * JSON — então aqui a gente fala HTTP cru e extrai o que precisa do HTML.
 *
 * O `fetch` nativo não guarda cookies, então carregamos o cookie de sessão à
 * mão: `login()` devolve a string do cookie, e cada chamada seguinte a recebe
 * de volta (ela vive cifrada no navegador do professor, nunca no servidor).
 */

/** Lê o `Set-Cookie` de uma resposta e devolve o par `nome=valor` do PHPSESSID. */
function extrairCookieSessao(res: Response): string | null {
  // headers.getSetCookie() existe no runtime Node do Next.
  const cookies = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  for (const c of cookies) {
    const m = c.match(/(PHPSESSID_PROFGEDUC=[^;]+)/);
    if (m) return m[1];
  }
  return null;
}

/** Detecta a tela de "sessão expirada" que o Geduc devolve com 200. */
function checarSessao(html: string): void {
  if (/sess[aã]o\s+expirou/i.test(html)) {
    throw new ErroGeduc(
      "Sua sessão no Geduc expirou. Entre novamente.",
      "sessao",
    );
  }
}

/** Extrai a mensagem de um `__adianti_message`/`__adianti_warning`, se houver. */
function mensagemAdianti(html: string): string | null {
  const m = html.match(/__adianti_(?:message|warning|error)\("[^"]*",\s*"([^"]*)"/);
  if (!m) return null;
  return m[1]
    .replace(/\\u003C/gi, "<")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\\r|\\n/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\\(.)/g, "$1")
    .trim();
}

async function pegar(url: string, cookie?: string): Promise<string> {
  const res = await fetch(BASE + url, {
    headers: {
      "User-Agent": UA,
      "X-Requested-With": "XMLHttpRequest",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    cache: "no-store",
  });
  return res.text();
}

async function postar(
  url: string,
  campos: Record<string, string> | URLSearchParams,
  cookie?: string,
): Promise<string> {
  const body = campos instanceof URLSearchParams ? campos : new URLSearchParams(campos);
  const res = await fetch(BASE + url, {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/x-www-form-urlencoded",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body,
    cache: "no-store",
  });
  return res.text();
}

/**
 * Faz login no Geduc e devolve o cookie de sessão autenticado.
 *
 * Passos: abre a base (ganha um PHPSESSID), pega o desafio do captcha, resolve o
 * proof-of-work e posta o formulário. Sucesso = o Geduc manda ir para a
 * TelaAbertura. A senha é usada só aqui e descartada — nunca é guardada.
 */
export async function login(cpf: string, senha: string, ano: string): Promise<string> {
  // 1) abre a base para ganhar um cookie de sessão inicial
  const resBase = await fetch(BASE, { headers: { "User-Agent": UA }, cache: "no-store" });
  await resBase.text();
  let cookie = extrairCookieSessao(resBase);
  if (!cookie) throw new ErroGeduc("O Geduc não iniciou a sessão. Tente de novo.", "desconhecido");

  // 2) pega o desafio do captcha na tela de login (mesma sessão)
  const resForm = await fetch(BASE + "engine.php?class=LoginForm", {
    headers: { "User-Agent": UA, "X-Requested-With": "XMLHttpRequest", Cookie: cookie },
    cache: "no-store",
  });
  const htmlForm = await resForm.text();
  const atualizado = extrairCookieSessao(resForm);
  if (atualizado) cookie = atualizado;
  const captcha = resolverCaptcha(extrairDesafio(htmlForm));

  // 3) posta o login
  const resLogin = await fetch(BASE + "engine.php?class=LoginForm&method=onLogin&static=1", {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: cookie,
    },
    body: new URLSearchParams({ login: cpf, password2: senha, ANO: ano, captcha }),
    cache: "no-store",
  });
  const htmlLogin = await resLogin.text();
  const novo = extrairCookieSessao(resLogin);
  if (novo) cookie = novo;

  if (htmlLogin.includes("TelaAbertura")) return cookie;

  const msg = mensagemAdianti(htmlLogin);
  if (msg && /senha|inv[aá]lid/i.test(msg)) throw new ErroGeduc(msg, "credencial");
  throw new ErroGeduc(msg ?? "Não foi possível entrar no Geduc.", "credencial");
}

/**
 * Lista as turmas do professor a partir da tela de abertura.
 *
 * O menu lateral é aninhado: Escola → Turma (ex.: `<span>81</span>`) → ações.
 * O nome/código da turma é o `<span>` do item logo antes da sub-lista `level-2`
 * que contém os links com o IDTURMA daquela turma.
 */
export async function listarTurmas(cookie: string): Promise<Turma[]> {
  const html = await pegar("index.php?class=TelaAbertura", cookie);
  checarSessao(html);

  const mapa = new Map<string, string>();
  const re = /<span>([^<]+)<\/span>\s*<\/a>\s*<ul class="ml-menu level-2">([\s\S]*?)<\/ul>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const label = decodeEntidades(m[1].trim());
    const id = m[2].match(/IDTURMA=(\d+)/);
    if (id && !mapa.has(id[1])) mapa.set(id[1], label);
  }

  return [...mapa.entries()].map(([idTurma, label]) => ({
    idTurma,
    nome: /^\d+$/.test(label) ? `Turma ${label}` : label,
  }));
}

/** Abre a tela de registro de uma turma: disciplinas, bimestres e a semana padrão. */
export async function abrirRegistro(cookie: string, idTurma: string): Promise<ContextoRegistro> {
  const html = await postar(
    "engine.php?class=PresencaFormReg&method=onEdit",
    { IDTURMA: idTurma },
    cookie,
  );
  checarSessao(html);

  const disciplinas: Disciplina[] = [];
  const selDisc = html.match(/name="IDTURMASDISP"[^>]*>([\s\S]*?)<\/select>/);
  if (selDisc) {
    const re = /<option[^>]*value="([^"]*)"[^>]*>([^<]*)</g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(selDisc[1]))) {
      const id = m[1].trim();
      const nome = decodeEntidades(m[2].trim());
      if (id) disciplinas.push({ id, nome });
    }
  }

  const bimestres: Bimestre[] = [];
  const reBim = /name="IDAVALIACOES"\s+value="(\d+)"([^>]*)>/g;
  let b: RegExpExecArray | null;
  while ((b = reBim.exec(html))) {
    const id = b[1];
    const atual = /checked/i.test(b[2]);
    // o rótulo "Nº BIMESTRE" fica logo depois do radio
    const depois = html.slice(b.index, b.index + 400);
    const lab = depois.match(/>([^<>]{3,40}(?:BIMESTRE|Bimestre))</);
    bimestres.push({
      id,
      nome: lab ? decodeEntidades(lab[1].trim()) : `Bimestre ${id}`,
      atual,
    });
  }

  const dtIni = html.match(/name="DTINICIO"[^>]*value="([^"]*)"/);
  const dtFim = html.match(/name="DTFIM"[^>]*value="([^"]*)"/);

  return {
    idTurma,
    disciplinas,
    bimestres,
    dataInicioPadrao: dtIni?.[1] ?? "",
    dataFimPadrao: dtFim?.[1] ?? "",
  };
}

/**
 * Carrega a lista de alunos com a frequência do período (deve ser na mesma
 * semana e dentro do bimestre). Cada aluno pode ter mais de um dia de aula no
 * intervalo; devolvemos uma linha por aluno-dia.
 */
export async function carregarAlunos(
  cookie: string,
  p: {
    idTurma: string;
    idDisciplina: string;
    idBimestre: string;
    dtInicio: string;
    dtFim: string;
  },
): Promise<AlunoDia[]> {
  // o Geduc precisa que o form já tenha sido aberto nesta sessão
  await postar("engine.php?class=PresencaFormReg&method=onEdit", { IDTURMA: p.idTurma }, cookie);

  const html = await postar(
    `engine.php?class=PresencaFormReg&method=CarregaAluno&IDTURMA=${p.idTurma}`,
    {
      IDTURMA: p.idTurma,
      IDTURMASDISP: p.idDisciplina,
      IDAVALIACOES: p.idBimestre,
      TURNO: "",
      DTINICIO: p.dtInicio,
      DTFIM: p.dtFim,
    },
    cookie,
  );
  checarSessao(html);

  const aviso = html.match(/__adianti_warning\("[^"]*",\s*"([^"]*)"/);
  if (aviso && html.length < 2000) {
    throw new ErroGeduc(mensagemAdianti(html) ?? "O Geduc recusou o período.", "validacao");
  }

  return extrairAlunos(html);
}

/**
 * Carrega os alunos descobrindo o bimestre certo pela data.
 *
 * O Geduc não expõe o intervalo de cada bimestre, e só aceita o período se ele
 * cair dentro do bimestre escolhido. Então tentamos os bimestres (do mais
 * recente para o mais antigo) até um devolver alunos — esse é o bimestre do dia.
 * Devolvemos também qual bimestre funcionou, para salvar com o mesmo.
 */
export async function carregarAlunosAuto(
  cookie: string,
  p: {
    idTurma: string;
    idDisciplina: string;
    dtInicio: string;
    dtFim: string;
    bimestres: string[];
  },
): Promise<{ alunos: AlunoDia[]; idBimestre: string }> {
  const ordem = [...p.bimestres].reverse(); // mais recente primeiro
  for (const idBimestre of ordem) {
    const alunos = await carregarAlunos(cookie, {
      idTurma: p.idTurma,
      idDisciplina: p.idDisciplina,
      idBimestre,
      dtInicio: p.dtInicio,
      dtFim: p.dtFim,
    });
    if (alunos.length > 0) return { alunos, idBimestre };
  }
  return { alunos: [], idBimestre: ordem[0] ?? "" };
}

/** Extrai os alunos e seus registros de dentro do datagrid de frequência. */
function extrairAlunos(html: string): AlunoDia[] {
  const alunos: AlunoDia[] = [];
  // cada linha do datagrid começa com tdatagrid_row_even/odd
  const linhas = html.split(/<tr class="tdatagrid_row_(?:even|odd)">/).slice(1);
  for (const linha of linhas) {
    const ordem = linha.match(/width="48px">(\d+)</);
    const nome = linha.match(/align="left">([^<]+)<\/td>/);
    if (!ordem || !nome) continue;

    const idsAluno = [...linha.matchAll(/name="IDALUNO\[\]"\s+value="([^"]*)"/g)].map((x) => x[1]);
    const dias = [...linha.matchAll(/name="DIAREG\[\]"\s+value="([^"]*)"/g)].map((x) => x[1]);
    const idsPres = [...linha.matchAll(/name="IDPRESENCA\[\]"\s+value="([^"]*)"/g)].map((x) => x[1]);
    // o <select name="REGISTRO[]"> traz a opção marcada (selected)
    const registros = [...linha.matchAll(/name="REGISTRO\[\]"[\s\S]*?<\/select>/g)].map((s) => {
      const sel = s[0].match(/<option[^>]*value="([^"]*)"[^>]*selected/);
      return (sel ? sel[1] : "") as Registro;
    });

    for (let i = 0; i < idsAluno.length; i++) {
      alunos.push({
        ordem: Number(ordem[1]),
        nome: decodeEntidades(nome[1].trim()),
        idAluno: idsAluno[i],
        diaReg: dias[i] ?? "",
        idPresenca: idsPres[i] ?? "",
        registro: registros[i] ?? "",
      });
    }
  }
  return alunos;
}

/**
 * Salva a chamada no Geduc (method=onSavenew), enviando os arrays paralelos que
 * a tela de registro espera.
 */
export async function salvarChamada(
  cookie: string,
  p: {
    idTurma: string;
    idDisciplina: string;
    idBimestre: string;
    dtInicio: string;
    dtFim: string;
    linhas: LinhaSalvar[];
  },
): Promise<void> {
  await postar("engine.php?class=PresencaFormReg&method=onEdit", { IDTURMA: p.idTurma }, cookie);

  const body = new URLSearchParams();
  body.set("IDTURMA", p.idTurma);
  body.set("IDTURMASDISP", p.idDisciplina);
  body.set("IDAVALIACOES", p.idBimestre);
  body.set("TURNO", "");
  body.set("DTINICIO", p.dtInicio);
  body.set("DTFIM", p.dtFim);
  for (const l of p.linhas) {
    body.append("IDALUNO[]", l.idAluno);
    body.append("DIAREG[]", l.diaReg);
    body.append("IDPRESENCA[]", l.idPresenca);
    body.append("REGISTRO[]", l.registro);
  }

  const html = await postar(
    `engine.php?class=PresencaFormReg&method=onSavenew&IDTURMA=${p.idTurma}`,
    body,
    cookie,
  );
  checarSessao(html);

  const msg = mensagemAdianti(html);
  // o Geduc confirma com uma mensagem de sucesso; um erro de validação também vem por aqui
  if (msg && /(erro|inv[aá]lid|falh|n[aã]o foi)/i.test(msg)) {
    throw new ErroGeduc(msg, "validacao");
  }
}

/** Decodifica as entidades HTML/escapes mais comuns que o Geduc devolve. */
function decodeEntidades(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&ccedil;/g, "ç")
    .replace(/&atilde;/g, "ã")
    .replace(/&aacute;/g, "á")
    .replace(/&eacute;/g, "é")
    .replace(/&iacute;/g, "í")
    .replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú")
    .replace(/&acirc;/g, "â")
    .replace(/&ecirc;/g, "ê")
    .replace(/&ocirc;/g, "ô");
}
