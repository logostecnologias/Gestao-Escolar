"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AlunoDia, ContextoRegistro, Disciplina, Registro } from "@/lib/geduc/tipos";
import type { ChamadaSalva } from "@/lib/chamada/historico";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";
import { PlanoDoDia } from "@/components/planos/PlanoDoDia";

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
/**
 * Tamanho único do nome na chamada: o maior que faz o nome MAIS LONGO da turma
 * caber na caixa, sem quebrar palavra no meio. Todos os alunos usam o mesmo
 * tamanho — nada de nome curto gigante e nome longo estourando a tela.
 */
function useTamanhoNome(
  nomes: string[],
  caixaRef: React.RefObject<HTMLDivElement | null>,
  medidaRef: React.RefObject<HTMLDivElement | null>,
  ativo: boolean,
): number {
  const [tam, setTam] = useState(44);
  useLayoutEffect(() => {
    if (!ativo || nomes.length === 0) return;
    const caixa = caixaRef.current;
    const medida = medidaRef.current;
    if (!caixa || !medida) return;
    let vivo = true;

    const calcular = () => {
      const W = caixa.clientWidth;
      const H = caixa.clientHeight;
      if (!W || !H) return;
      medida.style.width = `${W}px`;
      const cabe = (px: number) => {
        medida.style.fontSize = `${px}px`;
        for (const n of nomes) {
          medida.textContent = n;
          if (medida.scrollHeight > H || medida.scrollWidth > W) return false;
        }
        return true;
      };
      let lo = 18;
      let hi = Math.min(92, H) + 1;
      while (hi - lo > 1) {
        const meio = (lo + hi) >> 1;
        if (cabe(meio)) lo = meio;
        else hi = meio;
      }
      if (vivo) setTam(lo);
    };

    calcular();
    document.fonts?.ready.then(() => vivo && calcular());
    const ro = new ResizeObserver(calcular);
    ro.observe(caixa);
    return () => {
      vivo = false;
      ro.disconnect();
    };
  }, [nomes, ativo, caixaRef, medidaRef]);
  return tam;
}

/**
 * Um aluno na tela da chamada. Quando o professor tem mais de uma aula na
 * turma no mesmo dia (ex.: 2 horários seguidos), o Geduc devolve uma linha
 * por aluno POR AULA. O professor marca cada aluno uma vez só; no envio, a
 * marcação vai para todas as aulas dele naquele dia.
 */
interface AlunoChamada {
  idAluno: string;
  nome: string;
  ordem: number;
  /** Marcação que já estava no Geduc (a primeira preenchida entre as aulas). */
  registro: Registro;
  /**
   * Aluno que saiu da turma: o Geduc ainda o lista, com "(TRANSFERÊNCIA
   * EXTERNA)" no nome. Não entra na marcação aluno por aluno; aparece só
   * no fim da revisão.
   */
  transferido: boolean;
}

const TRANSFERENCIA = /\(\s*transfer[^)]*\)/i;

/**
 * Junta as linhas aluno-aula do Geduc em um aluno só, na ordem da lista,
 * com os transferidos no fim (fora da marcação).
 */
function agruparAlunos(linhas: AlunoDia[]): AlunoChamada[] {
  const porId = new Map<string, AlunoChamada>();
  for (const l of linhas) {
    const a = porId.get(l.idAluno);
    if (!a) {
      const transferido = TRANSFERENCIA.test(l.nome);
      porId.set(l.idAluno, {
        idAluno: l.idAluno,
        nome: transferido ? l.nome.replace(TRANSFERENCIA, "").replace(/\s{2,}/g, " ").trim() : l.nome,
        ordem: l.ordem,
        registro: l.registro,
        transferido,
      });
    } else if (!a.registro && l.registro) a.registro = l.registro;
  }
  const todos = [...porId.values()];
  return [...todos.filter((a) => !a.transferido), ...todos.filter((a) => a.transferido)];
}

