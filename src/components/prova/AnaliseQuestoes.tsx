"use client";

/**
 * RELATÓRIOS DA PROVA (aba Notas):
 *  - DistribuicaoNotas: quantos alunos em cada faixa de nota;
 *  - AnaliseQuestoes: por questão, quanto a turma acertou, o que cada um
 *    marcou, a alternativa errada que mais confundiu e avisos (gabarito
 *    suspeito, questão que "inverte"). Tocar na questão mostra quem marcou o quê.
 */
import { useMemo, useState } from "react";
import { ANULADA, MULTIPLA, formatarNota, type RespostaAluno } from "@/lib/prova/tipos";
import {
  MEDIA_ESCOLA,
  analisarQuestoes,
  distribuirNotas,
  mediaDaProva,
  type AnaliseQuestao,
} from "@/lib/prova/relatorio";

export function DistribuicaoNotas({ notas, valor }: { notas: number[]; valor: number }) {
  const faixas = useMemo(() => distribuirNotas(notas, valor), [notas, valor]);
  const maior = Math.max(1, ...faixas.map((f) => f.n));
  return (
    <section className="cartao relatorio-bloco" aria-labelledby="titulo-distribuicao">
      <h2 id="titulo-distribuicao">Distribuição das notas</h2>
      <p className="nota-rodape" style={{ marginTop: 4 }}>
        Quantos alunos em cada faixa. Em vermelho, abaixo da média ({formatarNota(mediaDaProva(valor))}
        {valor !== 10 && ` — equivale a ${formatarNota(MEDIA_ESCOLA)} em 10`}).
      </p>
      <div className="histograma" role="list">
        {faixas.map((f) => (
          <div className="hist-coluna" role="listitem" key={f.rotulo} data-abaixo={f.abaixo || undefined}>
            <span className="hist-n">{f.n}</span>
            <span className="hist-trilho">
              <span style={{ height: `${(f.n / maior) * 100}%` }} />
            </span>
            <span className="hist-rotulo">{f.rotulo}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

type Ordem = "numero" | "erradas";

export function AnaliseQuestoes({
  gabarito,
  numAlternativas,
  valor,
  respostas,
  nomes,
  assuntos,
}: {
  gabarito: string[];
  numAlternativas: number;
  valor: number;
  respostas: RespostaAluno[];
  /** nº do cartão → nome do aluno */
  nomes: Map<number, string>;
  /** assunto de cada questão (opcional) */
  assuntos?: string[];
}) {
  const [ordem, setOrdem] = useState<Ordem>("numero");
  const [aberta, setAberta] = useState<number | null>(null);

  const analise = useMemo(
    () => analisarQuestoes(gabarito, numAlternativas, valor, respostas),
    [gabarito, numAlternativas, valor, respostas],
  );
  const lista = useMemo(() => {
    if (ordem === "numero") return analise;
    // mais erradas primeiro; sem gabarito vai para o fim
    return [...analise].sort((a, b) => (a.acertoPct ?? 101) - (b.acertoPct ?? 101) || a.q - b.q);
  }, [analise, ordem]);
  const comAlerta = analise.filter((a) => a.alertas.some((x) => x.tipo !== "dificil")).length;
  /** até 5 questões com menos acerto (só as que têm resposta certa e não foram 100%) */
  const piores = useMemo(
    () =>
      analise
        .filter((a) => a.acertoPct !== null && a.gabarito !== ANULADA && a.acertoPct < 100)
        .sort((a, b) => a.acertoPct! - b.acertoPct! || a.q - b.q)
        .slice(0, 5),
    [analise],
  );

  function irPara(q: number) {
    setAberta(q);
    // espera o React abrir a questão antes de rolar
    requestAnimationFrame(() =>
      document.getElementById(`questao-${q}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }

  if (respostas.length === 0) return null;

  return (
    <section className="cartao relatorio-bloco" aria-labelledby="titulo-questoes">
      <div className="relatorio-cabeca">
        <div>
          <h2 id="titulo-questoes">Análise por questão</h2>
          <p className="nota-rodape" style={{ marginTop: 4 }}>
            O que a turma marcou em cada questão. Toque numa questão para ver quem marcou cada letra.
          </p>
        </div>
        <div className="segmentos segmentos-mini" role="group" aria-label="Ordem das questões">
          <button type="button" aria-pressed={ordem === "numero"} data-ativo={ordem === "numero" || undefined} onClick={() => setOrdem("numero")}>
            Em ordem
          </button>
          <button type="button" aria-pressed={ordem === "erradas"} data-ativo={ordem === "erradas" || undefined} onClick={() => setOrdem("erradas")}>
            Mais erradas
          </button>
        </div>
      </div>

      {piores.length > 0 && (
        <div className="piores">
          <b>Onde a turma mais errou</b>
          <div className="piores-lista">
            {piores.map((a) => (
              <button
                key={a.q}
                type="button"
                className="pior"
                data-baixa={a.acertoPct! < 50 || undefined}
                onClick={() => irPara(a.q)}
                aria-label={`Questão ${a.q + 1}: ${a.acertoPct}% acertou. Ver detalhes`}
              >
                <span className="pior-q">Questão {a.q + 1}</span>
                <span className="pior-pct">{a.acertoPct}% acertou</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {comAlerta > 0 && (
        <div className="alerta alerta-info" style={{ marginTop: 12 }}>
          {comAlerta === 1 ? "1 questão merece" : `${comAlerta} questões merecem`} uma conferida no enunciado ou no gabarito
          — veja os avisos em amarelo.
        </div>
      )}

      <ul className="lista-questoes">
        {lista.map((a) => (
          <LinhaQuestao
            key={a.q}
            a={a}
            aberta={aberta === a.q}
            onAbrir={() => setAberta(aberta === a.q ? null : a.q)}
            nomes={nomes}
            assunto={assuntos?.[a.q]?.trim() ?? ""}
          />
        ))}
      </ul>
    </section>
  );
}

function rotuloOpcao(o: string): string {
  return o === "" ? "Branco" : o === MULTIPLA ? "2+" : o;
}

function LinhaQuestao({
  a,
  aberta,
  onAbrir,
  nomes,
  assunto,
}: {
  a: AnaliseQuestao;
  aberta: boolean;
  onAbrir: () => void;
  nomes: Map<number, string>;
  assunto: string;
}) {
  const anulada = a.gabarito === ANULADA;
  const semGabarito = !a.gabarito;
  // brancos e 2+ só aparecem quando alguém caiu neles
  const opcoes = a.contagem.filter((c) => (c.opcao === "" || c.opcao === MULTIPLA ? c.n > 0 : true));
  const idPainel = `questao-${a.q}-quem`;

  return (
    <li className="questao-analise" id={`questao-${a.q}`} data-aberta={aberta || undefined}>
      <button type="button" className="questao-topo" aria-expanded={aberta} aria-controls={idPainel} onClick={onAbrir}>
        <span className="qa-num">{a.q + 1}</span>
        <span className="qa-corpo">
          <span className="qa-linha">
            <span className="qa-certa">
              {anulada ? "anulada" : semGabarito ? "sem gabarito" : `certa: ${a.gabarito}`}
            </span>
            {assunto && <span className="qa-assunto">{assunto}</span>}
            {a.acertoPct !== null && !anulada && (
              <span className="qa-pct" data-baixa={a.acertoPct < 50 || undefined}>
                {a.acertoPct}% acertou
              </span>
            )}
          </span>
          <span className="qa-opcoes">
            {opcoes.map((c) => {
              const certa = c.opcao === a.gabarito;
              const confunde = !!a.distrator && c.opcao === a.distrator.letra && c.n > 0;
              const pct = a.total ? (c.n / a.total) * 100 : 0;
              return (
                <span
                  key={c.opcao || "branco"}
                  className="qa-opcao"
                  data-certa={certa || undefined}
                  data-confunde={confunde || undefined}
                  data-vazia={c.opcao === "" || c.opcao === MULTIPLA || undefined}
                  title={`${rotuloOpcao(c.opcao)}: ${c.n} ${c.n === 1 ? "aluno" : "alunos"}`}
                >
                  <span className="qa-letra">{rotuloOpcao(c.opcao)}</span>
                  <span className="qa-barra">
                    <span style={{ width: `${pct}%` }} />
                  </span>
                  <span className="qa-n">{c.n}</span>
                </span>
              );
            })}
          </span>
          {a.alertas.length > 0 && (
            <span className="qa-alertas">
              {a.alertas.map((x) => (
                <span key={x.tipo} className="qa-alerta" data-tipo={x.tipo}>
                  {x.tipo === "gabarito"
                    ? `Mais gente marcou ${x.letra} (${x.n}) do que a certa — confira o gabarito.`
                    : x.tipo === "inverte"
                      ? "Quem foi melhor na prova errou mais esta — enunciado confuso?"
                      : "Menos da metade acertou — bom ponto para revisar."}
                </span>
              ))}
            </span>
          )}
        </span>
      </button>

      {aberta && (
        <div className="questao-quem" id={idPainel}>
          {a.contagem
            .filter((c) => c.n > 0)
            .map((c) => (
              <div key={c.opcao || "branco"} className="quem-grupo" data-certa={c.opcao === a.gabarito || undefined}>
                <b>
                  {rotuloOpcao(c.opcao)}
                  {c.opcao === a.gabarito && " ✓"} · {c.n}
                </b>
                <span>
                  {(a.quem.get(c.opcao) ?? [])
                    .map((n) => nomes.get(n) ?? `nº ${n}`)
                    .sort((x, y) => x.localeCompare(y, "pt-BR"))
                    .join(", ")}
                </span>
              </div>
            ))}
          {a.discriminacao !== null && (
            <p className="nota-rodape" style={{ margin: "8px 0 0" }}>
              Separação entre quem foi bem e quem foi mal: {a.discriminacao.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}{" "}
              ({a.discriminacao >= 0.3 ? "boa" : a.discriminacao >= 0.1 ? "fraca" : a.discriminacao >= 0 ? "quase nenhuma" : "invertida"}).
            </p>
          )}
        </div>
      )}
    </li>
  );
}
