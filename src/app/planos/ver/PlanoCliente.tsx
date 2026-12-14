"use client";

/**
 * O plano de uma disciplina: Calendário (mês / semana / dia), Plano do ano
 * (os itens com as datas) e Documentos (anual e mensal para a SEMED).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SemSessao, hojeIso, pedir } from "@/lib/prova/http";
import type { SemanaVista } from "@/lib/planos/semana";
import {
  MAX_TEXTO_PLANO,
  agenda,
  ajustarAoCalendario,
  aulasDadas,
  diasDoAno,
  datasDosItens,
  novoIdItem,
  progresso,
  segundaDaSemana,
  somarDias,
  type Calendario,
  type DocumentoPlano,
  type ItemPlano,
  type Plano,
  type RegistroAula,
} from "@/lib/planos/tipos";
import { documentoAnual, documentoMensal, mesesDoPlano, nomeMes, type DocModelo } from "@/lib/planos/documento";
import { livroPorId } from "@/lib/planos/livros";
import { Topo } from "@/components/Topo";
import { AulaCartao, rotuloDia } from "@/components/planos/AulaCartao";

type Aba = "calendario" | "ano" | "documentos";
type Modo = "mes" | "semana" | "dia";
type Doc = Required<DocumentoPlano>;
const RE_CODIGO = /^[A-Z]{2,3}\d{2}[A-Z]{2}\d{2,3}$/;
const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function ddmm(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}
function diaCurto(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return `${DIAS_CURTOS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${ddmm(iso)}`;
}

interface Resposta {
  plano: Plano;
  aulas: RegistroAula[];
  livro: { id: string; titulo: string; editora: string } | null;
  documento: Doc;
}

export default function PlanoCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const abaUrl = params.get("aba");
  const [aba, setAba] = useState<Aba>(abaUrl === "ano" || abaUrl === "documentos" ? abaUrl : "calendario");
  const [modo, setModo] = useState<Modo>(params.get("data") ? "dia" : "mes");
  const [dataSel, setDataSel] = useState(() => {
    const d = params.get("data");
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : hojeIso();
  });
  const [r, setR] = useState<Resposta | null>(null);
  const [erro, setErro] = useState("");
  const [sinc, setSinc] = useState<{ feitas: number; total: number } | null>(null);
  const sincRef = useRef(false);

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  const carregar = useCallback(async () => {
    try {
      setR(await pedir<Resposta>(`/api/planos/${id}`));
    } catch (e) {
      tratar(e);
    }
  }, [id, tratar]);

  useEffect(() => {
    if (!id) {
      router.replace("/turmas");
      return;
    }
    carregar();
  }, [id, router, carregar]);

  /** Lê o ano no Geduc em pedaços de 6 semanas (só leitura). */
  const sincronizar = useCallback(async () => {
    if (sincRef.current) return;
    sincRef.current = true;
    setErro("");
    try {
      let de: string | null = null;
      let feitas = 0;
      setSinc({ feitas: 0, total: 46 });
      for (let i = 0; i < 20; i++) {
        const x: { calendario: Calendario; proxima: string | null } = await pedir(`/api/planos/${id}/calendario`, "POST", { de, semanas: 6 });
        const bims = x.calendario.bimestres ?? [];
        const total = bims.length ? Math.ceil((Date.parse(bims[bims.length - 1].fim) - Date.parse(segundaDaSemana(bims[0].inicio))) / (7 * 864e5)) : 46;
        feitas += 6;
        setSinc({ feitas: Math.min(feitas, total), total });
        setR((v) => (v ? { ...v, plano: { ...v.plano, calendario: x.calendario } } : v));
        if (!x.proxima) break;
        de = x.proxima;
      }
    } catch (e) {
      tratar(e);
    } finally {
      sincRef.current = false;
      setSinc(null);
    }
  }, [id, tratar]);

  // primeira vez (ou calendário com mais de 7 dias): lê o ano no Geduc
  useEffect(() => {
    if (!r) return;
    const c = r.plano.calendario;
    const velho = !c.atualizadoEm || Date.now() - Date.parse(c.atualizadoEm) > 7 * 864e5;
    if (velho) sincronizar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r?.plano.id]);

  function trocarAba(a: Aba) {
    setAba(a);
    const q = new URLSearchParams(params.toString());
    q.set("aba", a);
    q.delete("data");
    router.replace(`/planos/ver?${q.toString()}`, { scroll: false });
  }

  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Planos de Aula", href: `/planos?${sufixo}` },
    { rotulo: r?.plano.nomeDisciplina ?? "Plano" },
  ];

  if (!r) {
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

  const { plano, aulas } = r;
  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <nav className="abas" aria-label="Seções do plano">
        <div className="abas-dentro">
          {(
            [
              ["calendario", "Calendário"],
              ["ano", "Plano do ano"],
              ["documentos", "Documentos"],
            ] as [Aba, string][]
          ).map(([k, rot]) => (
            <button key={k} aria-pressed={aba === k} data-ativo={aba === k || undefined} onClick={() => trocarAba(k)}>
              {rot}
            </button>
          ))}
        </div>
      </nav>

      {sinc && (
        <div className="faixa-sinc" role="status">
          <span>
            Lendo o calendário de aulas no Geduc… {sinc.feitas}/{sinc.total} semanas
          </span>
          <span className="barra-plano">
            <span style={{ width: `${Math.round((sinc.feitas / Math.max(1, sinc.total)) * 100)}%` }} />
          </span>
        </div>
      )}
      {erro && (
        <div className="conteudo conteudo-estreito" style={{ paddingBottom: 0 }}>
          <div className="alerta alerta-erro">{erro}</div>
        </div>
      )}

      {aba === "calendario" && (
        <AbaCalendario
          plano={plano}
          aulas={aulas}
          modo={modo}
          setModo={setModo}
          data={dataSel}
          setData={setDataSel}
          onMudou={carregar}
          tratar={tratar}
          sincronizando={!!sinc}
          sincronizar={sincronizar}
        />
      )}
      {aba === "ano" && (
        <AbaAno
          plano={plano}
          aulas={aulas}
          livro={r.livro}
          tratar={tratar}
          onSalvo={(x) => setR(x)}
          onApagado={() => router.replace(`/planos?${sufixo}`)}
          abrirDia={(d) => {
            setDataSel(d);
            setModo("dia");
            trocarAba("calendario");
          }}
        />
      )}
      {aba === "documentos" && <AbaDocumentos r={r} tratar={tratar} onSalvo={(x) => setR(x)} />}
    </div>
  );
}

