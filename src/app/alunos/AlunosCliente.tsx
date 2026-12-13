"use client";

/**
 * ALUNOS DA TURMA — um por linha, com o que o SIEG sabe de cada um (faltas,
 * média, anotações) e os sinais de atenção. Toque abre a ficha do aluno,
 * onde se escrevem as anotações. Embaixo, as últimas anotações da turma.
 *
 * O filtro "Em atenção" (antes um módulo à parte) mostra só quem precisa de
 * um olhar mais de perto — os graves primeiro — e as regras de cada sinal.
 * Serve para a busca ativa, para chamar o responsável e para o conselho.
 */
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { isoParaBR } from "@/lib/prova/http";
import { MEDIA_ESCOLA, normalizarNome } from "@/lib/prova/relatorio";
import {
  DIAS_OCORRENCIAS,
  DIAS_PARA_CORRIGIR,
  FREQUENCIA_MINIMA,
  LIMITE_FALTAS_SEGUIDAS,
  LIMITE_OCORRENCIAS,
  LIMITE_SEM_CARTAO,
  MEDIA_GRAVE,
  MIN_AULAS_FREQUENCIA,
  TIPOS_ANOTACAO,
  ordenarPorAtencao,
} from "@/lib/turma/resumo";
import { buscarListaGeduc, juntarComGeduc, linkFicha, useResumoTurma } from "@/lib/turma/cliente";
import { Sinais, resumoCurto } from "@/components/turma/Sinais";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

