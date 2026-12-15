"use client";

/**
 * ENVIAR AO GEDUC — lança as notas da prova na tela "Registrar Notas".
 *
 * O professor escolhe o componente curricular (vem o da prova), o bimestre e
 * em qual das notas (Nota 1…4) a prova entra, confere aluno por aluno (nota do
 * SIEG × o que já está no Geduc) e envia. O servidor recalcula as notas,
 * recarrega a grade do Geduc na hora, troca só a coluna escolhida e confere
 * relendo.
 *
 * NOTA AJUSTADA: tocando na nota, o professor digita a nota final do aluno
 * (ponto extra, segunda chamada de quem faltou, discursiva que ele não lançou
 * no SIEG). Ela vai ao Geduc no lugar da do cartão e fica guardada na prova
 * (vale também no boletim; um reenvio não apaga o ajuste).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pedir } from "@/lib/prova/http";
import { TODOS_COMPONENTES, formatarNota } from "@/lib/prova/tipos";

interface Linha {
  numero: number;
  nome: string;
  idAluno: string;
  /** nota do cartão (null: sem cartão ou falta a discursiva) */
  notaProva: number | null;
  temCartao: boolean;
  /** corrigido, mas falta a nota das discursivas: não vai nota parcial ao Geduc */
  faltaDiscursiva?: boolean;
  /** nota final digitada pelo professor (guardada na prova) */
  ajuste: number | null;
  geduc: string[] | null;
  transferido: boolean;
}

interface Dados {
  componentes: { id: string; nome: string }[];
  componente: string;
  bimestres: { id: string; nome: string }[];
  bimestre: string;
  colunas: { id: string; nome: string }[];
  notaMaxima: number;
  linhas: Linha[];
  preenchidas: number[];
}

interface Resultado {
  mensagem: string;
  gravadas: number;
  esperadas: number;
  divergentes: string[];
}

function notaGeduc(v: string | undefined): string {
  if (!v) return "";
  const n = Number(v);
  return Number.isFinite(n) ? formatarNota(n) : v;
}

/** "7,5" / "7.5" → 7.5; vazio → null; inválido → NaN. */
function lerNota(t: string): number | null {
  const v = t.trim().replace(",", ".");
  if (!v) return null;
  return /^\d{1,3}(\.\d{0,2})?$/.test(v) ? Number(v) : NaN;
}

function bimCurto(nome: string): string {
  return nome.replace(/\s*BIMESTRE/i, "º bim.").replace("ºº", "º");
}