/** Quantas aulas o dia tem (o maior nº de linhas de um mesmo aluno). */
function contarAulas(linhas: AlunoDia[]): number {
  const n = new Map<string, number>();
  let max = 0;
  for (const l of linhas) {
    const v = (n.get(l.idAluno) ?? 0) + 1;
    n.set(l.idAluno, v);
    if (v > max) max = v;
  }
  return max;
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** aaaa-mm-dd -> "seg, 30/11" */
function dataCurta(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dia = new Date(a, m - 1, d).getDay();
  return `${DIAS[dia]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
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

  // linhas do Geduc (uma por aluno POR AULA do dia) e os alunos únicos que o
  // professor marca; `marcas` é por aluno único
  const [linhas, setLinhas] = useState<AlunoDia[]>([]);
  const alunos = useMemo(() => agruparAlunos(linhas), [linhas]);
  const aulasNoDia = useMemo(() => contarAulas(linhas), [linhas]);
  const [marcas, setMarcas] = useState<Registro[]>([]);
  const [idx, setIdx] = useState(0);
  // bimestre que o Geduc aceitou para a data (descoberto ao carregar os alunos)
  const [idBimestre, setIdBimestre] = useState("");
  // trava os botões durante a pausa entre um aluno e outro (evita toque duplo pular aluno)
  const travaRef = useRef(false);
  // tamanho padronizado do nome na tela de marcação
  const caixaNomeRef = useRef<HTMLDivElement>(null);
  const medidaNomeRef = useRef<HTMLDivElement>(null);
  // só os alunos ativos passam pela marcação (vêm primeiro em `alunos`);
  // os transferidos ficam no fim e aparecem só na revisão
  const naChamada = useMemo(() => alunos.filter((a) => !a.transferido).length, [alunos]);
  const nomes = useMemo(() => alunos.filter((a) => !a.transferido).map((a) => a.nome), [alunos]);
  const tamNome = useTamanhoNome(nomes, caixaNomeRef, medidaNomeRef, fase === "marcar");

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

  // ----- histórico de chamadas desta turma -----
  const [historico, setHistorico] = useState<ChamadaSalva[] | null>(null);
  async function buscarHistorico() {
    try {
      const r = await fetch(`/api/chamadas?turma=${idTurma}`);
      if (!r.ok) return;
      const d = await r.json();
      setHistorico(d.chamadas ?? []);
    } catch {
      /* histórico é opcional: sem ele a chamada funciona igual */
    }
  }
  useEffect(() => {
    if (idTurma) buscarHistorico();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idTurma]);

  function refazer(c: ChamadaSalva) {
    setDisciplina(c.idDisciplina);
    setDataIso(c.dataAula);
    carregar(c);
  }

  // ----- 2) carregar alunos -----
  async function carregar(refazer?: ChamadaSalva) {
    const idDisc = refazer?.idDisciplina ?? disciplina;
    const iso = refazer?.dataAula ?? dataIso;
    if (!ctx || !idDisc) return;
    setErro("");
    setFase("carregando");
    const dataBR = isoParaBR(iso);
    try {
      const r = await fetch("/api/alunos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idTurma,
          idDisciplina: idDisc,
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
        setErro("Não há aula desse componente nesse dia. Escolha outra data.");
        setFase("config");
        return;
      }
      setIdBimestre(d.idBimestre);
      setLinhas(lista);
      const unicos = agruparAlunos(lista);
      travaRef.current = false;
      if (refazer) {
        // aplica o que foi marcado no histórico e vai direto para a revisão
        const salvo = new Map<string, Registro>();
        for (const a of refazer.alunos) {
          if (!salvo.has(a.idAluno)) salvo.set(a.idAluno, a.registro);
        }
        setMarcas(unicos.map((a) => salvo.get(a.idAluno) ?? ((a.registro || "P") as Registro)));
        setIdx(0);
        setFase("revisao");
        return;
      }
      // começa todo mundo como está no Geduc (padrão: Presente)
      setMarcas(unicos.map((a) => (a.registro || "P") as Registro));
      setIdx(0);
      // turma só com transferidos: não há quem marcar, vai direto à revisão
      setFase(unicos.some((a) => !a.transferido) ? "marcar" : "revisao");
    } catch {
      setErro("Sem conexão.");
      setFase("config");
    }
  }

  // ----- 3) marcar aluno por aluno -----
  const total = alunos.length;

  function irPara(i: number) {
    if (i >= naChamada) setFase("revisao");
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
    // a marcação de cada aluno vale para todas as aulas dele no dia
    const marcaDe = new Map<string, Registro>();
    alunos.forEach((a, i) => marcaDe.set(a.idAluno, marcas[i] ?? "P"));
    try {
      const r = await fetch("/api/salvar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idTurma,
          nomeTurma,
          idDisciplina: disciplina,
          nomeDisciplina: ctx.disciplinas.find((d) => d.id === disciplina)?.nome ?? "",
          idBimestre,
          dtInicio: dataBR,
          dtFim: dataBR,
          linhas: linhas.map((l) => ({
            idAluno: l.idAluno,
            diaReg: l.diaReg,
            idPresenca: l.idPresenca,
            registro: marcaDe.get(l.idAluno) ?? "P",
            nome: l.nome,
            ordem: l.ordem,
          })),
        }),
      });
      if (r.status === 401) {
        router.replace("/");
        return;
      }
      const d = await r.json();
      buscarHistorico();
      if (!r.ok) {
        setErro(`${d.erro ?? "O Geduc não aceitou a chamada."} Ela ficou salva no histórico — dá para reenviar.`);
        setFase("revisao");
        return;
      }
      setFase("fim");
    } catch {
      setErro("Sem conexão ao enviar. Confira a internet e envie de novo.");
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

  /** Uma linha da revisão: nome e os 3 botões de marcação. */
  function linhaRevisao(a: AlunoChamada, i: number) {
    return (
      <div className="linha-aluno" key={a.idAluno}>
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
    );
  }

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
        <p className="secao-sub">Confira o componente curricular e o dia da aula.</p>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        <div className="campo">
          <label htmlFor="disciplina">Componente curricular</label>
          <select
            id="disciplina"
            value={disciplina}
            disabled={disc.length === 0}
            onChange={(e) => setDisciplina(e.target.value)}
          >
            {disc.length === 0 && <option value="">Nenhum componente curricular nesta turma</option>}
            {disc.map((d: Disciplina) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label>Dia da aula</label>
          <input type="date" value={dataIso} onChange={(e) => setDataIso(e.target.value)} />
        </div>

        <div className="alerta alerta-info">
          Dia: {isoParaBR(dataIso) === hojeBR() ? "hoje" : isoParaBR(dataIso)} • o bimestre é
          detectado automaticamente
        </div>

        <button className="btn" onClick={() => carregar()} disabled={fase === "carregando" || !disciplina}>
          {fase === "carregando" ? "Carregando alunos…" : "Começar chamada"}
        </button>

        {historico && historico.length > 0 && (
          <section className="historico">
            <h2>Últimas chamadas</h2>
            <ul>
              {historico.map((c) => {
                // conta cada aluno uma vez (com 2 aulas no dia, o histórico tem 2 linhas por aluno)
                const vistos = new Set<string>();
                const unicos = c.alunos.filter((x) => (vistos.has(x.idAluno) ? false : (vistos.add(x.idAluno), true)));
                const p = unicos.filter((x) => x.registro === "P" || x.registro === "FJ").length;
                const f = unicos.filter((x) => x.registro === "F").length;
                return (
                  <li key={c.id} data-status={c.status}>
                    <span className="h-data">{dataCurta(c.dataAula)}</span>
                    <span className="h-meio">
                      <b>{c.nomeDisciplina || "Componente"}</b>
                      <small>
                        {p} presentes · {f} {f === 1 ? "falta" : "faltas"}
                      </small>
                    </span>
                    <span className="h-status">
                      {c.status === "enviada" ? "Enviada" : c.status === "erro" ? "Não enviada" : "Pendente"}
                    </span>
                    <button
                      className="btn-topo btn-topo-contorno"
                      disabled={fase === "carregando"}
                      onClick={() => refazer(c)}
                      title={c.erro ?? undefined}
                    >
                      {c.status === "enviada" ? "Abrir" : "Refazer"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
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
            <button className="btn-topo btn-topo-contorno" onClick={() => setFase("revisao")}>
              <Icone nome="presente" tamanho={17} />
              Revisar
            </button>
          }
        />

        <div className="progresso">
          <div style={{ width: `${((idx + 1) / naChamada) * 100}%` }} />
        </div>

        <div className="palco">
          <span className="contador">
            Aluno {idx + 1} de {naChamada}
            {aulasNoDia > 1 && ` · vale para as ${aulasNoDia} aulas de hoje`}
          </span>
          <div className="nome-caixa" ref={caixaNomeRef} style={{ position: "relative" }}>
            <div className="nome-aluno escreve" key={idx} style={{ fontSize: tamNome }}>
              {aluno.nome}
            </div>
            <div className="nome-aluno nome-medida" ref={medidaNomeRef} aria-hidden="true" style={{ overflowWrap: "normal" }} />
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
              className="btn-topo"
              disabled={naChamada === 0}
              onClick={() => {
                setIdx((i) => Math.min(i, naChamada - 1));
                setFase("marcar");
              }}
            >
              <span>
                Voltar<span className="rotulo-largo">&nbsp;à chamada</span>
              </span>
            </button>
          }
        />

        <div className="conteudo">
          <h1 className="secao-titulo">Confira e envie</h1>
          <p className="secao-sub">
            Toque para corrigir.
            {aulasNoDia > 1 && ` São ${aulasNoDia} aulas neste dia: cada marcação vai para todas elas.`}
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

          {naChamada > 0 && <div className="lista-revisao">{alunos.slice(0, naChamada).map((a, i) => linhaRevisao(a, i))}</div>}

          {naChamada < total && (
            <>
              <h2 className="revisao-subtitulo">Transferência externa</h2>
              <p className="secao-sub">Saíram da turma; não entram na chamada aluno por aluno.</p>
              <div className="lista-revisao">
                {alunos.slice(naChamada).map((a, j) => linhaRevisao(a, naChamada + j))}
              </div>
            </>
          )}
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
        <PlanoDoDia idTurma={idTurma} nomeTurma={nomeTurma} idDisciplina={disciplina} data={dataIso} idBimestre={idBimestre} />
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
