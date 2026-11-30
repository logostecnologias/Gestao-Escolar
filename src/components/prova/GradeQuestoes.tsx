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
