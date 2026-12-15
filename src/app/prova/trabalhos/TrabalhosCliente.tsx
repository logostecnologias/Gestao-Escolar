"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AlunoDia, ContextoRegistro } from "@/lib/geduc/tipos";
import { NOME_TODOS_COMPONENTES, TODOS_COMPONENTES, formatarNota, type Prova, type ResumoProva } from "@/lib/prova/tipos";
import { SemSessao, hojeIso, isoParaBR, pedir } from "@/lib/prova/http";
import { nomeArquivo } from "@/lib/prova/relatorio";
import { baixarNotasPdf } from "@/lib/prova/pdfNotas";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";
import { EnviarGeduc } from "@/components/prova/EnviarGeduc";

const SUGESTOES = ["Seminário", "Trabalho em grupo", "Trabalho individual", "Apresentação", "Pesquisa", "Atividade"];

/** "7,5" → 7.5; vazio → null; inválido → NaN */
function lerNota(t: string): number | null {
  const v = t.trim().replace(",", ".");
  if (!v) return null;
  return /^\d{1,4}(\.\d{0,2})?$/.test(v) ? Number(v) : NaN;
}

export default function TrabalhosCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const id = params.get("id") ?? "";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;
  const rotaHub = `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}`;

  const tratar = useCallback(
    (e: unknown, setErro: (s: string) => void) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  useEffect(() => {
    if (!idTurma) router.replace("/turmas");
  }, [idTurma, router]);

  const trilhaBase = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: rotaHub },
    { rotulo: "Avaliações", href: `/avaliacoes?${sufixo}` },
  ];

  return id ? (
    <Trabalho id={id} nomeTurma={nomeTurma} sufixo={sufixo} trilhaBase={trilhaBase} tratar={tratar} />
  ) : (
    <Lista idTurma={idTurma} nomeTurma={nomeTurma} sufixo={sufixo} trilhaBase={trilhaBase} tratar={tratar} />
  );
}

type Trilha = { rotulo: string; href?: string }[];
type Tratar = (e: unknown, setErro: (s: string) => void) => void;

// =================== lista + novo ===================