// ======================================================================
// CALENDÁRIO
// ======================================================================

type Estado = "enviada" | "pendente" | "sem" | "outro" | "atrasada" | "prevista" | "fora";

function AbaCalendario({
  plano,
  aulas,
  modo,
  setModo,
  data,
  setData,
  onMudou,
  tratar,
  sincronizando,
  sincronizar,
}: {
  plano: Plano;
  aulas: RegistroAula[];
  modo: Modo;
  setModo: (m: Modo) => void;
  data: string;
  setData: (d: string) => void;
  onMudou: () => void;
  tratar: (e: unknown) => void;
  sincronizando: boolean;
  sincronizar: () => void;
}) {
  const hoje = hojeIso();
  const dias = useMemo(() => diasDoAno(plano.calendario, hoje), [plano.calendario, hoje]);
  const ag = useMemo(() => agenda(plano.itens, aulas, dias.datas, plano.inicio), [plano.itens, aulas, dias, plano.inicio]);

  const estadoDe = useCallback(
    (d: string): Estado | null => {
      const a = ag.get(d);
      if (!a) return null;
      const r = a.registro;
      if (r) return r.situacao === "sem_aula" ? "sem" : !r.enviadoEm ? "pendente" : r.situacao === "outro" ? "outro" : "enviada";
      if (d < plano.inicio) return "fora";
      return d < hoje ? "atrasada" : "prevista";
    },
    [ag, plano.inicio, hoje],
  );

  const atrasadas = [...ag.keys()].filter((d) => estadoDe(d) === "atrasada").length;
  const datasAula = [...ag.keys()];

  return (
    <div className="conteudo conteudo-medio">
      <div className="cal-topo">
        <div className="segmentos segmentos-3" role="tablist">
          {(
            [
              ["mes", "Mês"],
              ["semana", "Semana"],
              ["dia", "Dia"],
            ] as [Modo, string][]
          ).map(([k, rot]) => (
            <button key={k} type="button" data-ativo={modo === k || undefined} aria-pressed={modo === k} onClick={() => setModo(k)}>
              {rot}
            </button>
          ))}
        </div>
        <button className="link-acao" disabled={sincronizando} onClick={sincronizar}>
          {sincronizando ? "Atualizando…" : "Atualizar calendário"}
        </button>
      </div>

      {atrasadas > 0 && (
        <div className="alerta alerta-info">
          {atrasadas} aula{atrasadas > 1 ? "s" : ""} já passou{atrasadas > 1 ? "ram" : ""} sem confirmar. Toque no dia (em amarelo) para
          confirmar ou marcar que não teve aula.
        </div>
      )}

      {modo === "mes" && (
        <VistaMes
          plano={plano}
          ag={ag}
          estadoDe={estadoDe}
          porHorario={dias.previstasPorHorario}
          data={data}
          vazio={dias.datas.length === 0}
          abrir={(d) => {
            setData(d);
            setModo("dia");
          }}
          setData={setData}
        />
      )}
      {modo === "semana" && <VistaGeduc plano={plano} data={data} setData={setData} onMudou={onMudou} tratar={tratar} ag={ag} porHorario={dias.previstasPorHorario} />}
      {modo === "dia" && (
        <VistaGeduc plano={plano} data={data} setData={setData} onMudou={onMudou} tratar={tratar} soDia datasAula={datasAula} ag={ag} porHorario={dias.previstasPorHorario} />
      )}
    </div>
  );
}

