"use client";

/**
 * ENVIAR AO GEDUC — lança as notas da prova na tela "Registrar Notas".
 *
 * O professor escolhe o bimestre e em qual das notas (Nota 1…4) a prova
 * entra, confere aluno por aluno (nota do SIEG × o que já está no Geduc) e
 * envia. O servidor recalcula as notas, recarrega a grade do Geduc na hora,
 * troca só a coluna escolhida e confere relendo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pedir } from "@/lib/prova/http";
import { formatarNota } from "@/lib/prova/tipos";

interface Linha {
  numero: number;
  nome: string;
  idAluno: string;
  nota: number | null;
  /** corrigido, mas falta a nota das discursivas: não vai nota parcial ao Geduc */
  faltaDiscursiva?: boolean;
  geduc: string[] | null;
  transferido: boolean;
}

interface Dados {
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

function bimCurto(nome: string): string {
  return nome.replace(/\s*BIMESTRE/i, "º bim.").replace("ºº", "º");
}

export function EnviarGeduc({
  provaId,
  valorProva,
  gabaritoCompleto,
  onFechar,
  onSemSessao,
}: {
  provaId: string;
  valorProva: number;
  gabaritoCompleto: boolean;
  onFechar: () => void;
  onSemSessao: (e: unknown) => void;
}) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [coluna, setColuna] = useState(0);
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState("");
  // a função muda a cada render do pai; a ref evita recarregar o Geduc à toa
  const semSessaoRef = useRef(onSemSessao);
  semSessaoRef.current = onSemSessao;

  const carregar = useCallback(
    async (bimestre?: string) => {
      setCarregando(true);
      setErro("");
      setResultado(null);
      try {
        const d = await pedir<Dados>(`/api/provas/${provaId}/geduc${bimestre ? `?bimestre=${bimestre}` : ""}`);
        setDados(d);
        // coluna sugerida: a primeira ainda vazia na turma
        const vazia = d.preenchidas.findIndex((n) => n === 0);
        setColuna(vazia >= 0 ? vazia : 0);
        setFora(new Set());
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
    carregar();
  }, [carregar]);

  // fecha com Esc
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && !enviando && onFechar();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [enviando, onFechar]);

  const passaDoMaximo = !!dados && valorProva > dados.notaMaxima;

  /** O que acontece com cada aluno na coluna escolhida. */
  const situacoes = useMemo(() => {
    if (!dados) return [];
    return dados.linhas.map((l) => {
      const atual = l.geduc?.[coluna] ?? "";
      let motivo = "";
      if (l.faltaDiscursiva) motivo = "falta a discursiva";
      else if (l.nota === null) motivo = "sem cartão";
      else if (!l.idAluno || !l.geduc) motivo = "não está no Geduc";
      else if (l.transferido) motivo = "transferido";
      const pode = !motivo;
      const vai = pode && !fora.has(l.idAluno);
      const igual = pode && atual !== "" && Math.abs(Number(atual) - (l.nota ?? -1)) < 0.001;
      const substitui = vai && atual !== "" && !igual;
      return { l, atual, motivo, pode, vai, igual, substitui };
    });
  }, [dados, coluna, fora]);

  const vao = situacoes.filter((s) => s.vai);
  const substituem = vao.filter((s) => s.substitui).length;
  const nomeColuna = dados?.colunas[coluna]?.nome ?? "";
  const nomeBim = dados ? bimCurto(dados.bimestres.find((b) => b.id === dados.bimestre)?.nome ?? "") : "";

  async function enviar() {
    if (!dados || vao.length === 0) return;
    if (
      substituem > 0 &&
      !window.confirm(
        `${substituem} ${substituem === 1 ? "aluno já tem" : "alunos já têm"} nota na ${nomeColuna} do ${nomeBim}. Substituir pela nota desta prova?`,
      )
    ) {
      return;
    }
    setEnviando(true);
    setErro("");
    try {
      const r = await pedir<Resultado & { ok: boolean }>(`/api/provas/${provaId}/geduc`, "POST", {
        bimestre: dados.bimestre,
        coluna,
        alunos: vao.map((s) => s.l.idAluno),
      });
      setResultado(r);
      // relê para mostrar o que ficou no Geduc
      const d = await pedir<Dados>(`/api/provas/${provaId}/geduc?bimestre=${dados.bimestre}`);
      setDados(d);
    } catch (e) {
      semSessaoRef.current(e);
      setErro(e instanceof Error ? e.message : "Não consegui enviar ao Geduc.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="painel-leitura" role="dialog" aria-label="Enviar notas ao Geduc" onClick={(e) => e.target === e.currentTarget && !enviando && onFechar()}>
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
          <button className="link-acao" onClick={onFechar} disabled={enviando}>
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
              <label>Bimestre</label>
              <div className="segmentos">
                {dados.bimestres.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-ativo={dados.bimestre === b.id || undefined}
                    aria-pressed={dados.bimestre === b.id}
                    disabled={carregando || enviando}
                    onClick={() => carregar(b.id)}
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
                A prova vale {formatarNota(valorProva)}, mas no Geduc cada nota vai até {formatarNota(dados.notaMaxima)}.
                Mude o valor da prova no Gabarito.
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

            <ul className="lista-geduc" aria-busy={carregando}>
              {situacoes.map((s) => (
                <li key={s.l.numero} data-fora={!s.vai || undefined}>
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
                  <span className="g-notas">
                    {s.motivo ? (
                      <span className="g-motivo">{s.motivo}</span>
                    ) : (
                      <>
                        {s.atual !== "" && !s.igual && <s className="g-antes">{notaGeduc(s.atual)}</s>}
                        <b className="g-nova">{formatarNota(s.l.nota ?? 0)}</b>
                        {s.igual && <span className="g-motivo">já está</span>}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>

            <div className="painel-acoes" style={{ gridTemplateColumns: "1fr" }}>
              <button
                className="btn"
                disabled={enviando || carregando || !gabaritoCompleto || passaDoMaximo || vao.length === 0}
                onClick={enviar}
              >
                {enviando
                  ? "Enviando ao Geduc…"
                  : vao.length === 0
                    ? "Nenhuma nota para enviar"
                    : `Enviar ${vao.length} ${vao.length === 1 ? "nota" : "notas"} → ${nomeColuna} · ${nomeBim}`}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
