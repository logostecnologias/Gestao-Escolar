"use client";

/**
 * CONFERIR NA FOTO — para cada questão em dúvida (em branco, 2+ marcas ou
 * marca fraca), mostra o pedaço da foto daquela linha do gabarito, ampliado,
 * com as letras para o professor escolher ali mesmo. Assim ele vê o que o
 * aluno marcou de verdade, e não só o que a câmera achou.
 */
import { useEffect, useRef } from "react";
import { moldesDaProva } from "@/lib/prova/omr";
import { LETRAS } from "@/lib/prova/layout";
import { MULTIPLA } from "@/lib/prova/tipos";
import type { FotoGabarito } from "@/lib/prova/recorte";

interface Props {
  foto: FotoGabarito;
  numQuestoes: number;
  numAlternativas: number;
  /** índices (0..) das questões a conferir */
  questoes: number[];
  respostas: string[];
  fracas?: boolean[];
  onEscolher: (questao: number, valor: string) => void;
}

export function ConferirNaFoto({ foto, numQuestoes, numAlternativas, questoes, respostas, fracas, onEscolher }: Props) {
  const layout = moldesDaProva(numQuestoes, numAlternativas).find((m) => m.tipo === foto.tipo)?.layout;
  if (!layout) return null;

  return (
    <section className="conferir-foto" aria-label="Conferir na foto">
      <h3>Confira na foto o que o aluno marcou</h3>
      <ul>
        {questoes.map((q) => {
          const v = respostas[q] ?? "";
          const linha = layout.bolinhas[q];
          if (!linha) return null;
          const estado = !v ? "em branco" : v === MULTIPLA ? "2+ marcas" : fracas?.[q] ? `${v} · marca fraca` : v;
          return (
            <li key={q}>
              <div className="conferir-topo">
                <b>Questão {q + 1}</b>
                <span>
                  agora: <strong>{estado}</strong>
                </span>
              </div>
              <RecorteLinha
                foto={foto}
                x0={linha[0].x - layout.passoAlt * 1.4}
                x1={linha[linha.length - 1].x + layout.passoAlt * 0.6}
                y0={linha[0].y - layout.passoLinha * 0.55}
                y1={linha[0].y + layout.passoLinha * 0.55}
                rotulo={`Foto da questão ${q + 1}`}
              />
              <div className="conferir-letras" role="group" aria-label={`Resposta da questão ${q + 1}`}>
                {LETRAS.slice(0, numAlternativas).map((l) => (
                  <button key={l} type="button" aria-pressed={v === l} data-ativo={v === l || undefined} onClick={() => onEscolher(q, l)}>
                    {l}
                  </button>
                ))}
                <button
                  type="button"
                  className="conferir-branco"
                  aria-pressed={!v}
                  data-ativo={!v || undefined}
                  onClick={() => onEscolher(q, "")}
                >
                  Em branco
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Desenha num canvas o retângulo (em mm do molde) da foto do gabarito. */
function RecorteLinha({
  foto,
  x0,
  x1,
  y0,
  y1,
  rotulo,
}: {
  foto: FotoGabarito;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  rotulo: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = foto.pxPorMm;
    const u0 = Math.max(0, Math.floor((x0 - foto.origemMm) * k));
    const v0 = Math.max(0, Math.floor((y0 - foto.origemMm) * k));
    const u1 = Math.min(foto.largura, Math.ceil((x1 - foto.origemMm) * k));
    const v1 = Math.min(foto.altura, Math.ceil((y1 - foto.origemMm) * k));
    const w = u1 - u0;
    const h = v1 - v0;
    if (w <= 0 || h <= 0) return;
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    for (let v = 0; v < h; v++) {
      for (let u = 0; u < w; u++) {
        const g = foto.dados[(v0 + v) * foto.largura + (u0 + u)];
        const j = (v * w + u) * 4;
        img.data[j] = g;
        img.data[j + 1] = g;
        img.data[j + 2] = g;
        img.data[j + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [foto, x0, x1, y0, y1]);
  return <canvas ref={ref} className="conferir-recorte" role="img" aria-label={rotulo} />;
}
