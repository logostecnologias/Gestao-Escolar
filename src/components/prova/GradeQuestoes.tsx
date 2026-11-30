"use client";

/**
 * GRADE DE QUESTÕES — uma linha por questão, um botão por alternativa.
 *
 *  modo "gabarito": o professor toca a letra certa (tocar de novo limpa) e
 *                   pode anular a questão (vale para todos).
 *  modo "respostas": mostra o que o aluno marcou contra o gabarito — verde
 *                   acertou, vermelho errou, contorno verde = a certa — e o
 *                   professor corrige uma leitura tocando outra letra.
 */
import { useEffect, useRef } from "react";
import { LETRAS } from "@/lib/prova/layout";
import { ANULADA, MULTIPLA } from "@/lib/prova/tipos";

export function GradeQuestoes({
  valores,
  numAlternativas,
  modo,
  gabarito,
  onMudar,
  somenteLeitura,
}: {
  valores: string[];
  numAlternativas: number;
  modo: "gabarito" | "respostas";
  gabarito?: string[];
  onMudar?: (questao: number, valor: string) => void;
  somenteLeitura?: boolean;
}) {
  const letras = LETRAS.slice(0, numAlternativas);
  if (modo === "gabarito" && !somenteLeitura && onMudar) {
    return <EditorGabarito valores={valores} letras={letras} onMudar={onMudar} />;
  }
  return (
    <div className={`grade-questoes modo-${modo}`}>
      {valores.map((v, q) => {
        const certa = gabarito?.[q] ?? "";
        const anulada = modo === "gabarito" ? v === ANULADA : certa === ANULADA;
        let estado = "";
        if (modo === "respostas") {
          if (anulada) estado = "anulada";
          else if (v === MULTIPLA) estado = "dupla";
          else if (!v) estado = "branco";
          else if (certa) estado = v === certa ? "certa" : "errada";
        }
        return (
          <div className="questao" key={q} data-estado={estado || undefined} data-anulada={anulada || undefined}>
            <span className="q-num">{String(q + 1).padStart(2, "0")}</span>
            <div className="q-letras">
              {letras.map((l) => {
                const marcada = v === l;
                const ehCerta = modo === "respostas" && certa === l;
                return (
                  <button
                    key={l}
                    type="button"
                    disabled={somenteLeitura || (modo === "gabarito" && anulada)}
                    aria-pressed={marcada}
                    aria-label={`Questão ${q + 1}, alternativa ${l}`}
                    data-marcada={marcada || undefined}
                    data-certa={ehCerta || undefined}
                    onClick={() => onMudar?.(q, marcada ? "" : l)}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
            {modo === "gabarito" && !somenteLeitura && (
              <button
                type="button"
                className="q-anular"
                aria-pressed={anulada}
                title={anulada ? "Desfazer anulação" : "Anular questão (todos ganham o ponto)"}
                onClick={() => onMudar?.(q, anulada ? "" : ANULADA)}
              >
                {anulada ? "anulada" : "anular"}
              </button>
            )}
            {modo === "respostas" && estado === "branco" && <span className="q-tag">em branco</span>}
            {modo === "respostas" && estado === "dupla" && <span className="q-tag">2+ marcadas</span>}
            {modo === "respostas" && anulada && <span className="q-tag q-tag-neutra">anulada</span>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * EDITOR DE GABARITO — lista vertical (1, 2, 3… de cima para baixo).
 * Questão respondida ganha o número grifado; a próxima sem resposta fica em
 * destaque. No computador dá para digitar as letras em sequência.
 */
function EditorGabarito({
  valores,
  letras,
  onMudar,
}: {
  valores: string[];
  letras: string[];
  onMudar: (questao: number, valor: string) => void;
}) {
  const atual = valores.findIndex((v) => !v);
  const listaRef = useRef<HTMLOListElement>(null);

  function escolher(q: number, letra: string) {
    onMudar(q, letra);
    // leva a próxima sem resposta para a vista, se estiver fora da tela
    const prox = valores.findIndex((v, i) => i > q && !v);
    if (letra && prox >= 0) {
      requestAnimationFrame(() =>
        listaRef.current
          ?.querySelector<HTMLElement>(`[data-q="${prox}"]`)
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
      );
    }
  }

  // teclado: A, B, C… preenche a próxima questão sem resposta
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement | null;
      if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || atual < 0) return;
      const l = e.key.toUpperCase();
      if (letras.includes(l)) {
        e.preventDefault();
        escolher(atual, l);
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  return (
    <ol className="gabarito" ref={listaRef}>
      {valores.map((v, q) => {
        const anulada = v === ANULADA;
        return (
          <li
            key={q}
            className="gq"
            data-q={q}
            data-feita={!!v || undefined}
            data-anulada={anulada || undefined}
            data-atual={q === atual || undefined}
          >
            <span className="gq-num" aria-hidden="true">
              {q + 1}
            </span>
            {anulada ? (
              <span className="gq-anulada" title="Conta como certa para todos">
                Questão anulada
              </span>
            ) : (
              <div className="gq-letras" role="radiogroup" aria-label={`Questão ${q + 1}`}>
                {letras.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={v === l}
                    aria-label={`Questão ${q + 1}: ${l}`}
                    onClick={() => escolher(q, v === l ? "" : l)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="gq-anular"
              aria-pressed={anulada}
              title={anulada ? "Desfazer anulação" : "Anular questão — conta como certa para todos"}
              onClick={() => onMudar(q, anulada ? "" : ANULADA)}
            >
              {anulada ? (
                "Desfazer"
              ) : (
                <>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="8.5" />
                    <path d="M6 18 18 6" />
                  </svg>
                  <span className="gq-anular-txt">Anular</span>
                </>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
