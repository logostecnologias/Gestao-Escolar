"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SemSessao, hojeIso, isoParaBR, pedir } from "@/lib/prova/http";
import type { SemanaVista } from "@/lib/planos/semana";
import {
  MAX_TEXTO_PLANO,
  aulasDadas,
  novoIdItem,
  progresso,
  proximas,
  segundaDaSemana,
  somarDias,
  type ItemPlano,
  type Plano,
  type RegistroAula,
} from "@/lib/planos/tipos";
import { Topo } from "@/components/Topo";
import { AulaCartao } from "@/components/planos/AulaCartao";

type Aba = "aulas" | "ano";
const RE_CODIGO = /^[A-Z]{2,3}\d{2}[A-Z]{2}\d{2,3}$/;

export default function PlanoCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const [aba, setAba] = useState<Aba>(params.get("aba") === "ano" ? "ano" : "aulas");
  const [plano, setPlano] = useState<Plano | null>(null);
  const [aulas, setAulas] = useState<RegistroAula[]>([]);
  const [livro, setLivro] = useState<{ titulo: string; editora: string } | null>(null);
  const [erro, setErro] = useState("");

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  const carregarPlano = useCallback(async () => {
    try {
      const d = await pedir<{ plano: Plano; aulas: RegistroAula[]; livro: { titulo: string; editora: string } | null }>(`/api/planos/${id}`);
      setPlano(d.plano);
      setAulas(d.aulas);
      setLivro(d.livro);
    } catch (e) {
      tratar(e);
    }
  }, [id, tratar]);

  useEffect(() => {
    if (!id) {
      router.replace("/turmas");
      return;
    }
    carregarPlano();
  }, [id, router, carregarPlano]);

  function trocarAba(a: Aba) {
    setAba(a);
    const q = new URLSearchParams(params.toString());
    q.set("aba", a);
    router.replace(`/planos/ver?${q.toString()}`, { scroll: false });
  }

  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Planos de Aula", href: `/planos?${sufixo}` },
    { rotulo: plano?.nomeDisciplina ?? "Plano" },
  ];

  if (!plano) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="conteudo conteudo-estreito">
          {erro ? (
            <div className="alerta alerta-erro">{erro}</div>
          ) : (
            <div className="centro">
              <div className="spinner" />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <nav className="abas" aria-label="Seções do plano">
        <div className="abas-dentro">
          <button aria-pressed={aba === "aulas"} data-ativo={aba === "aulas" || undefined} onClick={() => trocarAba("aulas")}>
            Aulas
          </button>
          <button aria-pressed={aba === "ano"} data-ativo={aba === "ano" || undefined} onClick={() => trocarAba("ano")}>
            Plano do ano
          </button>
        </div>
      </nav>
      {aba === "aulas" ? (
        <AbaAulas plano={plano} dataInicial={params.get("data") ?? hojeIso()} onMudou={carregarPlano} tratar={tratar} irAoAno={() => trocarAba("ano")} />
      ) : (
        <AbaAno
          plano={plano}
          aulas={aulas}
          livro={livro}
          tratar={tratar}
          onSalvo={(p, a) => {
            setPlano(p);
            setAulas(a);
          }}
          onApagado={() => router.replace(`/planos?${sufixo}`)}
        />
      )}
    </div>
  );
}

// ======================================================================
// AULAS (semana a semana)
// ======================================================================

