/**
 * Planos × Geduc (só servidor): lê a semana do horário e lança o conteúdo.
 */
import { abrirRegistro } from "@/lib/geduc/cliente";
import { carregarSemanaAuto, salvarConteudo } from "@/lib/geduc/conteudo";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { marcarEnviada, registrarAula, validarCodigo, validarData } from "./banco";
import { montarSemana, ordemBimestres, type SemanaVista } from "./semana";
import { MAX_TEXTO_PLANO, segundaDaSemana, type Plano, type RegistroAula } from "./tipos";

/**
 * A semana do plano. Com `bimestre` (o que a tela já descobriu) tenta ele
 * primeiro e só abre o registro da turma se a semana vier vazia.
 */
export async function semanaDoPlano(
  cookie: string,
  plano: Plano,
  registros: RegistroAula[],
  data: string,
  bimestre?: string | null,
): Promise<SemanaVista> {
  const segunda = segundaDaSemana(validarData(data));
  const alvo = { idTurma: plano.idTurma, idDisciplina: plano.idDisciplina };
  if (bimestre && /^\d+$/.test(bimestre)) {
    const r = await carregarSemanaAuto(cookie, alvo, segunda, [bimestre]);
    if (r.semana.aulas.length > 0) return montarSemana(plano, registros, r.semana, r.idBimestre);
  }
  const ctx = await abrirRegistro(cookie, plano.idTurma);
  const ordem = ordemBimestres(ctx.bimestres, segunda).filter((b) => b !== bimestre);
  const r = await carregarSemanaAuto(cookie, alvo, segunda, ordem);
  return montarSemana(plano, registros, r.semana, r.idBimestre || bimestre || "");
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
 * Registra a aula como dada (ou "outro conteúdo") e lança no Geduc.
 * O registro é gravado ANTES: se o Geduc falhar, a aula fica "não enviada"
 * (dá para reenviar) e o plano não se perde.
 */
export async function enviarAula(
  cpf: string,
  cookie: string,
  plano: Plano,
  b: Record<string, unknown>,
): Promise<{ mensagem: string; conferido: boolean }> {
  const data = validarData(b.data);
  const idBimestre = String(b.idBimestre ?? "");
  if (!/^\d+$/.test(idBimestre)) throw new ErroGeduc("Bimestre inválido.", "validacao");
  const situacao = b.situacao === "outro" ? "outro" : "dada";
  const itemId = situacao === "dada" ? String(b.itemId ?? "") : null;
  if (situacao === "dada" && !plano.itens.some((i) => i.id === itemId)) {
    throw new ErroGeduc("Esse item não está mais no plano. Recarregue a página.", "validacao");
  }
  const habilidade = validarCodigo(b.habilidade);
  if (!habilidade) throw new ErroGeduc("Escolha a habilidade BNCC.", "validacao");
  const utematica = textoAula(b.utematica, "a unidade temática");
  const objcon = textoAula(b.objcon, "o objeto do conhecimento");

  await registrarAula(cpf, plano.id, { data, situacao, itemId, habilidade, utematica, objcon });
  const r = await salvarConteudo(
    cookie,
    { idTurma: plano.idTurma, idDisciplina: plano.idDisciplina, idBimestre },
    segundaDaSemana(data),
    new Map([[data, { codigo: habilidade, utematica, objcon }]]),
  );
  const conferido = r.gravadas > 0 && r.gravadas === r.esperadas;
  if (conferido) await marcarEnviada(cpf, plano.id, data);
  return { mensagem: r.mensagem, conferido };
}