const ROTULO_ESTADO: Record<Estado, string> = {
  enviada: "No Geduc",
  outro: "Outro conteúdo",
  pendente: "Não foi ao Geduc",
  atrasada: "Falta confirmar",
  prevista: "Prevista",
  sem: "Não teve aula",
  fora: "Antes do plano",
};

function VistaMes({
  plano,
  ag,
  estadoDe,
  porHorario,
  data,
  vazio,
  abrir,
  setData,
}: {
  plano: Plano;
  ag: ReturnType<typeof agenda>;
  estadoDe: (d: string) => Estado | null;
  porHorario: Set<string>;
  data: string;
  vazio: boolean;
  abrir: (d: string) => void;
  setData: (d: string) => void;
}) {
  const [ano, mes] = data.slice(0, 7).split("-").map(Number);
  const primeiro = new Date(Date.UTC(ano, mes - 1, 1));
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const vazios = primeiro.getUTCDay(); // domingo = 0
  const hoje = hojeIso();
  const prefixo = `${ano}-${String(mes).padStart(2, "0")}`;
  const mudarMes = (n: number) => {
    const d = new Date(Date.UTC(ano, mes - 1 + n, 1));
    setData(d.toISOString().slice(0, 10));
  };
  const bims = plano.calendario.bimestres ?? [];
  const contagem = [...ag.keys()].filter((d) => d.startsWith(prefixo) && estadoDe(d) !== "sem").length;

  return (
    <>
      <div className="nav-semana">
        <button aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
          ‹
        </button>
        <div className="rotulo">
          {MESES[mes - 1]} {ano}
          <small>{contagem ? `${contagem} aula${contagem > 1 ? "s" : ""}` : "sem aulas"}</small>
        </div>
        <button aria-label="Próximo mês" onClick={() => mudarMes(1)}>
          ›
        </button>
      </div>
      {vazio && <div className="alerta alerta-info">O calendário ainda não foi lido do Geduc. Ele aparece aqui assim que a leitura terminar.</div>}
      <div className="mes-grade" role="grid">
        {DIAS_CURTOS.map((d) => (
          <span key={d} className="mes-cab">
            {d}
          </span>
        ))}
        {Array.from({ length: vazios }, (_, i) => (
          <span key={`v${i}`} />
        ))}
        {Array.from({ length: diasNoMes }, (_, i) => {
          const d = `${prefixo}-${String(i + 1).padStart(2, "0")}`;
          const est = estadoDe(d);
          const a = ag.get(d);
          const item = a?.registro?.situacao === "dada" ? plano.itens.find((x) => x.id === a.registro!.itemId) : !a?.registro ? a?.sugestao?.item : null;
          const ferias = bims.length > 0 && !bims.some((b) => b.inicio <= d && d <= b.fim);
          return (
            <button
              key={d}
              className="mes-dia"
              data-estado={est ?? undefined}
              data-hoje={d === hoje || undefined}
              data-horario={porHorario.has(d) || undefined}
              data-ferias={(!est && ferias) || undefined}
              disabled={!est}
              onClick={() => abrir(d)}
              aria-label={`${rotuloDia(d)}${est ? ` — ${ROTULO_ESTADO[est]}${item ? `: ${item.titulo}` : ""}` : ""}`}
            >
              <span className="n">{i + 1}</span>
              {est && <span className="marca">{item ? item.titulo.replace(/^Cap\. \d+ · /, "") : ROTULO_ESTADO[est]}</span>}
            </button>
          );
        })}
      </div>
      <div className="legenda-cal">
        {(["enviada", "atrasada", "prevista", "pendente", "sem"] as Estado[]).map((e) => (
          <span key={e} data-estado={e}>
            <i /> {ROTULO_ESTADO[e]}
          </span>
        ))}
        {porHorario.size > 0 && (
          <span data-estado="prevista" data-horario>
            <i /> Pelo seu horário (o Geduc ainda não abriu)
          </span>
        )}
      </div>
    </>
  );
}

