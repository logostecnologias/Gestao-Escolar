import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, respostaErro } from "@/lib/api";
import { ErroGeduc } from "@/lib/geduc/tipos";
import { abrirRegistro } from "@/lib/geduc/cliente";
import { buscarPlano, criarPlano, listarPlanos, validarData } from "@/lib/planos/banco";
import { itensDoLivro, livroPorId, livrosPara } from "@/lib/planos/livros";
import { anoDaTurma, novoIdItem, progresso, type ItemPlano } from "@/lib/planos/tipos";

export const runtime = "nodejs";

const ID = /^\d+$/;

/**
 * GET /api/planos?turma=123&nome=Turma%2091
 * Componentes da turma (do Geduc) com o plano de cada um (se houver), os
 * livros que servem e os planos do professor em outras turmas (para copiar).
 */
export async function GET(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const idTurma = req.nextUrl.searchParams.get("turma") ?? "";
    const nomeTurma = req.nextUrl.searchParams.get("nome") ?? "";
    if (!ID.test(idTurma)) throw new ErroGeduc("Turma inválida.", "validacao");
    const [registro, planos] = await Promise.all([abrirRegistro(s.geduc, idTurma), listarPlanos(s.cpf, null)]);
    const ano = anoDaTurma(nomeTurma);
    const componentes = registro.disciplinas.map((d) => {
      const p = planos.find((x) => x.idTurma === idTurma && x.idDisciplina === d.id);
      return {
        id: d.id,
        nome: d.nome,
        livros: livrosPara(ano, d.nome).map((l) => ({ id: l.id, titulo: l.titulo, editora: l.editora })),
        plano: p ? { id: p.id, itens: p.itens.length, ...progresso(p.itens, p.aulas) } : null,
      };
    });
    const copiaveis = planos
      .filter((p) => p.itens.length > 0)
      .map((p) => ({ id: p.id, nomeTurma: p.nomeTurma, nomeDisciplina: p.nomeDisciplina, itens: p.itens.length, idTurma: p.idTurma, idDisciplina: p.idDisciplina }));
    return NextResponse.json({ anoEscolar: ano, componentes, copiaveis });
  } catch (e) {
    return respostaErro(e);
  }
}

/**
 * POST /api/planos — cria o plano de um componente.
 * { idTurma, nomeTurma, idDisciplina, nomeDisciplina, modo: "livro"|"copia"|"vazio", livro?, copiaDe?, inicio? }
 */
export async function POST(req: NextRequest) {
  try {
    const s = await exigirSessao();
    const b = await req.json();
    const idTurma = String(b.idTurma ?? "");
    const idDisciplina = String(b.idDisciplina ?? "");
    if (!ID.test(idTurma) || !ID.test(idDisciplina)) throw new ErroGeduc("Turma ou componente inválido.", "validacao");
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

    const id = await criarPlano(s.cpf, { idTurma, nomeTurma, idDisciplina, nomeDisciplina, anoEscolar, livro, itens, inicio });
    return NextResponse.json({ id });
  } catch (e) {
    return respostaErro(e);
  }
}
