"use client";

/**
 * ALUNOS DA TURMA — um por linha, com o que o SIEG sabe de cada um (faltas,
 * média, anotações) e os sinais de atenção. Toque abre a ficha do aluno,
 * onde se escrevem as anotações. Embaixo, as últimas anotações da turma.
 */
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { isoParaBR } from "@/lib/prova/http";
import { normalizarNome } from "@/lib/prova/relatorio";
import { TIPOS_ANOTACAO, ordenarPorAtencao } from "@/lib/turma/resumo";
import { buscarListaGeduc, juntarComGeduc, linkFicha, useResumoTurma } from "@/lib/turma/cliente";
import { Sinais, resumoCurto } from "@/components/turma/Sinais";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

export default function AlunosCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const { dados, erro } = useResumoTurma(idTurma);
  const [geduc, setGeduc] = useState<{ idAluno: string; nome: string }[] | null>(null);
  const [busca, setBusca] = useState("");

  // a lista do Geduc completa a turma (quem ainda não tem nada no SIEG)
  useEffect(() => {
    if (!/^\d+$/.test(idTurma)) return;
    buscarListaGeduc(idTurma)
      .then(setGeduc)
      .catch(() => setGeduc([]));
  }, [idTurma]);

  const alunos = useMemo(() => (dados ? juntarComGeduc(dados.alunos, geduc ?? []) : []), [dados, geduc]);
  const filtrados = useMemo(() => {
    const t = normalizarNome(busca);
    return t ? alunos.filter((a) => normalizarNome(a.nome).includes(t)) : alunos;
  }, [alunos, busca]);
  const emAtencao = useMemo(() => ordenarPorAtencao(alunos).length, [alunos]);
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
          <button className="btn btn-ocre btn-auto" onClick={() => router.push(`/alunos/atencao?${sufixo}`)}>
            <Icone nome="atencao" tamanho={20} traco={2} />
            Em atenção{emAtencao > 0 ? ` (${emAtencao})` : ""}
          </button>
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
                  <button type="button" className="al-item" onClick={() => router.push(linkFicha(idTurma, nomeTurma, a))}>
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
            {filtrados.length === 0 && <p className="nota-rodape">Nenhum aluno com esse nome.</p>}

            {ultimas.length > 0 && (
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
