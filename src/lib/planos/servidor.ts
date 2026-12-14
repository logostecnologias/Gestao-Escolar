/**
 * Planos × Geduc (só servidor): calendário de aulas, semana e envio.
 *
 * - Bimestres: o Geduc só aceita período dentro do bimestre, e só revela as
 *   datas de cada um no aviso de "fora do intervalo" — lemos uma vez e
 *   guardamos no plano. A semana que cruza a virada é recortada ao bimestre.
 * - Feriados e folgas da SEMED: o próprio Geduc tira esses dias da semana
 *   (conferido em 14/12/2026), então o calendário já sai certo.
 * - Disciplina com vários componentes (Português do 9º): a semana junta os
 *   horários de todos; o envio vai para cada componente com horário no dia.
 */
import { abrirRegistro } from "@/lib/geduc/cliente";
import {
  carregarSemana,
  intervalosBimestres,
  periodoDaSemana,
  salvarConteudo,
  type HabilidadeGeduc,
} from "@/lib/geduc/conteudo";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { marcarEnviada, registrarAula, salvarCalendario, validarCodigo, validarData } from "./banco";
import { aulasDasLinhas, montarSemana, type LinhaSemana, type SemanaVista } from "./semana";
import {
  MAX_TEXTO_PLANO,
  diasDoAno,
  componentesDoPlano,
  segundaDaSemana,
  somarDias,
  type Calendario,
  type IntervaloBim,
  type Plano,
  type RegistroAula,
} from "./tipos";

/** Intervalos dos bimestres (do plano; lê no Geduc na primeira vez). */
async function bimestresDo(cookie: string, cpf: string, plano: Plano): Promise<IntervaloBim[]> {
  const guardados = plano.calendario.bimestres ?? [];
  if (guardados.length) return guardados;
  const ctx = await abrirRegistro(cookie, plano.idTurma);
  const ids = ctx.bimestres.map((b) => b.id);
  const ano = Number(plano.inicio.slice(0, 4)) || new Date().getFullYear();
  const bims = await intervalosBimestres(cookie, { idTurma: plano.idTurma, idDisciplina: componentesDoPlano(plano)[0] }, ids, ano);
  if (bims.length === 0) throw new ErroGeduc("Não consegui ler as datas dos bimestres no Geduc.", "desconhecido");
  plano.calendario = { ...plano.calendario, bimestres: bims };
  await salvarCalendario(cpf, plano.id, plano.calendario);
  return bims;
}

/** Lê uma semana no Geduc, em todos os componentes, recortada aos bimestres. Só leitura. */
async function lerSemanaGeduc(
  cookie: string,
  plano: Plano,
  bims: IntervaloBim[],
  segunda: string,
  abrir: { primeira: boolean },
): Promise<{ linhas: LinhaSemana[]; habilidades: HabilidadeGeduc[] }> {
  const sabado = somarDias(segunda, 5);
  const linhas: LinhaSemana[] = [];
  let habilidades: HabilidadeGeduc[] = [];
  for (const b of bims.filter((x) => x.inicio <= sabado && x.fim >= segunda)) {
    const periodo = periodoDaSemana(segunda, b);
    for (const comp of componentesDoPlano(plano)) {
      const s = await carregarSemana(cookie, { idTurma: plano.idTurma, idDisciplina: comp, idBimestre: b.id }, segunda, abrir.primeira, periodo);
      abrir.primeira = false;
      linhas.push(...s.aulas.map((a) => ({ ...a, componente: comp })));
      if (!habilidades.length) habilidades = s.habilidades;
      else for (const h of s.habilidades) if (!habilidades.some((x) => x.codigo === h.codigo)) habilidades.push(h);
    }
  }
  return { linhas, habilidades };
}

/** A semana do plano (lê no Geduc e atualiza essa semana no calendário guardado). */
export async function semanaDoPlano(
  cookie: string,
  cpf: string,
  plano: Plano,
  registros: RegistroAula[],
  data: string,
): Promise<SemanaVista> {
  const segunda = segundaDaSemana(validarData(data));
  const bims = await bimestresDo(cookie, cpf, plano);
  const { linhas, habilidades } = await lerSemanaGeduc(cookie, plano, bims, segunda, { primeira: true });
  const cal: Calendario = { ...plano.calendario, semanas: { ...(plano.calendario.semanas ?? {}), [segunda]: aulasDasLinhas(linhas) } };
  await salvarCalendario(cpf, plano.id, cal).catch(() => undefined); // atualizar o calendário é um extra
  plano.calendario = cal;
  const datasDoAno = diasDoAno(cal, new Date().toISOString().slice(0, 10)).datas;
  return montarSemana(plano, registros, segunda, linhas, habilidades, datasDoAno);
}