export function EnviarGeduc({
  provaId,
  valorProva,
  gabaritoCompleto,
  onFechar,
  onSemSessao,
  onEnviou,
  trabalho = false,
}: {
  provaId: string;
  /** trabalho: a nota é a digitada (não há cartão nem "nota da prova") */
  trabalho?: boolean;
  valorProva: number;
  gabaritoCompleto: boolean;
  onFechar: () => void;
  onSemSessao: (e: unknown) => void;
  /** depois de enviar: os ajustes e o componente mudaram na prova */
  onEnviou?: () => void;
}) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [coluna, setColuna] = useState(0);
  const [fora, setFora] = useState<Set<string>>(new Set());
  /** nº do aluno → nota final ajustada (o que vai ser gravado no envio) */
  const [ajustes, setAjustes] = useState<Record<string, number>>({});
  const [ajustesSalvos, setAjustesSalvos] = useState<Record<string, number>>({});
  const [editando, setEditando] = useState<number | null>(null);
  const [textoNota, setTextoNota] = useState("");
  const [erroNota, setErroNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState("");
  // a função muda a cada render do pai; a ref evita recarregar o Geduc à toa
  const semSessaoRef = useRef(onSemSessao);
  semSessaoRef.current = onSemSessao;

  const carregar = useCallback(
    async (alvo: { bimestre?: string; componente?: string } = {}, reiniciarAjustes = false) => {
      setCarregando(true);
      setErro("");
      setResultado(null);
      setEditando(null);
      try {
        const q = new URLSearchParams();
        if (alvo.bimestre) q.set("bimestre", alvo.bimestre);
        if (alvo.componente) q.set("componente", alvo.componente);
        const d = await pedir<Dados>(`/api/provas/${provaId}/geduc${q.toString() ? `?${q}` : ""}`);
        setDados(d);
        // coluna sugerida: a primeira ainda vazia na turma
        const vazia = d.preenchidas.findIndex((n) => n === 0);
        setColuna(vazia >= 0 ? vazia : 0);
        setFora(new Set());
        if (reiniciarAjustes) {
          const a: Record<string, number> = {};
          for (const l of d.linhas) if (l.ajuste !== null) a[String(l.numero)] = l.ajuste;
          setAjustes(a);
          setAjustesSalvos(a);
        }
      } catch (e) {
        semSessaoRef.current(e);
        setErro(e instanceof Error ? e.message : "Não consegui abrir as notas no Geduc.");
      } finally {
        setCarregando(false);
      }
    },
    [provaId],
  );

  useEffect(() => {
    carregar({}, true);
  }, [carregar]);

  const ajustesMudaram = useMemo(() => {
    const a = Object.entries(ajustes);
    return a.length !== Object.keys(ajustesSalvos).length || a.some(([k, v]) => ajustesSalvos[k] !== v);
  }, [ajustes, ajustesSalvos]);

  const fechar = useCallback(() => {
    if (enviando) return;
    if (ajustesMudaram && !window.confirm("As notas que você ajustou só ficam guardadas quando você envia. Fechar e descartar?")) return;
    onFechar();
  }, [enviando, ajustesMudaram, onFechar]);

  // fecha com Esc (se estiver digitando uma nota, Esc só cancela a edição)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editando !== null) setEditando(null);
      else fechar();
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [editando, fechar]);

  const passaDoMaximo = !!dados && valorProva > dados.notaMaxima;

  /** O que acontece com cada aluno na coluna escolhida. */
  const situacoes = useMemo(() => {
    if (!dados) return [];
    return dados.linhas.map((l) => {
      const atual = l.geduc?.[coluna] ?? "";
      const ajuste = ajustes[String(l.numero)];
      const ajustada = !trabalho && ajuste !== undefined;
      const nota = ajuste !== undefined ? ajuste : l.notaProva;
      // fora do Geduc ou transferido: nem dá para ajustar
      const editavel = !!l.idAluno && !!l.geduc && !l.transferido;
      let motivo = "";
      if (!l.idAluno || !l.geduc) motivo = "não está no Geduc";
      else if (l.transferido) motivo = "transferido";
      else if (nota === null) motivo = l.faltaDiscursiva ? "falta a discursiva" : trabalho ? "sem nota" : "sem cartão";
      const pode = !motivo;
      const vai = pode && !fora.has(l.idAluno);
      const igual = pode && atual !== "" && Math.abs(Number(atual) - (nota ?? -1)) < 0.001;
      const substitui = vai && atual !== "" && !igual;
      // o que a nota da prova era, para mostrar ao lado da ajustada
      const daProva = l.notaProva !== null ? formatarNota(l.notaProva) : l.faltaDiscursiva ? "sem discursiva" : "sem cartão";
      return { l, atual, nota, ajustada, daProva, editavel, motivo, pode, vai, igual, substitui };
    });
  }, [dados, coluna, fora, ajustes, trabalho]);

  const vao = situacoes.filter((s) => s.vai);
  const substituem = vao.filter((s) => s.substitui).length;
  const nomeColuna = dados?.colunas[coluna]?.nome ?? "";
  const nomeBim = dados ? bimCurto(dados.bimestres.find((b) => b.id === dados.bimestre)?.nome ?? "") : "";
  const nAjustadas = situacoes.filter((s) => s.ajustada).length;
  const todos = dados?.componente === TODOS_COMPONENTES;

  function abrirEdicao(numero: number, nota: number | null) {
    setEditando(numero);
    setTextoNota(nota === null ? "" : formatarNota(nota));
    setErroNota("");
  }

  /** Confirma a nota digitada: igual à da prova (ou vazia) desfaz o ajuste. */
  function confirmarNota(l: Linha) {
    if (!dados) return;
    const n = lerNota(textoNota);
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > dados.notaMaxima)) {
      setErroNota(`Digite uma nota de 0 a ${formatarNota(dados.notaMaxima)}.`);
      return;
    }
    const k = String(l.numero);
    setAjustes((a) => {
      const b = { ...a };
      if (n === null || (l.notaProva !== null && Math.abs(n - l.notaProva) < 0.001)) delete b[k];
      else b[k] = Math.round(n * 100) / 100;
      return b;
    });
    // quem ganhou nota agora entra marcado
    if (n !== null) setFora((f) => {
      if (!f.has(l.idAluno)) return f;
      const g = new Set(f);
      g.delete(l.idAluno);
      return g;
    });
    setEditando(null);
  }

  function voltarNotaProva(l: Linha) {
    setAjustes((a) => {
      const b = { ...a };
      delete b[String(l.numero)];
      return b;
    });
    setEditando(null);
  }

  async function enviar() {
    if (!dados || vao.length === 0) return;
    if (
      substituem > 0 &&
      !window.confirm(
        `${substituem} ${substituem === 1 ? "aluno já tem" : "alunos já têm"} nota na ${nomeColuna} do ${nomeBim}${todos ? " (em algum dos componentes)" : ""}. Substituir pela nota desta prova?`,
      )
    ) {
      return;
    }
    setEnviando(true);
    setErro("");
    try {
      const r = await pedir<Resultado & { ok: boolean }>(`/api/provas/${provaId}/geduc`, "POST", {
        componente: dados.componente,
        bimestre: dados.bimestre,
        coluna,
        alunos: vao.map((s) => s.l.idAluno),
        ajustes,
      });
      // os ajustes ficaram guardados na prova
      setAjustesSalvos(ajustes);
      onEnviou?.();
      // relê para mostrar o que ficou no Geduc (sem perder a coluna escolhida)
      const d = await pedir<Dados>(`/api/provas/${provaId}/geduc?bimestre=${dados.bimestre}&componente=${dados.componente}`);
      setDados(d);
      setResultado(r);
    } catch (e) {
      semSessaoRef.current(e);
      setErro(e instanceof Error ? e.message : "Não consegui enviar ao Geduc.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="painel-leitura" role="dialog" aria-label="Enviar notas ao Geduc" onClick={(e) => e.target === e.currentTarget && fechar()}>
      <div className="painel-dentro painel-geduc">
        <div className="painel-cabeca">
          <div className="painel-aluno">
            <h2 className="secao-titulo" style={{ margin: 0 }}>
              Enviar ao Geduc
            </h2>
            <p className="secao-sub" style={{ margin: "4px 0 0" }}>
              Vai para Registrar Notas. Depois, faça o Fechamento Bimestral no Geduc para sair no boletim.
            </p>
          </div>
          <button className="link-acao" onClick={fechar} disabled={enviando}>
            Fechar
          </button>
        </div>

        {!gabaritoCompleto && <div className="alerta alerta-erro">Complete o gabarito antes de enviar as notas.</div>}
        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {carregando && !dados ? (
          <div className="centro" style={{ padding: "40px 0" }}>
            <div className="spinner" />
            <p>Abrindo as notas no Geduc…</p>
          </div>
        ) : dados ? (
          <>
            <div className="campo">
              <label htmlFor="g-componente">Componente curricular</label>
              <select
                id="g-componente"
                value={dados.componente}
                disabled={carregando || enviando || dados.componentes.length < 2}
                onChange={(e) => carregar({ bimestre: dados.bimestre, componente: e.target.value })}
              >
                {!dados.componentes.some((c) => c.id === dados.componente) && (
                  <option value={dados.componente}>Componente da prova</option>
                )}
                {dados.componentes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              {todos && (
                <span className="dica-campo">
                  A nota vai para{" "}
                  {dados.componentes
                    .filter((c) => c.id !== TODOS_COMPONENTES)
                    .map((c) => c.nome)
                    .join(" e ")}
                  , na mesma coluna. A lista mostra a nota que já estiver lançada em algum deles.
                </span>
              )}
            </div>

            <div className="campo">
              <label>Bimestre</label>
              <div className="segmentos">
                {dados.bimestres.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-ativo={dados.bimestre === b.id || undefined}
                    aria-pressed={dados.bimestre === b.id}
                    disabled={carregando || enviando}
                    onClick={() => carregar({ bimestre: b.id, componente: dados.componente })}
                  >
                    {bimCurto(b.nome)}
                  </button>
                ))}
              </div>
            </div>

            <div className="campo">
              <label>Em qual nota do Geduc esta prova entra?</label>
              <div className="segmentos segmentos-coluna" style={{ gridTemplateColumns: `repeat(${dados.colunas.length}, 1fr)` }}>
                {dados.colunas.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    data-ativo={coluna === i || undefined}
                    aria-pressed={coluna === i}
                    disabled={carregando || enviando}
                    onClick={() => setColuna(i)}
                  >
                    {c.nome}
                    <small>{dados.preenchidas[i] ? `${dados.preenchidas[i]} com nota` : "vazia"}</small>
                  </button>
                ))}
              </div>
            </div>

            {passaDoMaximo && (
              <div className="alerta alerta-erro">
                {trabalho ? "O trabalho" : "A prova"} vale {formatarNota(valorProva)}, mas no Geduc cada nota vai até {formatarNota(dados.notaMaxima)}.
                {trabalho ? "Mude o valor do trabalho." : "Mude o valor da prova no Gabarito."}
              </div>
            )}

            {resultado && (
              <div className={resultado.divergentes.length ? "alerta alerta-erro" : "alerta alerta-ok"} role="status">
                {resultado.divergentes.length === 0 ? (
                  <>
                    <b>Notas gravadas no Geduc.</b> Conferi relendo: {resultado.gravadas} de {resultado.esperadas} estão lá.
                  </>
                ) : (
                  <>
                    <b>
                      {resultado.gravadas} de {resultado.esperadas} conferidas.
                    </b>{" "}
                    Não apareceram no Geduc: {resultado.divergentes.join(", ")}.
                  </>
                )}
              </div>
            )}

            {!trabalho && <p className="dica-campo g-dica">
              Toque na nota para mudar (ponto extra, segunda chamada). A nota que você digitar é a nota final: vai ao
              Geduc e ao boletim do SIEG e fica guardada quando você enviar.
            </p>}

            <ul className="lista-geduc" aria-busy={carregando}>
              {situacoes.map((s) => (
                <li key={s.l.numero} data-fora={!s.vai || undefined} data-editando={editando === s.l.numero || undefined}>
                  <label>
                    <input
                      type="checkbox"
                      checked={s.vai}
                      disabled={!s.pode || enviando}
                      onChange={(e) =>
                        setFora((f) => {
                          const n = new Set(f);
                          if (e.target.checked) n.delete(s.l.idAluno);
                          else n.add(s.l.idAluno);
                          return n;
                        })
                      }
                    />
                    <span className="g-nome">{s.l.nome}</span>
                  </label>
                  {editando === s.l.numero ? (
                    <form
                      className="g-editar"
                      onSubmit={(e) => {
                        e.preventDefault();
                        confirmarNota(s.l);
                      }}
                    >
                      <input
                        className="g-campo-nota"
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        aria-label={`Nota final de ${s.l.nome}`}
                        value={textoNota}
                        onChange={(e) => {
                          setTextoNota(e.target.value);
                          setErroNota("");
                        }}
                      />
                      <button type="submit" className="btn btn-auto g-ok">
                        OK
                      </button>
                      <span className="g-editar-pe">
                        {erroNota ? (
                          <span className="g-erro-nota" role="alert">
                            {erroNota}
                          </span>
                        ) : (
                          !trabalho && <span>Prova: {s.daProva}</span>
                        )}
                        {s.ajustada && (
                          <button type="button" className="link-acao" onClick={() => voltarNotaProva(s.l)}>
                            Voltar à da prova
                          </button>
                        )}
                        <button type="button" className="link-acao" onClick={() => setEditando(null)}>
                          Cancelar
                        </button>
                      </span>
                    </form>
                  ) : (
                    <span className="g-notas">
                      {s.motivo && <span className="g-motivo">{s.motivo}</span>}
                      {!s.motivo && s.atual !== "" && !s.igual && <s className="g-antes">{notaGeduc(s.atual)}</s>}
                      {s.editavel ? (
                        <button
                          type="button"
                          className="g-nova g-botao-nota"
                          data-ajustada={s.ajustada || undefined}
                          data-vazia={s.nota === null || undefined}
                          disabled={enviando || carregando}
                          aria-label={
                            s.nota === null
                              ? `Dar nota a ${s.l.nome}`
                              : `Mudar a nota de ${s.l.nome} (${formatarNota(s.nota)}${s.ajustada ? ", ajustada" : ""})`
                          }
                          onClick={() => abrirEdicao(s.l.numero, s.nota)}
                        >
                          {s.nota === null ? "dar nota" : formatarNota(s.nota)}
                          {s.ajustada && <small>ajustada · prova {s.daProva}</small>}
                        </button>
                      ) : null}
                      {!s.motivo && s.igual && <span className="g-motivo">já está</span>}
                    </span>
                  )}
                </li>
              ))}
            </ul>

            <div className="painel-acoes" style={{ gridTemplateColumns: "1fr" }}>
              <button
                className="btn"
                disabled={enviando || carregando || editando !== null || !gabaritoCompleto || passaDoMaximo || vao.length === 0}
                onClick={enviar}
              >
                {enviando
                  ? "Enviando ao Geduc…"
                  : vao.length === 0
                    ? "Nenhuma nota para enviar"
                    : `Enviar ${vao.length} ${vao.length === 1 ? "nota" : "notas"} → ${nomeColuna} · ${nomeBim}${todos ? " · todos os componentes" : ""}`}
              </button>
              {nAjustadas > 0 && (
                <p className="dica-campo" style={{ margin: 0, textAlign: "center" }}>
                  {nAjustadas} {nAjustadas === 1 ? "nota ajustada" : "notas ajustadas"} por você
                  {ajustesMudaram ? " — ficam guardadas ao enviar" : ""}.
                </p>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