function Lista({
  idTurma,
  nomeTurma,
  sufixo,
  trilhaBase,
  tratar,
}: {
  idTurma: string;
  nomeTurma: string;
  sufixo: string;
  trilhaBase: Trilha;
  tratar: Tratar;
}) {
  const router = useRouter();
  const [lista, setLista] = useState<ResumoProva[] | null>(null);
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState(false);
  const [ctx, setCtx] = useState<ContextoRegistro | null>(null);
  const [titulo, setTitulo] = useState("");
  const [disciplina, setDisciplina] = useState("");
  const [dataIso, setDataIso] = useState(hojeIso);
  const [valor, setValor] = useState("10");
  const [ocupado, setOcupado] = useState("");

  useEffect(() => {
    if (!idTurma) return;
    pedir<{ provas: ResumoProva[] }>(`/api/provas?turma=${idTurma}`)
      .then((d) => setLista(d.provas.filter((p) => p.tipo === "trabalho")))
      .catch((e) => {
        setLista([]);
        tratar(e, setErro);
      });
  }, [idTurma, tratar]);

  async function abrirNovo() {
    setErro("");
    setNovo(true);
    if (ctx) return;
    try {
      const c = await pedir<ContextoRegistro>("/api/registro", "POST", { idTurma });
      setCtx(c);
      if (c.disciplinas[0]) setDisciplina(c.disciplinas[0].id);
    } catch (e) {
      tratar(e, setErro);
    }
  }

  async function criar() {
    setErro("");
    if (!titulo.trim()) {
      setErro("Dê um nome para o trabalho.");
      return;
    }
    const v = Number(valor.replace(",", "."));
    if (!(v > 0)) {
      setErro("Valor inválido.");
      return;
    }
    if (!ctx) return;
    try {
      setOcupado("Buscando a lista de alunos no Geduc…");
      const dataBR = isoParaBR(dataIso);
      const d = await pedir<{ alunos: AlunoDia[] }>("/api/alunos", "POST", {
        idTurma,
        idDisciplina: disciplina === TODOS_COMPONENTES ? ctx.disciplinas[0]?.id ?? "" : disciplina,
        dtInicio: dataBR,
        dtFim: dataBR,
        bimestres: ctx.bimestres.map((b) => b.id),
      });
      if (d.alunos.length === 0) {
        setErro("Não veio a lista de alunos nesse dia no Geduc. Escolha um dia em que a turma teve aula.");
        setOcupado("");
        return;
      }
      const vistos = new Set<string>();
      const alunos = [...d.alunos]
        .sort((a, b) => a.ordem - b.ordem)
        .filter((a) => (vistos.has(a.idAluno) ? false : (vistos.add(a.idAluno), true)))
        .map((a) => ({ idAluno: a.idAluno, nome: a.nome }));
      setOcupado("Criando o trabalho…");
      const disc =
        disciplina === TODOS_COMPONENTES
          ? { id: TODOS_COMPONENTES, nome: NOME_TODOS_COMPONENTES }
          : ctx.disciplinas.find((x) => x.id === disciplina);
      const r = await pedir<{ id: string }>("/api/provas", "POST", {
        tipo: "trabalho",
        idTurma,
        nomeTurma,
        idDisciplina: disciplina,
        nomeDisciplina: disc?.nome ?? "",
        titulo: titulo.trim(),
        dataProva: dataIso,
        valor: v,
        alunos,
      });
      router.replace(`/prova/trabalhos?id=${r.id}&${sufixo}`);
    } catch (e) {
      tratar(e, setErro);
      setOcupado("");
    }
  }

  return (
    <div className="tela">
      <Topo trilha={[...trilhaBase, { rotulo: "Trabalhos e seminários" }]} />
      <div className="conteudo">
        <div className="cabeca-secao">
          <div>
            <h1 className="secao-titulo">Trabalhos e seminários</h1>
            <p className="secao-sub">Seminários, trabalhos e apresentações: você digita a nota de cada aluno.</p>
          </div>
          {!novo && (
            <div className="acoes-notas acoes-provas">
              <button className="btn btn-ocre btn-auto" onClick={abrirNovo}>
                <Icone nome="mais" tamanho={20} traco={2.2} />
                Novo trabalho
              </button>
            </div>
          )}
        </div>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {novo && (
          <div className="cartao form-trabalho">
            <h2>Novo trabalho</h2>
            {!ctx ? (
              <div className="centro">
                <div className="spinner" />
              </div>
            ) : (
              <>
                <div className="campo">
                  <label htmlFor="t-titulo">Nome</label>
                  <input
                    id="t-titulo"
                    value={titulo}
                    maxLength={120}
                    placeholder="Ex.: Seminário — Gêneros textuais"
                    onChange={(e) => setTitulo(e.target.value)}
                  />
                  <div className="sugestoes-trabalho">
                    {SUGESTOES.map((s) => (
                      <button key={s} type="button" className="chip-sugestao" onClick={() => setTitulo(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="campos-trabalho">
                  <div className="campo">
                    <label htmlFor="t-disc">Componente curricular</label>
                    <select id="t-disc" value={disciplina} onChange={(e) => setDisciplina(e.target.value)}>
                      {ctx.disciplinas.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nome}
                        </option>
                      ))}
                      {ctx.disciplinas.length > 1 && <option value={TODOS_COMPONENTES}>{NOME_TODOS_COMPONENTES}</option>}
                    </select>
                  </div>
                  <div className="campo">
                    <label htmlFor="t-data">Data</label>
                    <input id="t-data" type="date" value={dataIso} onChange={(e) => setDataIso(e.target.value)} />
                  </div>
                  <div className="campo">
                    <label htmlFor="t-valor">Vale</label>
                    <input id="t-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
                  </div>
                </div>
                <div className="campos-lado">
                  <button className="btn btn-fantasma" disabled={!!ocupado} onClick={() => setNovo(false)}>
                    Cancelar
                  </button>
                  <button className="btn" disabled={!!ocupado || !disciplina} onClick={criar}>
                    {ocupado || "Criar trabalho"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {lista === null ? (
          <div className="centro">
            <div className="spinner" />
          </div>
        ) : lista.length === 0 ? (
          !novo && (
            <div className="vazio">
              <span className="vazio-icone">
                <Icone nome="prova" tamanho={34} />
              </span>
              <h2>Nenhum trabalho ainda</h2>
              <p>Crie um seminário ou trabalho e lance a nota de cada aluno. Ele entra no boletim e vai ao Geduc.</p>
              <button className="btn btn-auto" onClick={abrirNovo}>
                Criar trabalho
              </button>
            </div>
          )
        ) : (
          <div className="grade-provas">
            {lista.map((p) => {
              const pct = p.totalAlunos ? Math.round((p.comNota / p.totalAlunos) * 100) : 0;
              return (
                <button key={p.id} className="cartao-prova cartao-trabalho" onClick={() => router.push(`/prova/trabalhos?id=${p.id}&${sufixo}`)}>
                  <span className="titulo">{p.titulo}</span>
                  <span className="meta">
                    {[p.nomeDisciplina, isoParaBR(p.dataProva), `vale ${formatarNota(p.valor)}`].filter(Boolean).join(" · ")}
                  </span>
                  <span className="rodape">
                    <span className="barra-mini" title={`${p.comNota} de ${p.totalAlunos} com nota`}>
                      <span style={{ width: `${pct}%` }} />
                    </span>
                    <span className="contagem">
                      {p.comNota}/{p.totalAlunos} com nota
                    </span>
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

// =================== um trabalho ===================

function Trabalho({
  id,
  nomeTurma,
  sufixo,
  trilhaBase,
  tratar,
}: {
  id: string;
  nomeTurma: string;
  sufixo: string;
  trilhaBase: Trilha;
  tratar: Tratar;
}) {
  const router = useRouter();
  const [t, setT] = useState<Prova | null>(null);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [geduc, setGeduc] = useState(false);

  const carregar = useCallback(() => {
    pedir<{ prova: Prova }>(`/api/provas/${id}`)
      .then((d) => {
        setT(d.prova);
        setTextos(Object.fromEntries(Object.entries(d.prova.notasAjustadas).map(([k, v]) => [k, formatarNota(v)])));
      })
      .catch((e) => tratar(e, setErro));
  }, [id, tratar]);
  useEffect(carregar, [carregar]);

  const invalidos = useMemo(() => {
    const s = new Set<string>();
    if (!t) return s;
    for (const [k, v] of Object.entries(textos)) {
      const n = lerNota(v);
      if (n !== null && (Number.isNaN(n) || n > t.valor)) s.add(k);
    }
    return s;
  }, [textos, t]);

  const notas = useMemo(() => {
    const o: Record<string, number> = {};
    for (const [k, v] of Object.entries(textos)) {
      const n = lerNota(v);
      if (n !== null && !Number.isNaN(n)) o[k] = n;
    }
    return o;
  }, [textos]);

  const sujo = useMemo(() => {
    if (!t) return false;
    const a = t.notasAjustadas;
    return Object.keys(a).length !== Object.keys(notas).length || Object.entries(notas).some(([k, v]) => a[k] !== v);
  }, [t, notas]);

  async function salvar(): Promise<boolean> {
    if (!t || invalidos.size) return false;
    setSalvando(true);
    setErro("");
    try {
      const r = await pedir<{ notas: Record<string, number> }>(`/api/provas/${id}`, "PATCH", { notas });
      setT({ ...t, notasAjustadas: r.notas });
      setAviso("Notas salvas.");
      return true;
    } catch (e) {
      tratar(e, setErro);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function baixar() {
    if (!t) return;
    try {
      await baixarNotasPdf({
        nomeArquivo: nomeArquivo(`Notas ${t.titulo} - ${nomeTurma}`),
        titulo: `Notas — ${t.titulo}`,
        campos: (
          [
            ["Turma", nomeTurma],
            ["Disciplina", t.nomeDisciplina],
            ["Data", isoParaBR(t.dataProva)],
            ["Valor", formatarNota(t.valor)],
          ] as [string, string][]
        ).filter(([, v]) => v),
        colunas: ["Aluno", "Nota"],
        larguras: [80, 20],
        linhas: t.alunos.map((a) => [a.nome, notas[String(a.numero)] !== undefined ? formatarNota(notas[String(a.numero)]) : "—"]),
      });
    } catch {
      setErro("Não consegui gerar o PDF. Tente de novo.");
    }
  }

  async function apagar() {
    if (!t || !confirm(`Apagar "${t.titulo}" e as notas lançadas?`)) return;
    try {
      await pedir(`/api/provas/${id}`, "DELETE");
      router.replace(`/prova/trabalhos?${sufixo}`);
    } catch (e) {
      tratar(e, setErro);
    }
  }

  const trilha = [...trilhaBase, { rotulo: "Trabalhos e seminários", href: `/prova/trabalhos?${sufixo}` }, { rotulo: t?.titulo ?? "…" }];

  if (!t) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        {erro ? (
          <div className="conteudo conteudo-estreito">
            <div className="alerta alerta-erro">{erro}</div>
          </div>
        ) : (
          <div className="centro">
            <div className="spinner" />
          </div>
        )}
      </div>
    );
  }

  const comNota = Object.keys(notas).length;

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo" style={{ paddingBottom: sujo ? 120 : undefined }}>
        <div className="cabeca-secao">
          <div>
            <h1 className="secao-titulo">{t.titulo}</h1>
            <p className="secao-sub">
              {[t.nomeDisciplina, isoParaBR(t.dataProva), `vale ${formatarNota(t.valor)}`, `${comNota} de ${t.alunos.length} com nota`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="acoes-notas acoes-provas">
            <button className="btn btn-fantasma btn-auto" onClick={baixar}>
              Baixar notas (PDF)
            </button>
            <button
              className="btn btn-auto"
              disabled={salvando || invalidos.size > 0 || comNota === 0}
              onClick={async () => {
                if (sujo && !(await salvar())) return;
                setGeduc(true);
              }}
            >
              Enviar ao Geduc
            </button>
          </div>
        </div>

        {erro && <div className="alerta alerta-erro">{erro}</div>}
        {aviso && !sujo && <div className="alerta alerta-ok">{aviso}</div>}

        <ul className="notas-trabalho">
          {t.alunos.map((a) => {
            const k = String(a.numero);
            return (
              <li key={k} data-erro={invalidos.has(k) || undefined}>
                <label htmlFor={`n-${k}`}>{a.nome}</label>
                <input
                  id={`n-${k}`}
                  inputMode="decimal"
                  placeholder="—"
                  value={textos[k] ?? ""}
                  onChange={(e) => {
                    setAviso("");
                    setTextos((x) => ({ ...x, [k]: e.target.value }));
                  }}
                />
              </li>
            );
          })}
        </ul>
        {invalidos.size > 0 && (
          <div className="alerta alerta-erro">A nota vai de 0 a {formatarNota(t.valor)}. Corrija as marcadas em vermelho.</div>
        )}

        <button className="link-acao" style={{ marginTop: 24 }} onClick={apagar}>
          Apagar trabalho
        </button>

        {sujo && (
          <div className="barra-fixa">
            <div className="dentro">
              <button className="btn" onClick={salvar} disabled={salvando || invalidos.size > 0}>
                {salvando ? "Salvando…" : "Salvar notas"}
              </button>
            </div>
          </div>
        )}

        {geduc && (
          <EnviarGeduc
            provaId={t.id}
            valorProva={t.valor}
            gabaritoCompleto
            trabalho
            onFechar={() => setGeduc(false)}
            onSemSessao={(e) => tratar(e, setErro)}
            onEnviou={carregar}
          />
        )}
      </div>
    </div>
  );
}