function AbaAulas({
  plano,
  dataInicial,
  onMudou,
  tratar,
  irAoAno,
}: {
  plano: Plano;
  dataInicial: string;
  onMudou: () => void;
  tratar: (e: unknown) => void;
  irAoAno: () => void;
}) {
  const [segunda, setSegunda] = useState(() => segundaDaSemana(/^\d{4}-\d{2}-\d{2}$/.test(dataInicial) ? dataInicial : hojeIso()));
  const [semana, setSemana] = useState<SemanaVista | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  // o bimestre que funcionou na última semana: a próxima tenta ele primeiro
  const bimestreRef = useRef("");
  const pedidoRef = useRef(0);

  const carregar = useCallback(
    async (seg: string) => {
      const n = ++pedidoRef.current;
      setCarregando(true);
      setErro("");
      try {
        const q = new URLSearchParams({ data: seg });
        if (bimestreRef.current) q.set("bimestre", bimestreRef.current);
        const d = await pedir<{ semana: SemanaVista }>(`/api/planos/${plano.id}/aulas?${q}`);
        if (n !== pedidoRef.current) return;
        if (d.semana.idBimestre) bimestreRef.current = d.semana.idBimestre;
        setSemana(d.semana);
      } catch (e) {
        if (n !== pedidoRef.current) return;
        setSemana(null);
        if (e instanceof SemSessao) tratar(e);
        else setErro(e instanceof Error ? e.message : "Algo deu errado.");
      } finally {
        if (n === pedidoRef.current) setCarregando(false);
      }
    },
    [plano.id, tratar],
  );

  useEffect(() => {
    carregar(segunda);
  }, [segunda, carregar]);

  const hojeSeg = segundaDaSemana(hojeIso());
  const rotulo = `${isoParaBR(segunda).slice(0, 5)} a ${isoParaBR(somarDias(segunda, 5)).slice(0, 5)}`;

  return (
    <div className="conteudo conteudo-estreito">
      <div className="nav-semana">
        <button aria-label="Semana anterior" onClick={() => setSegunda((s) => somarDias(s, -7))}>
          ‹
        </button>
        <div className="rotulo">
          Semana de {rotulo}
          <small>{segunda === hojeSeg ? "esta semana" : <button className="link-acao" onClick={() => setSegunda(hojeSeg)}>voltar para esta semana</button>}</small>
        </div>
        <button aria-label="Próxima semana" onClick={() => setSegunda((s) => somarDias(s, 7))}>
          ›
        </button>
      </div>

      {plano.itens.length === 0 && (
        <div className="alerta alerta-info">
          O plano ainda está vazio.{" "}
          <button className="link-acao" onClick={irAoAno}>
            Adicionar itens
          </button>
        </div>
      )}

      {erro && <div className="alerta alerta-erro">{erro}</div>}

      {carregando ? (
        <div className="centro">
          <div className="spinner" />
          <p>Lendo o horário no Geduc…</p>
        </div>
      ) : semana && semana.aulas.length === 0 ? (
        <div className="vazio">
          <h2>Sem aula nesta semana</h2>
          <p>O Geduc não tem aula sua de {plano.nomeDisciplina} nesta semana.</p>
        </div>
      ) : semana ? (
        <div className="lista-aulas">
          {semana.aulas.map((a) => (
            <AulaCartao
              key={a.data}
              aula={a}
              planoId={plano.id}
              itens={plano.itens}
              habilidades={semana.habilidades}
              idBimestre={semana.idBimestre}
              onMudou={() => {
                onMudou();
                carregar(segunda);
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ======================================================================
// PLANO DO ANO (a fila de itens)
// ======================================================================

function ordenar(itens: ItemPlano[]): ItemPlano[] {
  // estável: mantém a ordem dentro de cada bimestre
  return itens.map((it, i) => ({ it, i })).sort((a, b) => a.it.bimestre - b.it.bimestre || a.i - b.i).map((x) => x.it);
}

function AbaAno({
  plano,
  aulas,
  livro,
  tratar,
  onSalvo,
  onApagado,
}: {
  plano: Plano;
  aulas: RegistroAula[];
  livro: { titulo: string; editora: string } | null;
  tratar: (e: unknown) => void;
  onSalvo: (p: Plano, a: RegistroAula[]) => void;
  onApagado: () => void;
}) {
  const [itens, setItens] = useState<ItemPlano[]>(plano.itens);
  const [inicio, setInicio] = useState(plano.inicio);
  const [sujo, setSujo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");

  const dadas = useMemo(() => aulasDadas(aulas), [aulas]);
  const atual = useMemo(() => proximas(itens, aulas, 1)[0]?.item.id ?? null, [itens, aulas]);
  const prog = progresso(itens, aulas);
  const invalidos = itens.filter((i) => i.habilidade && !RE_CODIGO.test(i.habilidade)).length;

  function mudar(novos: ItemPlano[]) {
    setItens(ordenar(novos));
    setSujo(true);
    setMsg("");
  }
  function editar(id: string, m: Partial<ItemPlano>) {
    mudar(itens.map((i) => (i.id === id ? { ...i, ...m } : i)));
  }
  function mover(id: string, d: -1 | 1) {
    const i = itens.findIndex((x) => x.id === id);
    const j = i + d;
    if (j < 0 || j >= itens.length || itens[j].bimestre !== itens[i].bimestre) return;
    const n = [...itens];
    [n[i], n[j]] = [n[j], n[i]];
    mudar(n);
  }
  function remover(it: ItemPlano) {
    const d = dadas.get(it.id) ?? 0;
    if (!confirm(d > 0 ? `"${it.titulo}" já teve ${d} aula(s) dada(s). Remover mesmo assim?` : `Remover "${it.titulo}"?`)) return;
    mudar(itens.filter((x) => x.id !== it.id));
  }
  function adicionar(bimestre: number) {
    const novo: ItemPlano = { id: novoIdItem(), bimestre, titulo: "Novo item", habilidade: "", utematica: "", objcon: "", aulas: 1 };
    mudar([...itens, novo]);
    setAberto(novo.id);
  }

  async function salvar() {
    setSalvando(true);
    setMsg("");
    try {
      const d = await pedir<{ plano: Plano; aulas: RegistroAula[] }>(`/api/planos/${plano.id}`, "PATCH", { itens, inicio });
      setItens(d.plano.itens);
      setInicio(d.plano.inicio);
      setSujo(false);
      setMsg("Plano salvo.");
      onSalvo(d.plano, d.aulas);
    } catch (e) {
      tratar(e);
    } finally {
      setSalvando(false);
    }
  }

  async function apagar() {
    if (!confirm("Apagar este plano? O registro das aulas no SIEG também some (o que já foi lançado no Geduc fica lá).")) return;
    try {
      await pedir(`/api/planos/${plano.id}`, "DELETE");
      onApagado();
    } catch (e) {
      tratar(e);
    }
  }

  let n = 0;
  return (
    <div className="conteudo conteudo-estreito" style={{ paddingBottom: sujo ? 110 : undefined }}>
      <h1 className="secao-titulo">{plano.nomeDisciplina}</h1>
      <p className="secao-sub">
        {prog.dadas} de {prog.total} aulas dadas
        {livro ? ` · ${livro.titulo} (${livro.editora})` : ""}. A fila segue esta ordem: cada aula dada pega o próximo item.
      </p>

      {msg && <div className="alerta alerta-ok">{msg}</div>}

      <div className="campo" style={{ maxWidth: 260 }}>
        <label htmlFor="inicio">Começa a valer em</label>
        <input
          id="inicio"
          type="date"
          value={inicio}
          onChange={(e) => {
            setInicio(e.target.value);
            setSujo(true);
          }}
        />
      </div>

      {[1, 2, 3, 4].map((b) => {
        const doBim = itens.filter((i) => i.bimestre === b);
        const total = doBim.reduce((s, i) => s + Math.max(1, i.aulas), 0);
        return (
          <section className="bimestre-plano" key={b}>
            <h2>
              {b}º bimestre <small>{doBim.length ? `${total} aulas` : "vazio"}</small>
            </h2>
            <div className="itens-plano">
              {doBim.map((it, k) => {
                n++;
                const d = dadas.get(it.id) ?? 0;
                return (
                  <div className="item-plano" key={it.id} data-feito={d >= it.aulas || undefined} data-atual={it.id === atual || undefined}>
                    <span className="n">{n}</span>
                    <button className="tit" onClick={() => setAberto(aberto === it.id ? null : it.id)}>
                      {it.titulo}
                      <small>
                        <span className="codigo-bncc">{it.habilidade || "sem BNCC"}</span>
                        {d > 0 ? ` · ${Math.min(d, it.aulas)}/${it.aulas} dada${d > 1 ? "s" : ""}` : ""}
                        {it.id === atual ? " · próxima" : ""}
                      </small>
                    </button>
                    <span className="aulas" aria-label="Aulas do item">
                      <button aria-label="Menos uma aula" onClick={() => editar(it.id, { aulas: Math.max(1, it.aulas - 1) })}>
                        −
                      </button>
                      {it.aulas} aula{it.aulas > 1 ? "s" : ""}
                      <button aria-label="Mais uma aula" onClick={() => editar(it.id, { aulas: Math.min(60, it.aulas + 1) })}>
                        +
                      </button>
                    </span>
                    {aberto === it.id && (
                      <div className="item-editor">
                        <div className="mini-acoes">
                          <button disabled={k === 0} onClick={() => mover(it.id, -1)}>
                            ↑ Subir
                          </button>
                          <button disabled={k === doBim.length - 1} onClick={() => mover(it.id, 1)}>
                            ↓ Descer
                          </button>
                          <button onClick={() => remover(it)}>Remover</button>
                        </div>
                        <div className="campo">
                          <label htmlFor={`t-${it.id}`}>Título</label>
                          <input id={`t-${it.id}`} maxLength={200} value={it.titulo} onChange={(e) => editar(it.id, { titulo: e.target.value })} />
                        </div>
                        <div className="campo">
                          <label>Bimestre</label>
                          <div className="segmentos">
                            {[1, 2, 3, 4].map((x) => (
                              <button key={x} type="button" data-ativo={it.bimestre === x || undefined} aria-pressed={it.bimestre === x} onClick={() => editar(it.id, { bimestre: x })}>
                                {x}º
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="campo">
                          <label htmlFor={`h-${it.id}`}>Habilidade BNCC (vai ao Geduc)</label>
                          <input
                            id={`h-${it.id}`}
                            list={`hl-${it.id}`}
                            maxLength={12}
                            placeholder="Ex.: EF09LP05"
                            value={it.habilidade}
                            onChange={(e) => editar(it.id, { habilidade: e.target.value.toUpperCase().replace(/\s/g, "") })}
                          />
                          {it.habilidades && it.habilidades.length > 0 && (
                            <datalist id={`hl-${it.id}`}>
                              {it.habilidades.map((h) => (
                                <option key={h} value={h} />
                              ))}
                            </datalist>
                          )}
                          {it.habilidade && !RE_CODIGO.test(it.habilidade) && <span className="dica-campo">Código inválido (formato EF09LP05).</span>}
                          {it.habilidades && it.habilidades.length > 1 && (
                            <span className="dica-campo">Do livro: {it.habilidades.join(", ")}</span>
                          )}
                        </div>
                        <div className="campo">
                          <label htmlFor={`u-${it.id}`}>Unidade temática</label>
                          <textarea id={`u-${it.id}`} maxLength={MAX_TEXTO_PLANO} value={it.utematica} onChange={(e) => editar(it.id, { utematica: e.target.value })} />
                        </div>
                        <div className="campo">
                          <label htmlFor={`o-${it.id}`}>Objeto do conhecimento</label>
                          <textarea id={`o-${it.id}`} maxLength={MAX_TEXTO_PLANO} value={it.objcon} onChange={(e) => editar(it.id, { objcon: e.target.value })} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <button className="add-item" onClick={() => adicionar(b)}>
              + Adicionar item no {b}º bimestre
            </button>
          </section>
        );
      })}

      <button className="btn-perigo" onClick={apagar}>
        Apagar este plano
      </button>

      {sujo && (
        <div className="barra-fixa">
          <div className="dentro">
            {invalidos > 0 && <p className="dica-campo" style={{ margin: "0 0 6px" }}>{invalidos} item(ns) com código BNCC inválido.</p>}
            <button className="btn" onClick={salvar} disabled={salvando || invalidos > 0 || !inicio}>
              {salvando ? "Salvando…" : "Salvar plano"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
