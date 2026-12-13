"use client";

/**
 * BOLETIM DA TURMA — todas as provas lado a lado, uma linha por aluno, com a
 * média de cada um (em 10) e a média da turma em cada prova. Filtra por
 * disciplina e bimestre (o bimestre vem da data da prova) e baixa planilha.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SemSessao, isoParaBR, pedir } from "@/lib/prova/http";
import { TODOS_COMPONENTES, formatarNota } from "@/lib/prova/tipos";
import {
  MEDIA_ESCOLA,
  abaixoDaMedia,
  gerarCsv,
  mediaDaColuna,
  mediaDoAluno,
  nomeArquivo,
  type Boletim,
  type Celula,
  type ColunaBoletim,
} from "@/lib/prova/relatorio";
import { baixarTexto } from "@/lib/prova/baixar";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

type Bim = "todos" | "1" | "2" | "3" | "4";
const BIMESTRES: { chave: Bim; rotulo: string }[] = [
  { chave: "todos", rotulo: "Ano todo" },
  { chave: "1", rotulo: "1º bim." },
  { chave: "2", rotulo: "2º bim." },
  { chave: "3", rotulo: "3º bim." },
  { chave: "4", rotulo: "4º bim." },
];

function bimDe(c: ColunaBoletim): Bim {
  return c.bimestre ? (String(c.bimestre) as Bim) : "todos";
}

export default function BoletimCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const [dados, setDados] = useState<Boletim | null>(null);
  const [erro, setErro] = useState("");
  const [disciplina, setDisciplina] = useState<string | null>(null);
  const [bimestre, setBimestre] = useState<Bim | null>(null);

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  useEffect(() => {
    if (!/^\d+$/.test(idTurma)) {
      router.replace("/turmas");
      return;
    }
    pedir<Boletim>(`/api/provas/boletim?turma=${idTurma}`)
      .then((d) => {
        setDados(d);
        // começa pela disciplina e bimestre da prova mais recente
        const ultima = d.colunas[d.colunas.length - 1];
        // prova de "Todos os componentes" entra em cada um: começa pelo primeiro componente de verdade
        const real = [...d.colunas].reverse().find((c) => c.idDisciplina !== TODOS_COMPONENTES);
        setDisciplina(ultima ? (ultima.idDisciplina === TODOS_COMPONENTES && real ? real.idDisciplina : ultima.idDisciplina) : "");
        setBimestre(ultima ? bimDe(ultima) : "todos");
      })
      .catch((e) => {
        setDados({ colunas: [], linhas: [] });
        tratar(e);
      });
  }, [idTurma, router, tratar]);

  /** Disciplinas que têm prova, na ordem em que aparecem. */
  const disciplinas = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of dados?.colunas ?? []) if (!m.has(c.idDisciplina)) m.set(c.idDisciplina, c.nomeDisciplina || "Sem componente");
    // "Todos os componentes" não vira filtro próprio (aparece dentro de cada um), a não ser que seja o único
    if (m.size > 1) m.delete(TODOS_COMPONENTES);
    return [...m].map(([id, nome]) => ({ id, nome }));
  }, [dados]);

  const daDisciplina = useMemo(
    () => (dados?.colunas ?? []).filter((c) => disciplina === null || doComponente(c, disciplina)),
    [dados, disciplina],
  );
  const colunas = useMemo(
    () => daDisciplina.filter((c) => !bimestre || bimestre === "todos" || bimDe(c) === bimestre),
    [daDisciplina, bimestre],
  );
  /** Só quem estava em pelo menos uma das provas mostradas. */
  const linhas = useMemo(
    () => (dados?.linhas ?? []).filter((l) => colunas.some((c) => l.celulas[c.id] !== "fora")),
    [dados, colunas],
  );
  const medias = useMemo(() => new Map(linhas.map((l) => [l.chave, mediaDoAluno(l, colunas)])), [linhas, colunas]);
  const abaixo = [...medias.values()].filter((m) => m.media !== null && abaixoDaMedia(m.media, 10)).length;
  const semNota = [...medias.values()].filter((m) => m.media === null).length;

  function trocarDisciplina(id: string) {
    setDisciplina(id);
    // mantém o bimestre se ele tiver prova nessa disciplina; se não, o da mais recente
    const cols = (dados?.colunas ?? []).filter((c) => doComponente(c, id));
    if (bimestre !== "todos" && !cols.some((c) => bimDe(c) === bimestre)) {
      const ultima = cols[cols.length - 1];
      setBimestre(ultima ? bimDe(ultima) : "todos");
    }
  }

  function exportar() {
    try {
      const cab = [
        "Aluno",
        ...colunas.map((c) => `${c.titulo}${c.dataProva ? ` (${isoParaBR(c.dataProva).slice(0, 5)})` : ""} - vale ${formatarNota(c.valor)}`),
        "Média (em 10)",
        "Provas feitas",
        "Sem cartão",
      ];
      const corpo = linhas.map((l) => {
        const m = medias.get(l.chave)!;
        return [
          l.nome,
          ...colunas.map((c) => {
            const v = l.celulas[c.id];
            if (typeof v === "number") {
              if (l.parciais?.[c.id]) return `${formatarNota(v)} (sem discursiva)`;
              if (l.ajustadas?.[c.id]) return `${formatarNota(v)} (ajustada)`;
              return v;
            }
            return v === "falta" ? "sem cartão" : "";
          }),
          m.media,
          m.feitas,
          m.faltas,
        ];
      });
      const rodape = ["Média da turma", ...colunas.map((c) => mediaDaColuna(linhas, c)), "", "", ""];
      const nomeDisc = disciplinas.find((d) => d.id === disciplina)?.nome ?? "";
      const nomeBim = BIMESTRES.find((b) => b.chave === bimestre)?.rotulo ?? "";
      baixarTexto(`${nomeArquivo(`Boletim ${nomeTurma} ${nomeDisc} ${nomeBim}`)}.csv`, gerarCsv([cab, ...corpo, rodape]));
    } catch {
      setErro("Não consegui gerar a planilha. Tente de novo.");
    }
  }

  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Provas", href: `/prova?${sufixo}` },
    { rotulo: "Boletim" },
  ];

  if (!dados) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="centro">
          <div className="spinner" />
          <p>Montando o boletim…</p>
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
            <h1 className="secao-titulo">Boletim da turma</h1>
            <p className="secao-sub">Todas as provas corrigidas lado a lado. A média de cada aluno é em 10.</p>
          </div>
          {colunas.length > 0 && linhas.length > 0 && (
            <button className="btn btn-fantasma btn-auto" onClick={exportar}>
              Baixar planilha
            </button>
          )}
        </div>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {dados.colunas.length === 0 ? (
          !erro && (
            <div className="vazio">
              <span className="vazio-icone">
                <Icone nome="prova" tamanho={34} />
              </span>
              <h2>Nenhuma prova nesta turma</h2>
              <p>O boletim aparece quando houver provas corrigidas.</p>
              <button className="btn btn-auto" onClick={() => router.push(`/prova?${sufixo}`)}>
                Ver provas
              </button>
            </div>
          )
        ) : (
          <>
            {disciplinas.length > 1 && (
              <div className="campo">
                <label>Componente curricular</label>
                <div className="segmentos segmentos-solto">
                  {disciplinas.map((d) => (
                    <button
                      key={d.id || "sem"}
                      type="button"
                      aria-pressed={disciplina === d.id}
                      data-ativo={disciplina === d.id || undefined}
                      onClick={() => trocarDisciplina(d.id)}
                    >
                      {d.nome}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="campo">
              <label>Bimestre</label>
              <div className="segmentos segmentos-solto">
                {BIMESTRES.map((b) => {
                  const n = b.chave === "todos" ? daDisciplina.length : daDisciplina.filter((c) => bimDe(c) === b.chave).length;
                  return (
                    <button
                      key={b.chave}
                      type="button"
                      aria-pressed={bimestre === b.chave}
                      data-ativo={bimestre === b.chave || undefined}
                      disabled={n === 0}
                      onClick={() => setBimestre(b.chave)}
                    >
                      {b.rotulo}
                      <small>
                        {n} {n === 1 ? "prova" : "provas"}
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>

            {colunas.length === 0 ? (
              <div className="alerta alerta-info">Nenhuma prova neste bimestre.</div>
            ) : (
              <>
                <div className="resumo-provas">
                  <div className="num-prova">
                    <b>{colunas.length}</b>
                    <span>{colunas.length === 1 ? "prova" : "provas"}</span>
                  </div>
                  <div className="num-prova">
                    <b>{linhas.length}</b>
                    <span>alunos</span>
                  </div>
                  <div className="num-prova" data-alerta={abaixo > 0 || undefined}>
                    <b>{abaixo}</b>
                    <span>com média abaixo de {formatarNota(MEDIA_ESCOLA)}</span>
                  </div>
                  <div className="num-prova">
                    <b>{semNota}</b>
                    <span>sem nenhuma nota</span>
                  </div>
                </div>

                <div className="boletim-rolagem" tabIndex={0} aria-label="Tabela do boletim (role para os lados)">
                  <table className="boletim">
                    <thead>
                      <tr>
                        <th scope="col" className="b-aluno">
                          Aluno
                        </th>
                        {colunas.map((c) => (
                          <th scope="col" key={c.id} className="b-prova">
                            <button
                              type="button"
                              className="b-titulo"
                              title={`Abrir ${c.titulo}`}
                              onClick={() => router.push(`/prova/ver?id=${c.id}&${sufixo}&aba=notas`)}
                            >
                              {c.titulo}
                            </button>
                            <span className="b-meta">
                              {[isoParaBR(c.dataProva).slice(0, 5), `vale ${formatarNota(c.valor)}`].filter(Boolean).join(" · ")}
                            </span>
                            {disciplina === null && <span className="b-meta">{c.nomeDisciplina}</span>}
                            {!c.gabaritoCompleto && <span className="tag tag-aviso">gabarito incompleto</span>}
                          </th>
                        ))}
                        <th scope="col" className="b-media">
                          Média
                          <span className="b-meta">em 10</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((l) => {
                        const m = medias.get(l.chave)!;
                        return (
                          <tr key={l.chave}>
                            <th scope="row" className="b-aluno">
                              {l.nome}
                            </th>
                            {colunas.map((c) => (
                              <CelulaNota
                                key={c.id}
                                v={l.celulas[c.id]}
                                valor={c.valor}
                                parcial={!!l.parciais?.[c.id]}
                                ajustada={!!l.ajustadas?.[c.id]}
                              />
                            ))}
                            <td className="b-media" data-baixa={(m.media !== null && abaixoDaMedia(m.media, 10)) || undefined}>
                              {m.media === null ? "—" : formatarNota(m.media)}
                              {m.faltas > 0 && (
                                <span className="b-faltas" title={`${m.faltas} ${m.faltas === 1 ? "prova" : "provas"} sem cartão`}>
                                  {m.feitas}/{m.feitas + m.faltas}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" className="b-aluno">
                          Média da turma
                        </th>
                        {colunas.map((c) => {
                          const v = mediaDaColuna(linhas, c);
                          return <td key={c.id}>{v === null ? "—" : formatarNota(v)}</td>;
                        })}
                        <td className="b-media" />
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <ul className="nota-rodape legenda-boletim">
                  <li>
                    <b>—</b> sem cartão corrigido
                  </li>
                  <li>
                    <b>·</b> não estava na lista daquela prova
                  </li>
                  {linhas.some((l) => l.parciais && Object.keys(l.parciais).length > 0) && (
                    <li>
                      <b>*</b> falta lançar a nota das discursivas (mostra só as objetivas)
                    </li>
                  )}
                  {linhas.some((l) => l.ajustadas && Object.keys(l.ajustadas).length > 0) && (
                    <li>
                      <b className="b-ajustada-leg">7,0</b> nota ajustada por você ao enviar ao Geduc (ponto extra, segunda
                      chamada…)
                    </li>
                  )}
                  <li>Em vermelho: abaixo da média ({formatarNota(MEDIA_ESCOLA)} em 10)</li>
                  <li>
                    A média de cada aluno conta só as provas que ele fez; o “1/2” embaixo dela mostra quantas fez. O
                    bimestre vem da data da prova.
                  </li>
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** A prova entra no filtro do componente (as de "Todos os componentes" entram em todos). */
function doComponente(c: { idDisciplina: string }, id: string): boolean {
  return c.idDisciplina === id || c.idDisciplina === TODOS_COMPONENTES;
}

function CelulaNota({
  v,
  valor,
  parcial,
  ajustada,
}: {
  v: Celula | undefined;
  valor: number;
  parcial?: boolean;
  ajustada?: boolean;
}) {
  if (typeof v === "number") {
    if (ajustada) {
      return (
        <td className="b-ajustada" data-baixa={abaixoDaMedia(Math.min(v, valor), valor) || undefined} title="Nota ajustada por você ao enviar ao Geduc">
          {formatarNota(v)}
        </td>
      );
    }
    if (parcial) {
      return (
        <td className="b-parcial" title="Falta lançar a nota das discursivas">
          {formatarNota(v)}*
        </td>
      );
    }
    return <td data-baixa={abaixoDaMedia(v, valor) || undefined}>{formatarNota(v)}</td>;
  }
  if (v === "falta") {
    return (
      <td className="b-vazia" title="Sem cartão corrigido">
        —
      </td>
    );
  }
  return (
    <td className="b-fora" title="Não estava na lista desta prova">
      ·
    </td>
  );
}
