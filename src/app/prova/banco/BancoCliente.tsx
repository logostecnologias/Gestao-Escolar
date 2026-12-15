"use client";

/**
 * BANCO DE QUESTÕES — todas as questões de todas as provas do professor
 * (de todas as turmas), em três vistas:
 *  - Assuntos: quanto os alunos acertam de cada conteúdo (o mais difícil primeiro);
 *  - Questões: cada questão já aplicada, com o acerto; toque abre a análise da prova;
 *  - Turmas: a mesma prova aplicada em turmas diferentes, média lado a lado.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SemSessao, isoParaBR, pedir } from "@/lib/prova/http";
import { formatarNota } from "@/lib/prova/tipos";
import { MEDIA_ESCOLA } from "@/lib/prova/relatorio";
import { chaveAssunto, type BancoQuestoes, type QuestaoBanco } from "@/lib/prova/bancoQuestoes";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

type Vista = "assuntos" | "questoes" | "turmas";
const VISTAS: { chave: Vista; rotulo: string }[] = [
  { chave: "assuntos", rotulo: "Assuntos" },
  { chave: "questoes", rotulo: "Questões" },
  { chave: "turmas", rotulo: "Entre turmas" },
];
const POR_PAGINA = 120;

/** Faixa de cor do acerto: baixo (<50%), médio (<70%), bom. */
function faixa(pct: number | null): string | undefined {
  if (pct === null) return undefined;
  return pct < 50 ? "baixo" : pct < MEDIA_ESCOLA * 10 ? "medio" : "bom";
}

function BarraAcerto({ pct }: { pct: number | null }) {
  return (
    <span className="bq-acerto" data-faixa={faixa(pct)}>
      <span className="bq-trilho" aria-hidden="true">
        <span style={{ width: `${pct ?? 0}%` }} />
      </span>
      <span className="bq-pct">{pct === null ? "sem correção" : `${pct}% acerto`}</span>
    </span>
  );
}

