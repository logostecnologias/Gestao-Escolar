"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SemSessao, hojeIso, pedir } from "@/lib/prova/http";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

interface Componente {
  /** ids dos componentes do Geduc da disciplina ("308971,308972") */
  id: string;
  nome: string;
  componentes: string[];
  livros: { id: string; titulo: string; editora: string }[];
  plano: { id: string; itens: number; dadas: number; total: number } | null;
}
interface Copiavel {
  id: string;
  nomeTurma: string;
  nomeDisciplina: string;
  itens: number;
  idTurma: string;
  idDisciplina: string;
}

type Modo = "livro" | "copia" | "vazio";

export default function PlanosCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;
  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Planos de Aula" },
  ];

  const [comps, setComps] = useState<Componente[] | null>(null);
  const [copiaveis, setCopiaveis] = useState<Copiavel[]>([]);
  const [antigos, setAntigos] = useState<{ id: string; nomeDisciplina: string }[]>([]);
  const [erro, setErro] = useState("");
  // formulário de criar (um componente por vez)
  const [criando, setCriando] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>("livro");
  const [livro, setLivro] = useState("");
  const [copiaDe, setCopiaDe] = useState("");
  const [inicio, setInicio] = useState(hojeIso);
  const [ocupado, setOcupado] = useState(false);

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
    pedir<{ disciplinas: Componente[]; copiaveis: Copiavel[]; antigos: { id: string; nomeDisciplina: string }[] }>(`/api/planos?${sufixo}`)
      .then((d) => {
        setComps(d.disciplinas);
        setCopiaveis(d.copiaveis);
        setAntigos(d.antigos ?? []);
      })
      .catch((e) => {
        setComps([]);
        tratar(e);
      });
  }, [idTurma, sufixo, router, tratar]);

  function abrirCriar(c: Componente) {
    setErro("");
    setCriando(c.id);
    setLivro(c.livros[0]?.id ?? "");
    const outras = copiaveis.filter((p) => !(p.idTurma === idTurma && p.idDisciplina === c.id));
    setCopiaDe(outras.find((p) => p.nomeDisciplina === c.nome)?.id ?? outras[0]?.id ?? "");
    setModo(c.livros.length > 0 ? "livro" : outras.length > 0 ? "copia" : "vazio");
  }

  async function apagarAntigo(id: string) {
    if (!confirm("Apagar este plano antigo? O que já foi lançado no Geduc continua lá.")) return;
    try {
      await pedir(`/api/planos/${id}`, "DELETE");
      setAntigos((a) => a.filter((x) => x.id !== id));
    } catch (e) {
      tratar(e);
    }
  }

  async function criar(c: Componente) {
    setErro("");
    setOcupado(true);
    try {
      const { id } = await pedir<{ id: string }>("/api/planos", "POST", {
        idTurma,
        nomeTurma,
        idDisciplina: c.id,
        nomeDisciplina: c.nome,
        modo,
        livro,
        copiaDe,
        inicio,
      });
      router.push(`/planos/ver?id=${id}&${sufixo}&aba=ano`);
    } catch (e) {
      tratar(e);
      setOcupado(false);
    }
  }

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo conteudo-estreito">
        <h1 className="secao-titulo">Planos de Aula</h1>
        <p className="secao-sub">
          Monte o plano do ano uma vez. Em cada dia de aula o SIEG mostra o que vem a seguir — você confirma e ele lança no Geduc.
        </p>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {comps === null ? (
          <div className="centro">
            <div className="spinner" />
            <p>Abrindo {nomeTurma}…</p>
          </div>
        ) : comps.length === 0 ? (
          !erro && <div className="alerta alerta-info">Nenhuma disciplina sua nesta turma no Geduc.</div>
        ) : (
          <div className="lista-planos">
            {comps.map((c) => {
              const outras = copiaveis.filter((p) => !(p.idTurma === idTurma && p.idDisciplina === c.id));
              const pct = c.plano && c.plano.total ? Math.round((c.plano.dadas / c.plano.total) * 100) : 0;
              return (
                <div className="cartao-plano" key={c.id}>
                  <span className="titulo">{c.nome}</span>
                  {c.componentes.length > 1 && (
                    <span className="meta">No Geduc: {c.componentes.join(" + ")} — um plano só, cada aula vai para o horário certo.</span>
                  )}
                  {c.plano ? (
                    <>
                      <span className="meta">
                        {c.plano.dadas} de {c.plano.total} aulas dadas · {c.plano.itens} conteúdos
                      </span>
                      <span className="barra-plano" title={`${pct}%`}>
                        <span style={{ width: `${pct}%` }} />
                      </span>
                      <button
                        className="btn btn-auto"
                        style={{ marginTop: 6 }}
                        onClick={() => router.push(`/planos/ver?id=${c.plano!.id}&${sufixo}`)}
                      >
                        Abrir plano
                      </button>
                    </>
                  ) : criando !== c.id ? (
                    <>
                      <span className="meta">Ainda sem plano.</span>
                      <button className="btn btn-ocre btn-auto" style={{ marginTop: 6 }} onClick={() => abrirCriar(c)}>
                        <Icone nome="mais" tamanho={20} traco={2.2} />
                        Criar plano
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="meta">Como começar?</span>
                      <div className="opcoes-criar" role="radiogroup">
                        {c.livros.map((l) => (
                          <label key={l.id} className="opcao-criar" data-ativo={(modo === "livro" && livro === l.id) || undefined}>
                            <input
                              type="radio"
                              name={`modo-${c.id}`}
                              checked={modo === "livro" && livro === l.id}
                              onChange={() => {
                                setModo("livro");
                                setLivro(l.id);
                              }}
                            />
                            <span>
                              Do livro: {l.titulo}
                              <small>{l.editora} · o plano já vem com as aulas, as habilidades BNCC e os textos para o Geduc.</small>
                            </span>
                          </label>
                        ))}
                        {outras.length > 0 && (
                          <label className="opcao-criar" data-ativo={modo === "copia" || undefined}>
                            <input type="radio" name={`modo-${c.id}`} checked={modo === "copia"} onChange={() => setModo("copia")} />
                            <span>
                              Copiar de outra turma
                              <small>Reaproveita um plano que você já montou.</small>
                            </span>
                          </label>
                        )}
                        <label className="opcao-criar" data-ativo={modo === "vazio" || undefined}>
                          <input type="radio" name={`modo-${c.id}`} checked={modo === "vazio"} onChange={() => setModo("vazio")} />
                          <span>
                            Começar do zero
                            <small>Você adiciona os itens um a um.</small>
                          </span>
                        </label>
                      </div>

                      {modo === "copia" && (
                        <div className="campo">
                          <label htmlFor={`copia-${c.id}`}>Plano a copiar</label>
                          <select id={`copia-${c.id}`} value={copiaDe} onChange={(e) => setCopiaDe(e.target.value)}>
                            {outras.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nomeTurma} · {p.nomeDisciplina} ({p.itens} itens)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="campo">
                        <label htmlFor={`inicio-${c.id}`}>Começa a valer em</label>
                        <input id={`inicio-${c.id}`} type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
                        <span className="dica-campo">Aulas antes deste dia não recebem sugestão do plano.</span>
                      </div>

                      <div className="campos-lado">
                        <button className="btn btn-fantasma" disabled={ocupado} onClick={() => setCriando(null)}>
                          Cancelar
                        </button>
                        <button className="btn" disabled={ocupado || !inicio || (modo === "copia" && !copiaDe)} onClick={() => criar(c)}>
                          {ocupado ? "Criando…" : "Criar plano"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {antigos.length > 0 && (
          <div className="alerta alerta-info" style={{ marginTop: 18 }}>
            Planos antigos desta turma, feitos por componente (agora o plano é por disciplina):
            {antigos.map((a) => (
              <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 8 }}>
                <span>{a.nomeDisciplina}</span>
                <button className="link-acao" onClick={() => apagarAntigo(a.id)}>
                  Apagar
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
