import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { abrirRegistro } from "@/lib/geduc/cliente";
import { buscarPlano, criarPlano, listarPlanos, validarData } from "@/lib/planos/banco";
import { agruparDisciplinas, itensDoLivro, livroPorId, livrosPara } from "@/lib/planos/livros";
import { CAMPOS_ESCOLA, anoDaTurma, novoIdItem, progresso, type DocumentoPlano, type ItemPlano } from "@/lib/planos/tipos";

export const runtime = "nodejs";

const ID = /^\d+$/;
const IDS = /^\d+(,\d+)*$/;

/**
 * GET /api/planos?turma=123&nome=Turma%2091
 * Disciplinas da turma (componentes do Geduc agrupados: Português é uma só)
 * com o plano de cada uma, os livros que servem e os planos do professor em
 * outras turmas (para copiar). `antigos`: planos desta turma feitos antes do
 * agrupamento (um componente só) — a tela oferece apagar.
 */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const idTurma = req.nextUrl.searchParams.get("turma") ?? "";
    const nomeTurma = req.nextUrl.searchParams.get("nome") ?? "";
    if (!ID.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
    const [registro, planos] = await Promise.all([abrirRegistro(s.geduc, idTurma), listarPlanos(s.cpf, null)]);
    const ano = anoDaTurma(nomeTurma);
    const grupos = agruparDisciplinas(registro.disciplinas);
    const disciplinas = grupos.map((g) => {
      const p = planos.find((x) => x.idTurma === idTurma && x.idDisciplina === g.chave);
      return {
        id: g.chave,
        nome: g.nome,
        componentes: g.componentes.map((c) => c.nome),
        livros: livrosPara(ano, g.nome).map((l) => ({ id: l.id, titulo: l.titulo, editora: l.editora })),
        plano: p ? { id: p.id, itens: p.itens.length, ...progresso(p.itens, p.aulas) } : null,
      };
    });
    const antigos = planos
      .filter((p) => p.idTurma === idTurma && !grupos.some((g) => g.chave === p.idDisciplina))
      .map((p) => ({ id: p.id, nomeDisciplina: p.nomeDisciplina }));
    const copiaveis = planos
      .filter((p) => p.itens.length > 0)
      .map((p) => ({ id: p.id, nomeTurma: p.nomeTurma, nomeDisciplina: p.nomeDisciplina, itens: p.itens.length, idTurma: p.idTurma, idDisciplina: p.idDisciplina }));
    return NextResponse.json({ anoEscolar: ano, disciplinas, copiaveis, antigos });
  } catch (e) {
    return respostaErro(e);
  }
}

/**
 * POST /api/planos — cria o plano de uma disciplina.
 * { idTurma, nomeTurma, idDisciplina ("308971,308972"), nomeDisciplina, modo: "livro"|"copia"|"vazio", livro?, copiaDe?, inicio? }
 */
export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const b = await req.json();
    const idTurma = String(b.idTurma ?? "");
    const idDisciplina = String(b.idDisciplina ?? "");
    if (!ID.test(idTurma) || !IDS.test(idDisciplina)) throw new ErroGeduc("Turma ou disciplina inválida.", "validacao");
    const nomeTurma = String(b.nomeTurma ?? "").slice(0, 80);
    const nomeDisciplina = String(b.nomeDisciplina ?? "").slice(0, 120);
    const inicio = b.inicio ? validarData(b.inicio) : new Date().toISOString().slice(0, 10);
    const anoEscolar = anoDaTurma(nomeTurma);

    let itens: ItemPlano[] = [];
    let livro: string | null = null;
    if (b.modo === "livro") {
      const l = livroPorId(String(b.livro ?? ""));
      if (!l) throw new ErroGeduc("Livro não encontrado.", "validacao");
      itens = itensDoLivro(l, nomeDisciplina, novoIdItem);
      livro = l.id;
    } else if (b.modo === "copia") {
      const { plano } = await buscarPlano(s.cpf, String(b.copiaDe ?? ""));
      // ids novos: as aulas dadas da outra turma não contam aqui
      itens = plano.itens.map((it) => ({ ...it, id: novoIdItem() }));
      livro = plano.livro;
    } else if (b.modo !== "vazio") {
      throw new ErroGeduc("Escolha como começar o plano.", "validacao");
    }

    // escola/professor: reaproveita do último plano que já tem
    const outros = await listarPlanos(s.cpf, null);
    const comEscola = [...outros].reverse().find((p) => p.documento?.escola);
    const documento: DocumentoPlano = {};
    if (comEscola) for (const k of CAMPOS_ESCOLA) if (comEscola.documento[k]) documento[k] = comEscola.documento[k];

    const id = await criarPlano(s.cpf, { idTurma, nomeTurma, idDisciplina, nomeDisciplina, anoEscolar, livro, itens, inicio, documento });
    return NextResponse.json({ id });
  } catch (e) {
    return respostaErro(e);
  }
}
