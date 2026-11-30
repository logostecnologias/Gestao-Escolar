"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AlunoDia, ContextoRegistro, Disciplina, Registro } from "@/lib/geduc/tipos";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

type Fase = "config" | "carregando" | "marcar" | "revisao" | "enviando" | "fim" | "erro";

/**
 * As 3 opções da chamada. O código é o que o Geduc espera; o rótulo é o que o
 * professor vê. Falta justificada conta como presente na nossa contagem.
 */
const OPCOES: { valor: Exclude<Registro, "">; rotulo: string; curto: string }[] = [
  { valor: "P", rotulo: "Presente", curto: "P" },
  { valor: "F", rotulo: "Ausente", curto: "A" },
  { valor: "FJ", rotulo: "Falta justificada", curto: "FJ" },
];

/** Tempo para o professor ver o botão marcado antes de ir ao próximo aluno. */
const PAUSA_MS = 180;

/** dd/mm/aaaa  ->  usado pela API do Geduc. */
function hojeBR(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
/** yyyy-mm-dd (input date)  ->  dd/mm/aaaa */
function isoParaBR(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
export default function ChamadaCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const rotaHub = `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}`;
  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: rotaHub },
    { rotulo: "Chamada" },
  ];

  const [fase, setFase] = useState<Fase>("config");
  const [erro, setErro] = useState("");

  // contexto da turma
  const [ctx, setCtx] = useState<ContextoRegistro | null>(null);
  const [disciplina, setDisciplina] = useState("");
  const [dataIso, setDataIso] = useState(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });

  // alunos e marcações
  const [alunos, setAlunos] = useState<AlunoDia[]>([]);
  const [marcas, setMarcas] = useState<Registro[]>([]);
  const [idx, setIdx] = useState(0);
  // bimestre que o Geduc aceitou para a data (descoberto ao carregar os alunos)
  const [idBimestre, setIdBimestre] = useState("");
  // trava os botões durante a pausa entre um aluno e outro (evita toque duplo pular aluno)
  const travaRef = useRef(false);

  // ----- 1) abrir registro da turma -----
  useEffect(() => {
    if (!idTurma) {
      router.replace("/turmas");
      return;
    }
    (async () => {
      try {
        const r = await fetch("/api/registro", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idTurma }),
        });
        if (r.status === 401) {
          router.replace("/");
          return;
        }
        const d = await r.json();
        if (!r.ok) {
          setErro(d.erro ?? "Não foi possível abrir a turma.");
          setFase("erro");
          return;
        }
        const contexto = d as ContextoRegistro;
        setCtx(contexto);
        if (contexto.disciplinas[0]) setDisciplina(contexto.disciplinas[0].id);
      } catch {
        setErro("Sem conexão.");
        setFase("erro");
      }
    })();
  }, [idTurma, router]);

  // ----- 2) carregar alunos -----
  async function carregar() {
    if (!ctx || !disciplina) return;
    setErro("");
    setFase("carregando");
    const dataBR = isoParaBR(dataIso);
    try {
      const r = await fetch("/api/alunos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idTurma,
          idDisciplina: disciplina,
          dtInicio: dataBR,
          dtFim: dataBR,
          bimestres: ctx.bimestres.map((b) => b.id),
        }),
      });
      if (r.status === 401) {
        router.replace("/");
        return;
      }
      const d = await r.json();
      if (!r.ok) {
        setErro(d.erro ?? "Não foi possível carregar os alunos.");
        setFase("config");
        return;
      }
      const lista: AlunoDia[] = d.alunos;
      if (lista.length === 0) {
        setErro("Não há aula dessa disciplina nesse dia. Escolha outra data.");
        setFase("config");
        return;
      }
      setIdBimestre(d.idBimestre);
      setAlunos(lista);
      // começa todo mundo como está no Geduc (padrão: Presente)
      setMarcas(lista.map((a) => (a.registro || "P") as Registro));
      setIdx(0);
      travaRef.current = false;
      setFase("marcar");
    } catch {
      setErro("Sem conexão.");
      setFase("config");
    }
  }

  // ----- 3) marcar aluno por aluno -----
  const total = alunos.length;

  function irPara(i: number) {
    if (i >= total) setFase("revisao");
    else setIdx(Math.max(0, i));
  }

  function marcar(valor: Registro) {
    if (travaRef.current) return;
    travaRef.current = true;
    const i = idx;
    setMarcas((m) => {
      const novo = [...m];
      novo[i] = valor;
      return novo;
    });
    setTimeout(() => {
      travaRef.current = false;
      irPara(i + 1);
    }, PAUSA_MS);
  }

  function navegar(i: number) {
    if (travaRef.current) return;
    irPara(i);
  }

  // ----- 4) enviar -----
  async function enviar() {
    setFase("enviando");
    setErro("");
    if (!ctx || !idBimestre) return;
    const dataBR = isoParaBR(dataIso);
    try {
      const r = await fetch("/api/salvar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idTurma,
          idDisciplina: disciplina,
          idBimestre,
          dtInicio: dataBR,
          dtFim: dataBR,
          linhas: alunos.map((a, i) => ({
            idAluno: a.idAluno,
            diaReg: a.diaReg,
            idPresenca: a.idPresenca,
            registro: marcas[i] ?? "P",
          })),
        }),
      });
      if (r.status === 401) {
        router.replace("/");
        return;
      }
      const d = await r.json();
      if (!r.ok) {
        setErro(d.erro ?? "Não foi possível enviar a chamada.");
        setFase("revisao");
        return;
      }
      setFase("fim");
    } catch {
      setErro("Sem conexão ao enviar.");
      setFase("revisao");
    }
  }

  /** Falta justificada conta como presente. */
  const contagem = useMemo(() => {
    let p = 0,
      a = 0,
      j = 0;
    for (const m of marcas) {
      if (m === "P") p++;
      else if (m === "FJ") {
        p++;
        j++;
      } else if (m === "F") a++;
    }
    return { p, a, j };
  }, [marcas]);

  // =================== RENDER ===================

  if (fase === "erro") {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="conteudo conteudo-estreito">
          <div className="alerta alerta-erro">{erro}</div>
          <button className="btn btn-fantasma" onClick={() => router.replace(rotaHub)}>
            Voltar à turma
          </button>
        </div>
      </div>
    );
  }

  if (!ctx) {
    return (
      <div className="tela">
        <div className="centro">
          <div className="spinner" />
          <p>Abrindo {nomeTurma}…</p>
        </div>
      </div>
    );
  }

  if (fase === "config" || fase === "carregando") {
    const disc = ctx.disciplinas;
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="conteudo conteudo-estreito">
        <h1 className="secao-titulo">Nova chamada</h1>
        <p className="secao-sub">Confira a disciplina e o dia da aula.</p>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {disc.length > 1 ? (
          <div className="campo">
            <label>Disciplina</label>
            <select value={disciplina} onChange={(e) => setDisciplina(e.target.value)}>
              {disc.map((d: Disciplina) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="campo">
            <label>Disciplina</label>
            <input value={disc[0]?.nome ?? ""} readOnly />
          </div>
        )}

        <div className="campo">
          <label>Dia da aula</label>
          <input type="date" value={dataIso} onChange={(e) => setDataIso(e.target.value)} />
        </div>

        <div className="alerta alerta-info">
          Dia: {isoParaBR(dataIso) === hojeBR() ? "hoje" : isoParaBR(dataIso)} • o bimestre é
          detectado automaticamente
        </div>

        <button className="btn" onClick={carregar} disabled={fase === "carregando" || !disciplina}>
          {fase === "carregando" ? "Carregando alunos…" : "Começar chamada"}
        </button>
        </div>
      </div>
    );
  }

  if (fase === "marcar") {
    const aluno = alunos[idx];
    const marca = marcas[idx] ?? "";
    return (
      <div className="marcacao">
        <Topo
          tom="giz"
          trilha={[{ rotulo: nomeTurma, href: rotaHub }, { rotulo: "Chamada" }]}
          acao={
            <button
              className="btn-fantasma"
              style={{ width: "auto", padding: "9px 14px" }}
              onClick={() => setFase("revisao")}
            >
              Revisar
            </button>
          }
        />

        <div className="progresso">
          <div style={{ width: `${((idx + 1) / total) * 100}%` }} />
        </div>

        <div className="palco">
          <span className="contador">
            Aluno {idx + 1} de {total}
          </span>
          <div className="nome-aluno escreve" key={idx}>
            {aluno.nome}
          </div>

          <div className="opcoes-marcar">
            <button
              className="opcao opcao-p"
              data-ativo={marca === "P" || undefined}
              onClick={() => marcar("P")}
            >
              <Icone nome="presente" tamanho={26} traco={2.2} />
              <span>Presente</span>
            </button>
            <button
              className="opcao opcao-a"
              data-ativo={marca === "F" || undefined}
              onClick={() => marcar("F")}
            >
              <Icone nome="falta" tamanho={24} traco={2.2} />
              <span>Ausente</span>
            </button>
            <button
              className="opcao opcao-fj"
              data-ativo={marca === "FJ" || undefined}
              onClick={() => marcar("FJ")}
            >
              <Icone nome="justificada" tamanho={24} traco={2.1} />
              <span>
                Falta justificada
                <small>conta como presente</small>
              </span>
            </button>
          </div>

          <div className="navega-marcar">
            <button className="btn btn-fantasma" onClick={() => navegar(idx - 1)} disabled={idx === 0}>
              ← Anterior
            </button>
            <button className="btn btn-fantasma" onClick={() => navegar(idx + 1)}>
              Pular →
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (fase === "revisao" || fase === "enviando") {
    return (
      <div className="tela">
        <Topo
          trilha={[{ rotulo: nomeTurma, href: rotaHub }, { rotulo: "Revisar" }]}
          acao={
            <button
              className="btn-fantasma"
              style={{ width: "auto", padding: "9px 14px" }}
              onClick={() => setFase("marcar")}
            >
              Voltar à chamada
            </button>
          }
        />

        <div className="conteudo">
          <h1 className="secao-titulo">Confira e envie</h1>
          <p className="secao-sub">
            Toque para corrigir (P presente · A ausente · FJ falta justificada). Nada vai ao Geduc
            até você enviar.
          </p>

          {erro && <div className="alerta alerta-erro">{erro}</div>}

          <div className="resumo-numeros">
            <div className="num p">
              <span className="bolha">
                <Icone nome="presente" tamanho={24} />
              </span>
              <span>
                <b>{contagem.p}</b>
                <small>
                  Presentes{contagem.j > 0 && ` (${contagem.j} justif.)`}
                </small>
              </span>
            </div>
            <div className="num f">
              <span className="bolha">
                <Icone nome="falta" tamanho={22} />
              </span>
              <span>
                <b>{contagem.a}</b>
                <small>Ausentes</small>
              </span>
            </div>
          </div>

          <div className="lista-revisao">
            {alunos.map((a, i) => (
              <div className="linha-aluno" key={a.idAluno + a.diaReg}>
                <span className="ordem">{a.ordem}</span>
                <span className="nome">{a.nome}</span>
                <div className="toggle">
                  {OPCOES.map((o) => (
                    <button
                      key={o.valor}
                      title={o.rotulo}
                      aria-label={o.rotulo}
                      aria-pressed={marcas[i] === o.valor}
                      data-ativo={marcas[i] === o.valor ? o.valor : undefined}
                      onClick={() =>
                        setMarcas((m) => {
                          const n = [...m];
                          n[i] = o.valor;
                          return n;
                        })
                      }
                    >
                      {o.curto}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="barra-fixa">
          <div className="dentro">
            <button className="btn" onClick={enviar} disabled={fase === "enviando"}>
              {fase === "enviando" ? "Enviando ao Geduc…" : `Enviar chamada (${total})`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // fase === "fim"
  return (
    <div className="tela">
      <div className="centro">
        <div className="sucesso-icone">
          <Icone nome="presente" tamanho={48} traco={2.2} />
        </div>
        <h1 className="secao-titulo">Chamada enviada!</h1>
        <p>
          {contagem.p} presentes e {contagem.a} ausentes registrados no Geduc.
        </p>
        <div style={{ width: "100%", maxWidth: 320, marginTop: 10, display: "grid", gap: 10 }}>
          <button className="btn" onClick={() => router.replace(rotaHub)}>
            Voltar à turma
          </button>
          <button className="btn btn-fantasma" onClick={() => router.replace("/turmas")}>
            Outras turmas
          </button>
        </div>
      </div>
    </div>
  );
}