/**
 * Lê `n` semanas a partir de `de` (segunda) e guarda no calendário. O cliente
 * chama em pedaços até `proxima` vir null (o ano inteiro leva ~1 min).
 */
export async function sincronizarCalendario(
  cookie: string,
  cpf: string,
  plano: Plano,
  de: string | null,
  n: number,
): Promise<{ calendario: Calendario; proxima: string | null }> {
  const bims = await bimestresDo(cookie, cpf, plano);
  const fimAno = bims[bims.length - 1].fim;
  let seg = de ? segundaDaSemana(validarData(de)) : segundaDaSemana(bims[0].inicio);
  const semanas = { ...(plano.calendario.semanas ?? {}) };
  const abrir = { primeira: true };
  for (let i = 0; i < n && seg <= fimAno; i++, seg = somarDias(seg, 7)) {
    const { linhas } = await lerSemanaGeduc(cookie, plano, bims, seg, abrir);
    semanas[seg] = aulasDasLinhas(linhas);
  }
  const calendario: Calendario = { ...plano.calendario, bimestres: bims, semanas, atualizadoEm: new Date().toISOString() };
  await salvarCalendario(cpf, plano.id, calendario);
  return { calendario, proxima: seg <= fimAno ? seg : null };
}

function textoAula(v: unknown, nome: string): string {
  const t = String(v ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!t) throw new ErroGeduc(`Preencha ${nome}.`, "validacao");
  if (t.length > MAX_TEXTO_PLANO) throw new ErroGeduc(`${nome[0].toUpperCase()}${nome.slice(1)}: no máximo ${MAX_TEXTO_PLANO} letras.`, "validacao");
  return t;
}

/**
 * Registra a aula como dada (ou "outro conteúdo") e lança no Geduc, em cada
 * componente com horário no dia (aula dupla: os dois horários, mesmo conteúdo).
 * O registro é gravado ANTES: se o Geduc falhar, a aula fica "não foi ao
 * Geduc" (dá para reenviar) e o plano não se perde.
 */
export async function enviarAula(
  cpf: string,
  cookie: string,
  plano: Plano,
  b: Record<string, unknown>,
): Promise<{ mensagem: string; conferido: boolean }> {
  const data = validarData(b.data);
  const situacao = b.situacao === "outro" ? "outro" : "dada";
  const itemId = situacao === "dada" ? String(b.itemId ?? "") : null;
  if (situacao === "dada" && !plano.itens.some((i) => i.id === itemId)) {
    throw new ErroGeduc("Esse item não está mais no plano. Recarregue a página.", "validacao");
  }
  const habilidade = validarCodigo(b.habilidade);
  if (!habilidade) throw new ErroGeduc("Escolha a habilidade BNCC.", "validacao");
  const utematica = textoAula(b.utematica, "a unidade temática");
  const objcon = textoAula(b.objcon, "o objeto do conhecimento");

  const bims = await bimestresDo(cookie, cpf, plano);
  const bim = bims.find((x) => x.inicio <= data && data <= x.fim);
  if (!bim) throw new ErroGeduc("Esse dia está fora dos bimestres do Geduc.", "validacao");

  await registrarAula(cpf, plano.id, { data, situacao, itemId, habilidade, utematica, objcon });
  const segunda = segundaDaSemana(data);
  const periodo = periodoDaSemana(segunda, bim);
  let gravadas = 0;
  let esperadas = 0;
  const mensagens: string[] = [];
  for (const comp of componentesDoPlano(plano)) {
    try {
      const r = await salvarConteudo(
        cookie,
        { idTurma: plano.idTurma, idDisciplina: comp, idBimestre: bim.id },
        segunda,
        new Map([[data, { codigo: habilidade, utematica, objcon }]]),
        periodo,
      );
      gravadas += r.gravadas;
      esperadas += r.esperadas;
      if (r.mensagem) mensagens.push(r.mensagem);
    } catch (e) {
      // componente sem horário nesse dia: segue para o próximo
      if (e instanceof ErroGeduc && /não tem aula sua/.test(e.message)) continue;
      throw e;
    }
  }
  if (esperadas === 0) throw new ErroGeduc("O Geduc não tem aula sua nesta disciplina nesse dia.", "validacao");
  const conferido = gravadas === esperadas;
  if (conferido) await marcarEnviada(cpf, plano.id, data);
  return { mensagem: [...new Set(mensagens)].join(" "), conferido };
}
