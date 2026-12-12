"use client";

/**
 * FICHA DO ALUNO — tudo que o professor registrou dele no SIEG:
 *  - anotações e ocorrências (escreve aqui; ficam só com o professor);
 *  - frequência pelas chamadas feitas no SIEG, com a lista de faltas;
 *  - notas das provas corrigidas no SIEG e a média de cada disciplina;
 *  - os sinais de atenção no topo.
 */
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { hojeIso, isoParaBR, pedir } from "@/lib/prova/http";
import { formatarNota } from "@/lib/prova/tipos";
import { MEDIA_ESCOLA, abaixoDaMedia } from "@/lib/prova/relatorio";
import { TIPOS_ANOTACAO, type Anotacao, type TipoAnotacao } from "@/lib/turma/resumo";
import { alunoVazio, useResumoTurma, type ResumoTurma } from "@/lib/turma/cliente";
import { Sinais } from "@/components/turma/Sinais";
import { Topo } from "@/components/Topo";

const MAX_TEXTO = 2000;
const FALTAS_VISIVEIS = 12;

export default function FichaCliente() {
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const chave = params.get("aluno") ?? "";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const { dados, setDados, erro, setErro, tratar } = useResumoTurma(idTurma);
  const aluno = useMemo(() => {
    const achado = dados?.alunos.find((a) => a.chave === chave);
    return achado ?? alunoVazio(params.get("id") ?? "", params.get("n") ?? "Aluno");
  }, [dados, chave, params]);

  // nova anotação
  const [tipo, setTipo] = useState<TipoAnotacao>("observacao");
  const [texto, setTexto] = useState("");
  const [data, setData] = useState(hojeIso);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [todasFaltas, setTodasFaltas] = useState(false);

  function trocarAnotacoes(f: (lista: Anotacao[]) => Anotacao[]) {
    setDados((d) => {
      if (!d) return d;
      const existe = d.alunos.some((a) => a.chave === aluno.chave);
      const alunos = existe
        ? d.alunos.map((a) => (a.chave === aluno.chave ? { ...a, anotacoes: f(a.anotacoes) } : a))
        : [...d.alunos, { ...aluno, anotacoes: f(aluno.anotacoes) }];
      return { ...d, alunos };
    });
  }

  async function salvar() {
    setErro("");
    if (!texto.trim()) {
      setErro("Escreva a anotação.");
      return;
    }
    setSalvando(true);
    try {
      const { anotacao } = await pedir<{ anotacao: Anotacao }>("/api/anotacoes", "POST", {
        idTurma,
        nomeTurma,
        idAluno: aluno.idAluno,
        nomeAluno: aluno.nome,
        tipo,
        texto: texto.trim(),
        data,
      });
      trocarAnotacoes((l) => [anotacao, ...l].sort((x, y) => y.data.localeCompare(x.data) || y.criadoEm.localeCompare(x.criadoEm)));
      setTexto("");
      setAviso("Anotação salva.");
      recontar();
      setTimeout(() => setAviso(""), 2600);
    } catch (e) {
      tratar(e);
    } finally {
      setSalvando(false);
    }
  }

  /** Busca o resumo de novo, para os sinais (ocorrências) refletirem a mudança. */
  function recontar() {
    pedir<ResumoTurma>(`/api/turma/resumo?turma=${idTurma}`)
      .then(setDados)
      .catch(() => {
        /* fica a lista já atualizada na tela */
      });
  }

  async function apagar(n: Anotacao) {
    if (!confirm("Apagar esta anotação?")) return;
    try {
      await pedir(`/api/anotacoes?id=${n.id}`, "DELETE");
      trocarAnotacoes((l) => l.filter((x) => x.id !== n.id));
      recontar();
    } catch (e) {
      tratar(e);
    }
  }

  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Alunos", href: `/alunos?${sufixo}` },
    { rotulo: aluno.nome },
  ];

  if (!dados) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="centro">
          <div className="spinner" />
        </div>
      </div>
    );
  }

  const faltas = todasFaltas ? aluno.listaFaltas : aluno.listaFaltas.slice(0, FALTAS_VISIVEIS);

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo conteudo-estreito">
        <h1 className="secao-titulo">{aluno.nome}</h1>
        <div className="ficha-sinais">
          <Sinais sinais={aluno.sinais} />
        </div>

        {aviso && (
          <div className="toast" role="status">
            {aviso}
          </div>
        )}
        {dados.avisos.map((a) => (
          <div key={a} className="alerta alerta-info">
            {a}
          </div>
        ))}

        {/* ---------------- ANOTAÇÕES ---------------- */}
        <section className="cartao ficha-bloco">
          <h2>Anotações</h2>
          <div className="segmentos an-tipos" role="group" aria-label="Tipo da anotação">
            {TIPOS_ANOTACAO.map((t) => (
              <button
                key={t.chave}
                type="button"
                aria-pressed={tipo === t.chave}
                data-ativo={tipo === t.chave || undefined}
                data-tipo={t.chave}
                onClick={() => setTipo(t.chave)}
              >
                {t.rotulo}
              </button>
            ))}
          </div>
          <textarea
            className="entrada an-texto"
            rows={3}
            maxLength={MAX_TEXTO}
            placeholder={
              tipo === "ocorrencia"
                ? "O que aconteceu?"
                : tipo === "elogio"
                  ? "O que o aluno fez de bom?"
                  : tipo === "responsavel"
                    ? "Conversa ou recado com o responsável"
                    : "Sua observação"
            }
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="an-rodape">
            <input type="date" className="entrada an-data" aria-label="Dia" value={data} onChange={(e) => setData(e.target.value)} />
            <button className="btn btn-auto" onClick={salvar} disabled={salvando || !texto.trim()}>
              {salvando ? "Salvando…" : "Salvar anotação"}
            </button>
          </div>
          {erro && <div className="alerta alerta-erro" style={{ marginTop: 12 }}>{erro}</div>}

          {aluno.anotacoes.length === 0 ? (
            <p className="nota-rodape" style={{ marginTop: 16 }}>
              Nenhuma anotação ainda. Elas ficam só com você — não vão para o Geduc.
            </p>
          ) : (
            <ul className="an-lista">
              {aluno.anotacoes.map((n) => (
                <li key={n.id}>
                  <div className="an-cabeca">
                    <span className="an-tipo" data-tipo={n.tipo}>
                      {TIPOS_ANOTACAO.find((t) => t.chave === n.tipo)?.rotulo}
                    </span>
                    <span className="al-meta">{isoParaBR(n.data)}</span>
                    <button type="button" className="an-apagar" onClick={() => apagar(n)} aria-label="Apagar anotação">
                      apagar
                    </button>
                  </div>
                  <p>{n.texto}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ---------------- FREQUÊNCIA ---------------- */}
        <section className="cartao ficha-bloco">
          <h2>Frequência</h2>
          {aluno.aulas === 0 ? (
            <p className="nota-rodape">Nenhuma chamada deste aluno feita pelo SIEG ainda.</p>
          ) : (
            <>
              <div className="ficha-nums">
                <div>
                  <b>{aluno.aulas}</b>
                  <span>aulas</span>
                </div>
                <div data-alerta={aluno.faltas > 0 || undefined}>
                  <b>{aluno.faltas}</b>
                  <span>{aluno.faltas === 1 ? "falta" : "faltas"}</span>
                </div>
                <div>
                  <b>{aluno.justificadas}</b>
                  <span>justificadas</span>
                </div>
                <div>
                  <b>{aluno.frequenciaPct}%</b>
                  <span>presença</span>
                </div>
              </div>
              {faltas.length > 0 && (
                <ul className="ficha-faltas">
                  {faltas.map((f, i) => (
                    <li key={i} data-justificada={f.registro === "FJ" || undefined}>
                      <span>{isoParaBR(f.data)}</span>
                      <span className="al-meta">{f.disciplina}</span>
                      <span className="ficha-reg">{f.registro === "FJ" ? "justificada" : "falta"}</span>
                    </li>
                  ))}
                </ul>
              )}
              {aluno.listaFaltas.length > FALTAS_VISIVEIS && !todasFaltas && (
                <button type="button" className="link-acao" onClick={() => setTodasFaltas(true)}>
                  Ver todas as {aluno.listaFaltas.length}
                </button>
              )}
            </>
          )}
        </section>

        {/* ---------------- NOTAS ---------------- */}
        <section className="cartao ficha-bloco">
          <h2>Notas</h2>
          {aluno.notas.length === 0 ? (
            <p className="nota-rodape">Nenhuma prova deste aluno corrigida pelo SIEG ainda.</p>
          ) : (
            <>
              {aluno.medias.length > 0 && (
                <div className="ficha-nums">
                  {aluno.medias.map((m) => (
                    <div key={m.disciplina} data-alerta={(m.media !== null && m.media < MEDIA_ESCOLA) || undefined}>
                      <b>{m.media === null ? "—" : formatarNota(m.media)}</b>
                      <span>média{aluno.medias.length > 1 ? ` · ${m.disciplina}` : ""}</span>
                    </div>
                  ))}
                </div>
              )}
              <ul className="ficha-notas">
                {aluno.notas.map((n) => (
                  <li key={n.provaId}>
                    <span>
                      <b>{n.titulo}</b>
                      <span className="al-meta">{[n.disciplina, isoParaBR(n.dataProva)].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span
                      className="ficha-nota"
                      data-abaixo={(typeof n.nota === "number" && abaixoDaMedia(n.nota, n.valor)) || undefined}
                      data-falta={n.nota === "falta" || undefined}
                    >
                      {n.nota === "falta" ? "sem cartão" : `${formatarNota(n.nota)}/${formatarNota(n.valor)}`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="nota-rodape">Médias em 10, só com as provas que o aluno fez (como no Geduc).</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