export default function BancoCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const [dados, setDados] = useState<BancoQuestoes | null>(null);
  const [erro, setErro] = useState("");
  const [vista, setVista] = useState<Vista>("assuntos");
  const [disciplina, setDisciplina] = useState("");
  const [assunto, setAssunto] = useState<string | null>(null); // chave
  const [busca, setBusca] = useState("");
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  useEffect(() => {
    pedir<BancoQuestoes>("/api/provas/banco")
      .then(setDados)
      .catch((e) => {
        setDados({ questoes: [], assuntos: [], familias: [], totalProvas: 0, comAssunto: 0 });
        tratar(e);
      });
  }, [tratar]);

  const disciplinas = useMemo(
    () => [...new Set((dados?.questoes ?? []).map((q) => q.nomeDisciplina).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [dados],
  );

  const assuntos = useMemo(
    () => (dados?.assuntos ?? []).filter((a) => !disciplina || a.disciplinas.includes(disciplina)),
    [dados, disciplina],
  );

  const questoes = useMemo(() => {
    const termo = chaveAssunto(busca);
    return (dados?.questoes ?? []).filter(
      (q) =>
        (!disciplina || q.nomeDisciplina === disciplina) &&
        (!assunto || chaveAssunto(q.assunto) === assunto) &&
        (!termo || chaveAssunto(`${q.assunto} ${q.titulo} ${q.nomeTurma}`).includes(termo)),
    );
  }, [dados, disciplina, assunto, busca]);

  const familias = useMemo(
    () => (dados?.familias ?? []).filter((f) => !disciplina || f.nomeDisciplina === disciplina),
    [dados, disciplina],
  );

  function verAssunto(chave: string) {
    setAssunto(chave);
    setBusca("");
    setMostrar(POR_PAGINA);
    setVista("questoes");
  }

  function abrirQuestao(q: QuestaoBanco) {
    router.push(`/prova/ver?id=${q.provaId}&turma=${q.idTurma}&nome=${encodeURIComponent(q.nomeTurma)}&aba=analise`);
  }

  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Avaliações", href: `/avaliacoes?${sufixo}` }, { rotulo: "Provas e gabaritos", href: `/prova?${sufixo}` },
    { rotulo: "Banco de questões" },
  ];

  if (!dados) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="centro">
          <div className="spinner" />
          <p>Juntando as questões de todas as provas…</p>
        </div>
      </div>
    );
  }

  const nomeAssunto = assunto ? dados.assuntos.find((a) => a.chave === assunto)?.assunto ?? "" : "";

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo">
        <h1 className="secao-titulo">Banco de questões</h1>
        <p className="secao-sub">Todas as questões das suas provas, de todas as turmas, com quanto os alunos acertaram.</p>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {dados.totalProvas === 0 ? (
          <div className="vazio">
            <span className="vazio-icone">
              <Icone nome="prova" tamanho={34} />
            </span>
            <h2>Nenhuma prova ainda</h2>
            <p>Cada prova que você criar e corrigir entra aqui sozinha, com o acerto de cada questão.</p>
            <button className="btn btn-auto" onClick={() => router.push(`/prova?${sufixo}`)}>
              Ir para as provas
            </button>
          </div>
        ) : (
          <>
            <div className="resumo-provas">
              <div className="num-prova">
                <b>{dados.totalProvas}</b>
                <span>{dados.totalProvas === 1 ? "prova" : "provas"}</span>
              </div>
              <div className="num-prova">
                <b>{dados.questoes.length}</b>
                <span>questões</span>
              </div>
              <div className="num-prova">
                <b>{dados.assuntos.length}</b>
                <span>assuntos</span>
              </div>
              <div className="num-prova">
                <b>{dados.familias.length}</b>
                <span>reaproveitadas</span>
              </div>
            </div>

            <div className="bq-filtros">
              <div className="segmentos segmentos-mini" role="group" aria-label="Vista">
                {VISTAS.map((v) => (
                  <button
                    key={v.chave}
                    type="button"
                    aria-pressed={vista === v.chave}
                    data-ativo={vista === v.chave || undefined}
                    onClick={() => setVista(v.chave)}
                  >
                    {v.rotulo}
                  </button>
                ))}
              </div>
              {disciplinas.length > 1 && (
                <select aria-label="Componente curricular" value={disciplina} onChange={(e) => setDisciplina(e.target.value)}>
                  <option value="">Todos os componentes</option>
                  {disciplinas.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* ---------------- ASSUNTOS ---------------- */}
            {vista === "assuntos" &&
              (assuntos.length === 0 ? (
                <div className="vazio">
                  <h2>Nenhum assunto marcado</h2>
                  <p>
                    Abra uma prova, vá em Gabarito → <b>Assunto das questões</b> e diga o conteúdo de cada questão. Aqui
                    aparece quanto os alunos acertam de cada assunto, somando todas as provas e turmas.
                  </p>
                </div>
              ) : (
                <>
                  <p className="nota-rodape">Os assuntos com menos acerto aparecem primeiro. Toque para ver as questões.</p>
                  <ul className="bq-lista">
                    {assuntos.map((a) => (
                      <li key={a.chave}>
                        <button type="button" className="bq-item" onClick={() => verAssunto(a.chave)}>
                          <span className="bq-titulo">{a.assunto}</span>
                          <span className="bq-meta">
                            {a.questoes} {a.questoes === 1 ? "questão" : "questões"} · {a.provas}{" "}
                            {a.provas === 1 ? "prova" : "provas"}
                            {disciplinas.length > 1 && a.disciplinas.length > 0 ? ` · ${a.disciplinas.join(", ")}` : ""}
                          </span>
                          <BarraAcerto pct={a.acertoPct} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {dados.comAssunto < dados.questoes.length && (
                    <p className="nota-rodape">
                      {dados.questoes.length - dados.comAssunto} questões ainda sem assunto — marque no gabarito de cada prova.
                    </p>
                  )}
                </>
              ))}

            {/* ---------------- QUESTÕES ---------------- */}
            {vista === "questoes" && (
              <>
                <div className="bq-busca">
                  <input
                    type="search"
                    placeholder="Procurar por assunto, prova ou turma"
                    value={busca}
                    onChange={(e) => {
                      setBusca(e.target.value);
                      setMostrar(POR_PAGINA);
                    }}
                  />
                  {assunto && (
                    <button type="button" className="bq-filtro-ativo" onClick={() => setAssunto(null)}>
                      {nomeAssunto} <span aria-label="tirar filtro">×</span>
                    </button>
                  )}
                </div>
                {questoes.length === 0 ? (
                  <p className="nota-rodape">Nenhuma questão encontrada.</p>
                ) : (
                  <>
                    <ul className="bq-lista">
                      {questoes.slice(0, mostrar).map((q) => (
                        <li key={`${q.provaId}-${q.q}`}>
                          <button type="button" className="bq-item" onClick={() => abrirQuestao(q)}>
                            <span className="bq-titulo">
                              <span className="bq-q">Q{q.q + 1}</span> {q.assunto || <i className="bq-sem">sem assunto</i>}
                            </span>
                            <span className="bq-meta">
                              {[q.titulo, q.nomeTurma, isoParaBR(q.dataProva)].filter(Boolean).join(" · ")}
                              {" · "}
                              {q.gabarito === "*" ? "anulada" : q.gabarito ? `certa: ${q.gabarito}` : "sem gabarito"}
                            </span>
                            <BarraAcerto pct={q.acertoPct} />
                          </button>
                        </li>
                      ))}
                    </ul>
                    {questoes.length > mostrar && (
                      <button type="button" className="btn btn-fantasma" onClick={() => setMostrar((m) => m + POR_PAGINA)}>
                        Mostrar mais ({questoes.length - mostrar})
                      </button>
                    )}
                  </>
                )}
              </>
            )}

            {/* ---------------- ENTRE TURMAS ---------------- */}
            {vista === "turmas" &&
              (familias.length === 0 ? (
                <div className="vazio">
                  <h2>Nenhuma prova reaproveitada</h2>
                  <p>
                    Abra uma prova e toque em <b>Usar esta prova em outra turma</b>. Quando as duas turmas forem corrigidas,
                    a média de cada uma aparece aqui, lado a lado.
                  </p>
                </div>
              ) : (
                <div className="bq-familias">
                  {familias.map((f) => (
                    <section key={f.raiz} className="cartao bq-familia">
                      <h2>{f.titulo}</h2>
                      <p className="bq-meta">
                        {[f.nomeDisciplina, `${f.numQuestoes} questões`, `usada ${f.usos.length} vezes`].filter(Boolean).join(" · ")}
                      </p>
                      <table className="bq-tabela">
                        <thead>
                          <tr>
                            <th>Turma</th>
                            <th>Dia</th>
                            <th>Corrigidos</th>
                            <th>Média</th>
                          </tr>
                        </thead>
                        <tbody>
                          {f.usos.map((u) => (
                            <tr
                              key={u.provaId}
                              onClick={() =>
                                router.push(`/prova/ver?id=${u.provaId}&turma=${u.idTurma}&nome=${encodeURIComponent(u.nomeTurma)}&aba=analise`)
                              }
                            >
                              <td>{u.nomeTurma}</td>
                              <td>{isoParaBR(u.dataProva)}</td>
                              <td>{u.corrigidas}</td>
                              <td data-abaixo={(u.media !== null && u.media < MEDIA_ESCOLA) || undefined}>
                                {u.media === null ? "—" : formatarNota(u.media)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  ))}
                  <p className="nota-rodape">Médias em 10. Toque numa turma para ver a análise da prova dela.</p>
                </div>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
