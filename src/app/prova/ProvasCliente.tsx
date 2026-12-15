"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AlunoDia, ContextoRegistro } from "@/lib/geduc/tipos";
import {
  NOME_TODOS_COMPONENTES,
  TODOS_COMPONENTES,
  formatarNota,
  type AlunoProva,
  type Prova,
  type ProvaAnterior,
  type ResumoProva,
} from "@/lib/prova/tipos";
import { MAX_QUESTOES } from "@/lib/prova/layout";
import { SemSessao, hojeIso, isoParaBR, pedir } from "@/lib/prova/http";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

type Fase = "lista" | "nova";

const ALTERNATIVAS = [
  { n: 4, rotulo: "A a D" },
  { n: 5, rotulo: "A a E" },
  { n: 3, rotulo: "A a C" },
  { n: 2, rotulo: "A e B" },
];

export default function ProvasCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const rotaHub = `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}`;
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const [fase, setFase] = useState<Fase>("lista");
  const [provas, setProvas] = useState<ResumoProva[] | null>(null);
  const [erro, setErro] = useState("");

  // formulário
  const [ctx, setCtx] = useState<ContextoRegistro | null>(null);
  const [titulo, setTitulo] = useState("");
  const [disciplina, setDisciplina] = useState("");
  const [dataIso, setDataIso] = useState(hojeIso);
  const [numQuestoes, setNumQuestoes] = useState(10);
  const [numAlternativas, setNumAlternativas] = useState(4);
  const [valor, setValor] = useState("10");
  // quanto as questões discursivas valem, somadas ("" = prova só objetiva)
  const [valorDisc, setValorDisc] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [semAula, setSemAula] = useState(false);
  // reaproveitar: prova antiga (de qualquer turma) que serve de ponto de partida
  const [anteriores, setAnteriores] = useState<ProvaAnterior[] | null>(null);
  const [base, setBase] = useState<ProvaAnterior | null>(null);
  const idBase = params.get("base") ?? "";

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  useEffect(() => {
    if (!idTurma) {
      router.replace("/turmas");
      return;
    }
    pedir<{ provas: ResumoProva[] }>(`/api/provas?turma=${idTurma}`)
      .then((d) => setProvas(d.provas.filter((p) => p.tipo !== "trabalho")))
      .catch((e) => {
        setProvas([]);
        tratar(e);
      });
  }, [idTurma, router, tratar]);

  // "Usar em outra turma" chega aqui com ?base=<id>: abre direto a prova nova
  const abriuBase = useRef(false);
  useEffect(() => {
    if (!idBase || !idTurma || abriuBase.current) return;
    abriuBase.current = true;
    abrirNova();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idBase, idTurma]);

  function escolherBase(p: ProvaAnterior | null) {
    setBase(p);
    if (!p) return;
    setTitulo(p.titulo);
    setNumQuestoes(p.numQuestoes);
    setNumAlternativas(p.numAlternativas);
    setValor(formatarNota(p.valor));
    setValorDisc(p.valorDiscursiva > 0 ? formatarNota(p.valorDiscursiva) : "");
  }

  async function abrirNova() {
    setErro("");
    setSemAula(false);
    setFase("nova");
    if (anteriores === null) {
      pedir<{ provas: ProvaAnterior[] }>("/api/provas?todas=1")
        .then((d) => {
          setAnteriores(d.provas);
          // veio de "Usar em outra turma": já começa com a prova escolhida
          const p = idBase ? d.provas.find((x) => x.id === idBase) : undefined;
          if (p) escolherBase(p);
        })
        .catch(() => setAnteriores([]));
    }
    if (ctx) return;
    try {
      const c = await pedir<ContextoRegistro>("/api/registro", "POST", { idTurma });
      setCtx(c);
      if (c.disciplinas[0]) setDisciplina(c.disciplinas[0].id);
    } catch (e) {
      tratar(e);
    }
  }

  /** Puxa a lista de alunos pela chamada do dia da prova. */
  async function buscarAlunos(): Promise<AlunoProva[] | null> {
    if (!ctx) return null;
    const dataBR = isoParaBR(dataIso);
    const d = await pedir<{ alunos: AlunoDia[] }>("/api/alunos", "POST", {
      idTurma,
      // "Todos": a lista de alunos da turma é a mesma em qualquer componente
      idDisciplina: disciplina === TODOS_COMPONENTES ? ctx.disciplinas[0]?.id ?? "" : disciplina,
      dtInicio: dataBR,
      dtFim: dataBR,
      bimestres: ctx.bimestres.map((b) => b.id),
    });
    if (d.alunos.length === 0) return null;
    const vistos = new Set<string>();
    return [...d.alunos]
      .sort((a, b) => a.ordem - b.ordem)
      .filter((a) => (vistos.has(a.idAluno) ? false : (vistos.add(a.idAluno), true)))
      .map((a, i) => ({ numero: i + 1, idAluno: a.idAluno, nome: a.nome }));
  }

  async function criar(semLista = false) {
    setErro("");
    if (!titulo.trim()) {
      setErro("Dê um nome para a prova.");
      return;
    }
    try {
      let alunos: AlunoProva[] = [];
      if (!semLista) {
        setOcupado("Buscando a lista de alunos no Geduc…");
        const lista = await buscarAlunos();
        if (!lista) {
          setSemAula(true);
          setOcupado("");
          return;
        }
        alunos = lista;
      }
      // reaproveitando: o gabarito e os assuntos vêm da prova antiga
      let gabarito: string[] = Array(numQuestoes).fill("");
      let assuntos: string[] = [];
      if (base) {
        setOcupado("Copiando o gabarito…");
        const { prova: antiga } = await pedir<{ prova: Prova }>(`/api/provas/${base.id}`);
        gabarito = antiga.gabarito;
        assuntos = antiga.assuntos ?? [];
      }
      setOcupado("Criando a prova…");
      const disc =
        disciplina === TODOS_COMPONENTES
          ? { id: TODOS_COMPONENTES, nome: NOME_TODOS_COMPONENTES }
          : ctx?.disciplinas.find((d) => d.id === disciplina);
      const { id } = await pedir<{ id: string }>("/api/provas", "POST", {
        idTurma,
        nomeTurma,
        idDisciplina: disciplina,
        nomeDisciplina: disc?.nome ?? "",
        titulo: titulo.trim(),
        dataProva: dataIso,
        numQuestoes: base ? base.numQuestoes : numQuestoes,
        numAlternativas: base ? base.numAlternativas : numAlternativas,
        valor: Number(valor.replace(",", ".")),
        valorDiscursiva: Number(valorDisc.replace(",", ".") || 0),
        gabarito,
        assuntos,
        origemId: base?.id ?? null,
        alunos,
      });
      router.replace(`/prova/ver?id=${id}&${sufixo}&aba=gabarito`);
    } catch (e) {
      tratar(e);
      setOcupado("");
    }
  }

  // =================== RENDER ===================

  if (fase === "nova") {
    const trilha = [
      { rotulo: "Turmas", href: "/turmas" },
      { rotulo: nomeTurma, href: rotaHub },
      { rotulo: "Provas", href: `/prova?${sufixo}` },
      { rotulo: "Nova" },
    ];
    if (!ctx && !erro) {
      return (
        <div className="tela">
          <Topo trilha={trilha} />
          <div className="centro">
            <div className="spinner" />
            <p>Abrindo {nomeTurma}…</p>
          </div>
        </div>
      );
    }
    const disc = ctx?.disciplinas ?? [];
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="conteudo conteudo-estreito">
          <h1 className="secao-titulo">Nova prova</h1>
          <p className="secao-sub">Depois você marca o gabarito e imprime os cartões-resposta.</p>

          {erro && <div className="alerta alerta-erro">{erro}</div>}

          {anteriores && anteriores.length > 0 && (
            <div className="campo reaproveitar">
              <label htmlFor="base">Começar de uma prova que você já fez?</label>
              <select
                id="base"
                value={base?.id ?? ""}
                onChange={(e) => escolherBase(anteriores.find((p) => p.id === e.target.value) ?? null)}
              >
                <option value="">Não, começar do zero</option>
                {anteriores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {[p.titulo, p.nomeTurma, isoParaBR(p.dataProva || p.criadoEm.slice(0, 10))].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
              {base && (
                <p className="reaproveitar-nota">
                  Vêm junto: {base.numQuestoes} questões ({ALTERNATIVAS.find((a) => a.n === base.numAlternativas)?.rotulo ?? ""})
                  {base.gabaritoCompleto ? ", o gabarito" : ", o gabarito que já estiver marcado"}
                  {base.temAssuntos ? " e os assuntos" : ""}. A lista de alunos é a desta turma. Depois você compara as
                  turmas no Banco de questões.
                </p>
              )}
            </div>
          )}

          <div className="campo">
            <label htmlFor="titulo">Nome da prova</label>
            <input
              id="titulo"
              value={titulo}
              maxLength={120}
              placeholder="Ex.: Prova 1 — Frações"
              onChange={(e) => setTitulo(e.target.value)}
            />
          </div>

          <div className="campo">
            <label htmlFor="disc">Componente curricular</label>
            <select
              id="disc"
              value={disciplina}
              disabled={disc.length === 0}
              onChange={(e) => setDisciplina(e.target.value)}
            >
              {disc.length === 0 && <option value="">Nenhum componente curricular nesta turma</option>}
              {disc.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
              {disc.length > 1 && <option value={TODOS_COMPONENTES}>Todos os componentes</option>}
            </select>
            {disciplina === TODOS_COMPONENTES && (
              <span className="dica-campo">A nota desta prova vai para todos os seus componentes nesta turma.</span>
            )}
          </div>

          <div className="campo">
            <label htmlFor="data">Dia da prova</label>
            <input
              id="data"
              type="date"
              value={dataIso}
              onChange={(e) => {
                setDataIso(e.target.value);
                setSemAula(false);
              }}
            />
          </div>

          <div className="campos-lado">
            {base ? (
              <div className="campo">
                <label>Questões</label>
                <div className="valor-fixo">{base.numQuestoes}</div>
              </div>
            ) : (
            <div className="campo">
              <label htmlFor="nq">Questões</label>
              <div className="passo-num">
                <button type="button" aria-label="Menos uma questão" onClick={() => setNumQuestoes((n) => Math.max(1, n - 1))}>
                  −
                </button>
                <input
                  id="nq"
                  inputMode="numeric"
                  value={numQuestoes}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/\D/g, ""));
                    setNumQuestoes(Math.max(1, Math.min(MAX_QUESTOES, n || 1)));
                  }}
                />
                <button type="button" aria-label="Mais uma questão" onClick={() => setNumQuestoes((n) => Math.min(MAX_QUESTOES, n + 1))}>
                  +
                </button>
              </div>
            </div>
            )}
            <div className="campo">
              <label htmlFor="valor">Vale (pontos)</label>
              <input id="valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
          </div>

          <div className="campo">
            <label htmlFor="valor-disc">Tem discursivas? Quanto valem somadas (opcional)</label>
            <input
              id="valor-disc"
              inputMode="decimal"
              placeholder="Deixe vazio se a prova é só de marcar"
              value={valorDisc}
              onChange={(e) => setValorDisc(e.target.value.replace(/[^\d,.]/g, ""))}
            />
            {Number(valorDisc.replace(",", ".") || 0) > 0 && (
              <small className="dica-campo">
                As objetivas valem o resto ({formatarNota(Math.max(0, Number(valor.replace(",", ".")) - Number(valorDisc.replace(",", "."))))}).
                O gabarito impresso ganha uma linha de bolinhas para você pintar a soma das discursivas de cada aluno.
              </small>
            )}
          </div>

          {!base && (
          <div className="campo">
            <label>Alternativas</label>
            <div className="segmentos">
              {ALTERNATIVAS.map((a) => (
                <button
                  key={a.n}
                  type="button"
                  aria-pressed={numAlternativas === a.n}
                  data-ativo={numAlternativas === a.n || undefined}
                  onClick={() => setNumAlternativas(a.n)}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>
          </div>
          )}

          {semAula ? (
            <div className="alerta alerta-info">
              Não achei aula desse componente em {isoParaBR(dataIso)} para puxar a lista de alunos. Troque o dia
              (pode ser qualquer dia de aula da turma) ou siga sem lista — os cartões saem em branco e você escolhe o
              aluno na hora de corrigir.
              <button className="btn btn-fantasma" style={{ marginTop: 12 }} disabled={!!ocupado} onClick={() => criar(true)}>
                Criar sem lista de alunos
              </button>
            </div>
          ) : null}

          <button className="btn" onClick={() => criar(false)} disabled={!!ocupado || !ctx || !disciplina}>
            {ocupado || "Criar prova"}
          </button>
        </div>
      </div>
    );
  }

  // ---- lista ----
  const trilha = [{ rotulo: "Turmas", href: "/turmas" }, { rotulo: nomeTurma, href: rotaHub }, { rotulo: "Provas" }];
  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo">
        <div className="cabeca-secao">
          <div>
            <h1 className="secao-titulo">Provas</h1>
            <p className="secao-sub">Gabarito, cartões-resposta e correção pela câmera.</p>
          </div>
          <div className="acoes-notas acoes-provas">
            {provas && provas.length > 0 && (
              <button className="btn btn-fantasma btn-auto" onClick={() => router.push(`/prova/boletim?${sufixo}`)}>
                Boletim da turma
              </button>
            )}
            <button className="btn btn-fantasma btn-auto" onClick={() => router.push(`/prova/banco?${sufixo}`)}>
              Banco de questões
            </button>
            <button className="btn btn-fantasma btn-auto" onClick={() => router.push(`/prova/trabalhos?${sufixo}`)}>
              Trabalhos
            </button>
            <button className="btn btn-ocre btn-auto" onClick={abrirNova}>
              <Icone nome="mais" tamanho={20} traco={2.2} />
              Nova prova
            </button>
          </div>
        </div>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {provas === null ? (
          <div className="centro">
            <div className="spinner" />
          </div>
        ) : provas.length === 0 ? (
          <div className="vazio">
            <span className="vazio-icone">
              <Icone nome="prova" tamanho={34} />
            </span>
            <h2>Nenhuma prova ainda</h2>
            <p>Crie a primeira: você marca o gabarito, imprime um cartão por aluno e corrige apontando a câmera.</p>
            <button className="btn btn-auto" onClick={abrirNova}>
              Criar prova
            </button>
          </div>
        ) : (
          <div className="grade-provas">
            {provas.map((p) => {
              const pct = p.totalAlunos ? Math.round((p.corrigidas / p.totalAlunos) * 100) : 0;
              return (
                <button
                  key={p.id}
                  className="cartao-prova"
                  onClick={() => router.push(`/prova/ver?id=${p.id}&${sufixo}`)}
                >
                  <span className="titulo">{p.titulo}</span>
                  <span className="meta">
                    {[p.nomeDisciplina, isoParaBR(p.dataProva), `${p.numQuestoes} questões`].filter(Boolean).join(" · ")}
                  </span>
                  <span className="rodape">
                    {p.totalAlunos > 0 ? (
                      <span className="barra-mini" title={`${p.corrigidas} de ${p.totalAlunos} corrigidas`}>
                        <span style={{ width: `${pct}%` }} />
                      </span>
                    ) : null}
                    <span className="contagem">
                      {p.totalAlunos > 0 ? `${p.corrigidas}/${p.totalAlunos} corrigidas` : `${p.corrigidas} corrigidas`}
                    </span>
                    {!p.gabaritoCompleto && <span className="tag tag-aviso">sem gabarito</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