/** Semana ou dia, lidos ao vivo do Geduc (com os botões de confirmar). */
function VistaGeduc({
  plano,
  data,
  setData,
  onMudou,
  tratar,
  soDia = false,
  datasAula = [],
  ag,
  porHorario,
}: {
  plano: Plano;
  data: string;
  setData: (d: string) => void;
  onMudou: () => void;
  tratar: (e: unknown) => void;
  soDia?: boolean;
  datasAula?: string[];
  ag: ReturnType<typeof agenda>;
  porHorario: Set<string>;
}) {
  const segunda = segundaDaSemana(data);
  const [semana, setSemana] = useState<SemanaVista | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const pedidoRef = useRef(0);

  const carregar = useCallback(async () => {
    const n = ++pedidoRef.current;
    setCarregando(true);
    setErro("");
    try {
      const d = await pedir<{ semana: SemanaVista }>(`/api/planos/${plano.id}/aulas?data=${segunda}`);
      if (n === pedidoRef.current) setSemana(d.semana);
    } catch (e) {
      if (n !== pedidoRef.current) return;
      setSemana(null);
      if (e instanceof SemSessao) tratar(e);
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    } finally {
      if (n === pedidoRef.current) setCarregando(false);
    }
  }, [plano.id, segunda, tratar]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const hojeSeg = segundaDaSemana(hojeIso());
  const ordenadas = [...new Set(datasAula)].sort();
  const anterior = [...ordenadas].reverse().find((d) => d < data);
  const proxima = ordenadas.find((d) => d > data);
  const aulasVistas = semana ? (soDia ? semana.aulas.filter((a) => a.data === data) : semana.aulas) : [];
  // dias que o Geduc ainda não abriu, previstos pelo horário: mostra o que vem, sem botões
  const previstos = [...porHorario]
    .filter((d) => (soDia ? d === data : d >= segunda && d <= somarDias(segunda, 6)))
    .filter((d) => !aulasVistas.some((a) => a.data === d))
    .sort();

  return (
    <>
      <div className="nav-semana">
        {soDia ? (
          <button aria-label="Aula anterior" disabled={!anterior} onClick={() => anterior && setData(anterior)}>
            ‹
          </button>
        ) : (
          <button aria-label="Semana anterior" onClick={() => setData(somarDias(segunda, -7))}>
            ‹
          </button>
        )}
        <div className="rotulo">
          {soDia ? rotuloDia(data) : `Semana de ${ddmm(segunda)} a ${ddmm(somarDias(segunda, 5))}`}
          <small>
            {soDia ? (
              data === hojeIso() ? "hoje" : <button className="link-acao" onClick={() => setData(hojeIso())}>ir para hoje</button>
            ) : segunda === hojeSeg ? (
              "esta semana"
            ) : (
              <button className="link-acao" onClick={() => setData(hojeIso())}>
                voltar para esta semana
              </button>
            )}
          </small>
        </div>
        {soDia ? (
          <button aria-label="Próxima aula" disabled={!proxima} onClick={() => proxima && setData(proxima)}>
            ›
          </button>
        ) : (
          <button aria-label="Próxima semana" onClick={() => setData(somarDias(segunda, 7))}>
            ›
          </button>
        )}
      </div>

      {erro && <div className="alerta alerta-erro">{erro}</div>}
      {carregando ? (
        <div className="centro">
          <div className="spinner" />
          <p>Lendo o Geduc…</p>
        </div>
      ) : semana && aulasVistas.length === 0 && previstos.length === 0 ? (
        <div className="vazio">
          <h2>{soDia ? "Sem aula neste dia" : "Sem aula nesta semana"}</h2>
          <p>O Geduc não tem aula sua de {plano.nomeDisciplina} {soDia ? "neste dia" : "nesta semana"} (feriado, folga ou fora do horário).</p>
        </div>
      ) : semana ? (
        <div className="lista-aulas">
          {[...aulasVistas.map((a) => ({ d: a.data, a })), ...previstos.map((d) => ({ d, a: null }))]
            .sort((x, y) => x.d.localeCompare(y.d))
            .map(({ d, a }) =>
              a ? (
                <AulaCartao
                  key={d}
                  aula={a}
                  planoId={plano.id}
                  itens={plano.itens}
                  habilidades={semana.habilidades}
                  onMudou={() => {
                    onMudou();
                    carregar();
                  }}
                />
              ) : (
                <AulaPrevista key={d} data={d} item={ag.get(d)?.sugestao ?? null} />
              ),
            )}
        </div>
      ) : null}
    </>
  );
}

/** Dia previsto pelo horário (o Geduc ainda não abriu): só mostra o que vem. */
function AulaPrevista({ data, item }: { data: string; item: { item: ItemPlano; aula: number; de: number } | null }) {
  return (
    <div className="aula-plano" data-estado="prevista">
      <div className="aula-topo">
        <span className="dia">{rotuloDia(data)}</span>
        <span className="tag tag-neutra">prevista</span>
      </div>
      {item ? (
        <div className="conteudo-aula">
          <span className="item">
            {item.item.titulo}
            {item.de > 1 && <small>aula {item.aula} de {item.de}</small>}
          </span>
          <dl>
            <dt>Habilidade BNCC</dt>
            <dd>
              <span className="codigo-bncc">{item.item.habilidade}</span>
            </dd>
            <dt>Unidade temática</dt>
            <dd>{item.item.utematica}</dd>
            <dt>Objeto do conhecimento</dt>
            <dd>{item.item.objcon}</dd>
          </dl>
        </div>
      ) : (
        <p className="secao-sub" style={{ margin: 0 }}>O plano acabou antes deste dia.</p>
      )}
      <p className="dica-campo" style={{ margin: 0 }}>
        Previsto pelo seu horário. O Geduc ainda não abriu este dia — quando abrir, aparece aqui para confirmar.
      </p>
    </div>
  );
}

// ======================================================================
// PLANO DO ANO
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
  abrirDia,
}: {
  plano: Plano;
  aulas: RegistroAula[];
  livro: { titulo: string; editora: string } | null;
  tratar: (e: unknown) => void;
  onSalvo: (r: Resposta) => void;
  onApagado: () => void;
  abrirDia: (d: string) => void;
}) {
  const [itens, setItens] = useState<ItemPlano[]>(plano.itens);
  const [inicio, setInicio] = useState(plano.inicio);
  const [sujo, setSujo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");

  const hoje = hojeIso();
  const dias = useMemo(() => diasDoAno(plano.calendario, hoje), [plano.calendario, hoje]);
  const doCal = dias.datas;
  const ag = useMemo(() => agenda(itens, aulas, doCal, inicio), [itens, aulas, doCal, inicio]);
  const datas = useMemo(() => datasDosItens(ag), [ag]);
  const dadas = useMemo(() => aulasDadas(aulas), [aulas]);
  const prog = progresso(itens, aulas);
  const invalidos = itens.filter((i) => i.habilidade && !RE_CODIGO.test(i.habilidade)).length;
  const bims = plano.calendario.bimestres ?? [];
  const temCalendario = doCal.length > 0;
  const aulasDisponiveis = doCal.filter((d) => d >= inicio).length;
  const diasPorBim = useMemo(() => {
    const m: Record<number, number> = {};
    bims.forEach((b, i) => (m[i + 1] = doCal.filter((d) => d >= b.inicio && d <= b.fim && d >= inicio).length));
    return m;
  }, [bims, doCal, inicio]);
  const semData = itens.filter((i) => (datas.get(i.id)?.length ?? 0) < i.aulas && (dadas.get(i.id) ?? 0) < i.aulas).length;
  const atual = [...ag.entries()].find(([d, a]) => d >= hoje && !a.registro && a.sugestao)?.[1].sugestao?.item.id ?? null;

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
    setAberto(null);
  }
  function adicionar(bimestre: number) {
    const novo: ItemPlano = { id: novoIdItem(), bimestre, titulo: "Novo conteúdo", habilidade: "", utematica: "", objcon: "", aulas: 1 };
    mudar([...itens, novo]);
    setAberto(novo.id);
  }

  async function salvar() {
    setSalvando(true);
    setMsg("");
    try {
      const d = await pedir<Resposta>(`/api/planos/${plano.id}`, "PATCH", { itens, inicio });
      setItens(d.plano.itens);
      setInicio(d.plano.inicio);
      setSujo(false);
      setMsg("Plano salvo.");
      onSalvo(d);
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

  return (
    <div className="conteudo conteudo-medio" style={{ paddingBottom: sujo ? 120 : undefined }}>
      <div className="resumo-plano">
        <div>
          <h1 className="secao-titulo">{plano.nomeDisciplina}</h1>
          <p className="secao-sub">
            {plano.nomeTurma}
            {livro ? ` · ${livro.titulo} (${livro.editora})` : ""}
          </p>
        </div>
        <div className="numeros-plano">
          <span>
            <b>{prog.dadas}</b> de {prog.total} aulas dadas
          </span>
          {temCalendario && (
            <span>
              <b>{aulasDisponiveis}</b> aulas no calendário
            </span>
          )}
        </div>
      </div>

      {msg && <div className="alerta alerta-ok">{msg}</div>}
      {!temCalendario && <div className="alerta alerta-info">As datas aparecem quando terminar a leitura do calendário no Geduc.</div>}
      {temCalendario &&
        [1, 2, 3, 4]
          .filter((b) => bims[b - 1] && itens.filter((i) => i.bimestre === b).length > (diasPorBim[b] ?? 0))
          .map((b) => (
            <div className="alerta alerta-info" key={`cheio-${b}`}>
              No {b}º bimestre há {itens.filter((i) => i.bimestre === b).length} conteúdos para {diasPorBim[b] ?? 0} dias de aula: mesmo com
              1 aula cada, não cabe. Junte ou remova alguns conteúdos desse bimestre.
            </div>
          ))}
      {temCalendario && semData > 0 && (
        <div className="alerta alerta-info">
          O plano tem {prog.total} aulas, mas o calendário tem {aulasDisponiveis}: {semData} conteúdo{semData > 1 ? "s" : ""} fica
          {semData > 1 ? "m" : ""} sem data.
          <button
            className="btn btn-fantasma btn-auto"
            style={{ marginTop: 10 }}
            onClick={() => {
              mudar(ajustarAoCalendario(itens, diasPorBim, dadas));
              setMsg("");
            }}
          >
            Ajustar ao calendário
          </button>
          <span className="dica-campo">Reparte as aulas de cada bimestre pelos dias que ele tem (cada conteúdo fica com pelo menos 1). Depois é só salvar.</span>
        </div>
      )}

      <div className="campo" style={{ maxWidth: 260 }}>
        <label htmlFor="inicio">O plano começa a valer em</label>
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
        const iv = bims[b - 1];
        const noCal = iv ? diasPorBim[b] ?? 0 : null;
        return (
          <section className="bimestre-plano" key={b}>
            <h2>
              {b}º bimestre
              <small>
                {iv ? `${ddmm(iv.inicio)} a ${ddmm(iv.fim)} · ` : ""}
                {total} aula{total !== 1 ? "s" : ""} planejada{total !== 1 ? "s" : ""}
                {noCal !== null ? ` · ${noCal} no calendário` : ""}
              </small>
            </h2>
            <div className="itens-plano">
              {doBim.map((it, k) => {
                const ds = datas.get(it.id) ?? [];
                const d = dadas.get(it.id) ?? 0;
                const feito = d >= it.aulas;
                const faltaData = !feito && ds.length < it.aulas && temCalendario;
                const estado = feito ? "feito" : it.id === atual ? "atual" : ds.some((x) => x.previsto && x.data < hoje) ? "atrasado" : "futuro";
                return (
                  <article className="item-plano" key={it.id} data-estado={estado}>
                    <button className="item-cabeca" onClick={() => setAberto(aberto === it.id ? null : it.id)} aria-expanded={aberto === it.id}>
                      <span className="tit">{it.titulo}</span>
                      <span className="meta">
                        <span className="codigo-bncc">{it.habilidade || "sem BNCC"}</span>
                        <span>
                          {it.aulas} aula{it.aulas > 1 ? "s" : ""}
                        </span>
                        {feito && <span className="tag tag-ok">dado</span>}
                        {estado === "atual" && <span className="tag tag-nova">agora</span>}
                      </span>
                    </button>
                    <div className="datas-item">
                      {ds.map((x) => (
                        <button
                          key={x.data}
                          className="chip-data"
                          data-previsto={x.previsto || undefined}
                          data-atrasado={(x.previsto && x.data < hoje) || undefined}
                          onClick={() => abrirDia(x.data)}
                          title={x.previsto ? "previsto" : "dado"}
                        >
                          {!x.previsto && "✓ "}
                          {diaCurto(x.data)}
                        </button>
                      ))}
                      {faltaData && <span className="chip-data" data-sem>sem data no ano</span>}
                    </div>
                    {aberto === it.id && (
                      <div className="item-editor">
                        <div className="campo">
                          <label htmlFor={`t-${it.id}`}>Título</label>
                          <input id={`t-${it.id}`} maxLength={200} value={it.titulo} onChange={(e) => editar(it.id, { titulo: e.target.value })} />
                        </div>
                        <div className="campos-lado">
                          <div className="campo">
                            <label>Aulas</label>
                            <div className="passo-num">
                              <button type="button" aria-label="Menos uma aula" onClick={() => editar(it.id, { aulas: Math.max(1, it.aulas - 1) })}>
                                −
                              </button>
                              <input value={it.aulas} readOnly aria-label="Aulas" />
                              <button type="button" aria-label="Mais uma aula" onClick={() => editar(it.id, { aulas: Math.min(60, it.aulas + 1) })}>
                                +
                              </button>
                            </div>
                          </div>
                          <div className="campo">
                            <label htmlFor={`h-${it.id}`}>Habilidade BNCC</label>
                            <input
                              id={`h-${it.id}`}
                              list={`hl-${it.id}`}
                              maxLength={12}
                              placeholder="EF09LP05"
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
                          </div>
                        </div>
                        {it.habilidade && !RE_CODIGO.test(it.habilidade) && <span className="dica-campo">Código inválido (formato EF09LP05).</span>}
                        {it.habilidades && it.habilidades.length > 1 && <span className="dica-campo">Do livro: {it.habilidades.join(", ")}</span>}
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
                          <label htmlFor={`u-${it.id}`}>Unidade temática (vai ao Geduc)</label>
                          <textarea id={`u-${it.id}`} maxLength={MAX_TEXTO_PLANO} value={it.utematica} onChange={(e) => editar(it.id, { utematica: e.target.value })} />
                        </div>
                        <div className="campo">
                          <label htmlFor={`o-${it.id}`}>Objeto do conhecimento (vai ao Geduc)</label>
                          <textarea id={`o-${it.id}`} maxLength={MAX_TEXTO_PLANO} value={it.objcon} onChange={(e) => editar(it.id, { objcon: e.target.value })} />
                        </div>
                        <div className="mini-acoes">
                          <button disabled={k === 0} onClick={() => mover(it.id, -1)}>
                            ↑ Antes
                          </button>
                          <button disabled={k === doBim.length - 1} onClick={() => mover(it.id, 1)}>
                            ↓ Depois
                          </button>
                          <button className="perigo" onClick={() => remover(it)}>
                            Remover
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            <button className="add-item" onClick={() => adicionar(b)}>
              + Adicionar conteúdo no {b}º bimestre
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
            {invalidos > 0 && <p className="dica-campo" style={{ margin: "0 0 6px" }}>{invalidos} conteúdo(s) com código BNCC inválido.</p>}
            <button className="btn" onClick={salvar} disabled={salvando || invalidos > 0 || !inicio}>
              {salvando ? "Salvando…" : "Salvar alterações"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ======================================================================
// DOCUMENTOS (SEMED)
// ======================================================================

const CAMPOS_CABECALHO: [keyof Doc, string][] = [
  ["secretaria", "Secretaria"],
  ["escola", "Escola"],
  ["endereco", "Endereço"],
  ["contato", "Telefone / e-mail"],
  ["professor", "Professor(a)"],
  ["cpf", "CPF"],
  ["turno", "Turno"],
];
const CAMPOS_ANUAL: [keyof Doc, string, boolean][] = [
  ["titulo", "Título", false],
  ["unidadesTematicas", "Unidades temáticas / práticas de linguagem", true],
  ["objetivos", "Objetivos (um por linha)", true],
  ["metodos", "Métodos / estratégias (um por linha)", true],
  ["avaliacao", "Avaliação (um por linha)", true],
  ["referencias", "Referências bibliográficas", true],
  ["atividades", "Atividades permanentes (uma por linha)", true],
  ["recursos", "Recursos utilizados (um por linha)", true],
  ["observacao", "Observação", true],
];

async function baixar(doc: DocModelo, formato: "docx" | "pdf") {
  const blob = formato === "docx" ? (await import("@/lib/planos/docx")).gerarDocx(doc) : await (await import("@/lib/planos/pdfDoc")).gerarPdf(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${doc.nomeArquivo}.${formato}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function AbaDocumentos({ r, tratar, onSalvo }: { r: Resposta; tratar: (e: unknown) => void; onSalvo: (r: Resposta) => void }) {
  const { plano, aulas } = r;
  const [doc, setDoc] = useState<Doc>(r.documento);
  const [sujo, setSujo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [gerando, setGerando] = useState("");
  const meses = useMemo(() => mesesDoPlano(plano, aulas), [plano, aulas]);
  const [mes, setMes] = useState(() => {
    const atual = hojeIso().slice(0, 7);
    return meses.includes(atual) ? atual : meses[meses.length - 1] ?? atual;
  });
  const livro = livroPorId(plano.livro);
  const semEscola = !doc.escola.trim() || !doc.professor.trim();

  function campo(k: keyof Doc, v: string) {
    setDoc((d) => ({ ...d, [k]: v }));
    setSujo(true);
    setMsg("");
  }

  async function salvar(): Promise<boolean> {
    setSalvando(true);
    try {
      const x = await pedir<Resposta>(`/api/planos/${plano.id}`, "PATCH", { documento: doc });
      setDoc(x.documento);
      setSujo(false);
      setMsg("Dados salvos.");
      onSalvo(x);
      return true;
    } catch (e) {
      tratar(e);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function gerar(tipo: "anual" | "mensal", formato: "docx" | "pdf") {
    if (sujo && !(await salvar())) return;
    setGerando(`${tipo}-${formato}`);
    try {
      const m = tipo === "anual" ? documentoAnual(plano, livro, doc) : documentoMensal(plano, aulas, mes, doc);
      await baixar(m, formato);
    } catch (e) {
      tratar(e);
    } finally {
      setGerando("");
    }
  }

  const botoes = (tipo: "anual" | "mensal", desab = false) => (
    <div className="campos-lado">
      <button className="btn" disabled={!!gerando || desab} onClick={() => gerar(tipo, "docx")}>
        {gerando === `${tipo}-docx` ? "Gerando…" : "Baixar Word"}
      </button>
      <button className="btn btn-fantasma" disabled={!!gerando || desab} onClick={() => gerar(tipo, "pdf")}>
        {gerando === `${tipo}-pdf` ? "Gerando…" : "Baixar PDF"}
      </button>
    </div>
  );

  return (
    <div className="conteudo conteudo-medio" style={{ paddingBottom: sujo ? 120 : undefined }}>
      <h1 className="secao-titulo">Documentos</h1>
      <p className="secao-sub">Para entregar à SEMED. Saem do mesmo plano; o Word dá para ajustar antes de entregar.</p>

      {semEscola && <div className="alerta alerta-info">Preencha a escola e o seu nome em “Cabeçalho” — fica salvo para os próximos planos.</div>}
      {msg && <div className="alerta alerta-ok">{msg}</div>}

      <div className="docs-grade">
        <div className="cartao-plano">
          <span className="titulo">Plano anual</span>
          <span className="meta">
            Modelo da SEMED: unidades temáticas, conteúdos por bimestre, objetivos, métodos, avaliação, referências e recursos.
          </span>
          {botoes("anual")}
        </div>
        <div className="cartao-plano">
          <span className="titulo">Plano mensal</span>
          <span className="meta">As aulas do mês com data, habilidade BNCC, unidade temática e objeto do conhecimento.</span>
          <div className="campo" style={{ margin: "4px 0 2px" }}>
            <label htmlFor="mes">Mês</label>
            <select id="mes" value={mes} onChange={(e) => setMes(e.target.value)} disabled={!meses.length}>
              {!meses.length && <option value={mes}>sem aulas no calendário ainda</option>}
              {meses.map((m) => (
                <option key={m} value={m}>
                  {nomeMes(m)}
                </option>
              ))}
            </select>
          </div>
          {botoes("mensal", !meses.length)}
        </div>
      </div>

      <details className="dobra" open={semEscola}>
        <summary>Cabeçalho (escola e professor)</summary>
        {CAMPOS_CABECALHO.map(([k, rot]) => (
          <div className="campo" key={k}>
            <label htmlFor={`d-${k}`}>{rot}</label>
            <input id={`d-${k}`} value={doc[k]} maxLength={300} onChange={(e) => campo(k, e.target.value)} />
          </div>
        ))}
        <div className="campos-lado">
          <div className="campo">
            <label htmlFor="d-inicio">Início do ano letivo</label>
            <input id="d-inicio" type="date" value={doc.inicio} onChange={(e) => campo("inicio", e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="d-fim">Fim do ano letivo</label>
            <input id="d-fim" type="date" value={doc.fim} onChange={(e) => campo("fim", e.target.value)} />
          </div>
        </div>
      </details>

      <details className="dobra">
        <summary>Textos do plano anual</summary>
        {CAMPOS_ANUAL.map(([k, rot, grande]) => (
          <div className="campo" key={k}>
            <label htmlFor={`d-${k}`}>{rot}</label>
            {grande ? (
              <textarea id={`d-${k}`} rows={k === "objetivos" ? 10 : 5} value={doc[k]} onChange={(e) => campo(k, e.target.value)} />
            ) : (
              <input id={`d-${k}`} value={doc[k]} maxLength={300} onChange={(e) => campo(k, e.target.value)} />
            )}
          </div>
        ))}
      </details>

      {sujo && (
        <div className="barra-fixa">
          <div className="dentro">
            <button className="btn" onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando…" : "Salvar dados do documento"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