export default function AlunosCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";

  const { dados, erro } = useResumoTurma(idTurma);
  const [geduc, setGeduc] = useState<{ idAluno: string; nome: string }[] | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "atencao">(params.get("filtro") === "atencao" ? "atencao" : "todos");

  // a lista do Geduc completa a turma (quem ainda não tem nada no SIEG)
  useEffect(() => {
    if (!/^\d+$/.test(idTurma)) return;
    buscarListaGeduc(idTurma)
      .then(setGeduc)
      .catch(() => setGeduc([]));
  }, [idTurma]);

  const alunos = useMemo(() => (dados ? juntarComGeduc(dados.alunos, geduc ?? []) : []), [dados, geduc]);
  const atencao = useMemo(() => ordenarPorAtencao(alunos), [alunos]);
  const graves = atencao.filter((a) => a.sinais.some((s) => s.grave)).length;
  const filtrados = useMemo(() => {
    const base = filtro === "atencao" ? atencao : alunos;
    const t = normalizarNome(busca);
    return t ? base.filter((a) => normalizarNome(a.nome).includes(t)) : base;
  }, [alunos, atencao, filtro, busca]);

  function trocarFiltro(f: "todos" | "atencao") {
    setFiltro(f);
    // guarda na URL: voltar da ficha do aluno cai no mesmo filtro
    const q = new URLSearchParams(params.toString());
    if (f === "atencao") q.set("filtro", "atencao");
    else q.delete("filtro");
    router.replace(`/alunos?${q}`, { scroll: false });
  }
  const ultimas = useMemo(
    () =>
      alunos
        .flatMap((a) => a.anotacoes.map((n) => ({ n, a })))
        .sort((x, y) => y.n.data.localeCompare(x.n.data) || y.n.criadoEm.localeCompare(x.n.criadoEm))
        .slice(0, 6),
    [alunos],
  );

  const trilha = [{ rotulo: "Turmas", href: "/turmas" }, { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` }, { rotulo: "Alunos" }];

  if (!dados) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="centro">
          <div className="spinner" />
          <p>Abrindo os alunos de {nomeTurma}…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo">
        <div className="cabeca-secao">
          <div>
            <h1 className="secao-titulo">Alunos</h1>
            <p className="secao-sub">Anotações, faltas e notas de cada aluno. Toque no nome para abrir a ficha.</p>
          </div>
        </div>

        {erro && <div className="alerta alerta-erro">{erro}</div>}
        {dados.avisos.map((a) => (
          <div key={a} className="alerta alerta-info">
            {a}
          </div>
        ))}

        {alunos.length === 0 ? (
          geduc === null ? (
            <div className="centro">
              <div className="spinner" />
              <p>Buscando a lista de alunos no Geduc…</p>
            </div>
          ) : (
            <div className="vazio">
              <span className="vazio-icone">
                <Icone nome="alunos" tamanho={34} />
              </span>
              <h2>Ainda não conheço os alunos desta turma</h2>
              <p>
                A lista aparece depois da primeira chamada ou prova feita aqui no SIEG (o Geduc não tem aula desta turma
                na semana atual para eu puxar a lista).
              </p>
            </div>
          )
        ) : (
          <>
            <div className="segmentos al-filtro" role="group" aria-label="Quais alunos mostrar">
              <button
                type="button"
                aria-pressed={filtro === "todos"}
                data-ativo={filtro === "todos" || undefined}
                onClick={() => trocarFiltro("todos")}
              >
                Todos
                <small>{alunos.length}</small>
              </button>
              <button
                type="button"
                aria-pressed={filtro === "atencao"}
                data-ativo={filtro === "atencao" || undefined}
                onClick={() => trocarFiltro("atencao")}
              >
                Em atenção
                <small>
                  {atencao.length}
                  {graves > 0 ? ` · ${graves} ${graves === 1 ? "urgente" : "urgentes"}` : ""}
                </small>
              </button>
            </div>

            <div className="al-busca">
              <input
                type="search"
                className="entrada"
                placeholder={`Procurar entre ${alunos.length} alunos`}
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>

            <ul className="al-lista">
              {filtrados.map((a) => (
                <li key={a.chave}>
                  <button
                    type="button"
                    className="al-item"
                    data-grave={(filtro === "atencao" && a.sinais.some((s) => s.grave)) || undefined}
                    onClick={() => router.push(linkFicha(idTurma, nomeTurma, a))}
                  >
                    <span className="al-nome">
                      {a.nome}
                      {a.transferido && <span className="sinal sinal-neutro">transferência externa</span>}
                      {a.sinais.length > 0 && (
                        <span className="al-ponto" data-grave={a.sinais.some((s) => s.grave) || undefined} aria-label="em atenção" />
                      )}
                    </span>
                    <span className="al-meta">{resumoCurto(a)}</span>
                    <Sinais sinais={a.sinais} />
                  </button>
                </li>
              ))}
            </ul>
            {filtrados.length === 0 &&
              (busca.trim() ? (
                <p className="nota-rodape">Nenhum aluno com esse nome.</p>
              ) : (
                <div className="vazio">
                  <span className="vazio-icone">
                    <Icone nome="atencao" tamanho={34} />
                  </span>
                  <h2>Nenhum aluno em atenção</h2>
                  <p>Ninguém acendeu nenhum dos sinais abaixo. Bom sinal!</p>
                </div>
              ))}

            {filtro === "atencao" && (
              <details className="cartao at-regras">
                <summary>Como o SIEG escolhe quem está em atenção</summary>
                <ul>
                  <li>
                    <b className="sinal" data-grave>urgente</b> Faltou as últimas {LIMITE_FALTAS_SEGUIDAS} aulas seguidas (ou
                    mais).
                  </li>
                  <li>
                    <b className="sinal" data-grave>urgente</b> Frequência abaixo de {FREQUENCIA_MINIMA}%, depois de pelo menos{" "}
                    {MIN_AULAS_FREQUENCIA} aulas registradas. Falta justificada conta como presença.
                  </li>
                  <li>
                    <b className="sinal">acompanhar</b> Média abaixo de {MEDIA_ESCOLA} nas provas corrigidas (urgente se abaixo
                    de {MEDIA_GRAVE}).
                  </li>
                  <li>
                    <b className="sinal">acompanhar</b> Sem nota em {LIMITE_SEM_CARTAO} provas ou mais (provas com mais de{" "}
                    {DIAS_PARA_CORRIGIR} dias).
                  </li>
                  <li>
                    <b className="sinal">acompanhar</b> {LIMITE_OCORRENCIAS} ocorrências ou mais nos últimos {DIAS_OCORRENCIAS}{" "}
                    dias.
                  </li>
                </ul>
              </details>
            )}

            {filtro === "todos" && ultimas.length > 0 && (
              <section className="al-ultimas">
                <h2>Últimas anotações</h2>
                <ul>
                  {ultimas.map(({ n, a }) => (
                    <li key={n.id}>
                      <button type="button" onClick={() => router.push(linkFicha(idTurma, nomeTurma, a))}>
                        <span className="an-tipo" data-tipo={n.tipo}>
                          {TIPOS_ANOTACAO.find((t) => t.chave === n.tipo)?.rotulo}
                        </span>
                        <b>{a.nome}</b>
                        <span className="al-meta">{isoParaBR(n.data)}</span>
                        <span className="al-texto">{n.texto}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <p className="nota-rodape al-fonte">
              Faltas e notas contam só o que foi feito aqui no SIEG: {dados.fontes.chamadas}{" "}
              {dados.fontes.chamadas === 1 ? "chamada" : "chamadas"} e {dados.fontes.provas}{" "}
              {dados.fontes.provas === 1 ? "prova" : "provas"}. As anotações são suas: não vão para o Geduc.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
