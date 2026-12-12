"use client";

/**
 * CONFERIR NA FOTO — para cada questão em dúvida (em branco, 2+ marcas ou
 * marca fraca), mostra o pedaço da foto daquela linha do gabarito, ampliado,
 * com as letras para o professor escolher ali mesmo. Assim ele vê o que o
 * aluno marcou de verdade, e não só o que a câmera achou.
 *
 * Marca fraca vem PENDENTE (sem letra escolhida): o professor tem que tocar
 * na letra ou em "Em branco" olhando a foto. A câmera só dá a dica.
 */
import { useEffect, useRef, useState } from "react";
import { moldeDaLeitura, type LeituraDiscursiva } from "@/lib/prova/omr";
import { LETRAS, MAX_DISCURSIVA_PAPEL } from "@/lib/prova/layout";
import { MULTIPLA, formatarNota } from "@/lib/prova/tipos";
import type { FotoGabarito } from "@/lib/prova/recorte";

interface Props {
  /** sem foto (falhou o recorte): o professor confere no papel */
  foto: FotoGabarito | null;
  numQuestoes: number;
  numAlternativas: number;
  /** valor das discursivas da prova (muda o molde do bloco) */
  valorDiscursiva?: number;
  /** índices (0..) das questões a conferir */
  questoes: number[];
  respostas: string[];
  /** questões com marca fraca ainda sem decisão */
  pendentes: number[];
  /** letra que a câmera achou (dica) */
  sugestoes?: string[];
  onEscolher: (questao: number, valor: string) => void;
}

export function ConferirNaFoto({
  foto,
  numQuestoes,
  numAlternativas,
  valorDiscursiva = 0,
  questoes,
  respostas,
  pendentes,
  sugestoes,
  onEscolher,
}: Props) {
  const layout = foto
    ? moldeDaLeitura(numQuestoes, numAlternativas, valorDiscursiva, foto.tipo, foto.comDiscursiva).layout
    : undefined;

  return (
    <section className="conferir-foto" aria-label="Conferir na foto">
      <h3>{foto ? "Confira na foto o que o aluno marcou" : "Confira no papel o que o aluno marcou"}</h3>
      <ul>
        {questoes.map((q) => {
          const v = respostas[q] ?? "";
          const pendente = pendentes.includes(q);
          const dica = sugestoes?.[q];
          const linha = layout?.bolinhas[q];
          const estado = pendente ? "marca fraca — escolha" : !v ? "em branco" : v === MULTIPLA ? "2+ marcas" : v;
          return (
            <li key={q} data-pendente={pendente || undefined}>
              <div className="conferir-topo">
                <b>Questão {q + 1}</b>
                <span>
                  {pendente ? "" : "agora: "}
                  <strong>{estado}</strong>
                </span>
              </div>
              {foto && layout && linha && (
                <RecorteLinha
                  foto={foto}
                  x0={linha[0].x - layout.passoAlt * 1.4}
                  x1={linha[linha.length - 1].x + layout.passoAlt * 0.6}
                  y0={linha[0].y - layout.passoLinha * 0.55}
                  y1={linha[0].y + layout.passoLinha * 0.55}
                  rotulo={`Foto da questão ${q + 1}`}
                />
              )}
              {pendente && dica && dica !== MULTIPLA && (
                <p className="conferir-dica">A câmera viu uma marca leve em {dica}. Olhe a foto e toque na resposta do aluno.</p>
              )}
              <div className="conferir-letras" role="group" aria-label={`Resposta da questão ${q + 1}`}>
                {LETRAS.slice(0, numAlternativas).map((l) => {
                  const ativo = !pendente && v === l;
                  return (
                    <button key={l} type="button" aria-pressed={ativo} data-ativo={ativo || undefined} onClick={() => onEscolher(q, l)}>
                      {l}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="conferir-branco"
                  aria-pressed={!pendente && !v}
                  data-ativo={(!pendente && !v) || undefined}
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

/**
 * NOTA DAS DISCURSIVAS no painel da correção: a SOMA de todas as questões
 * discursivas do aluno. Vem da linha de bolinhas do papel (se o professor
 * pintou) ou é escolhida aqui. "Lançar depois" deixa a nota pendente — as
 * objetivas salvam do mesmo jeito.
 */
export function ConferirDiscursiva({
  foto,
  numQuestoes,
  numAlternativas,
  valorDiscursiva,
  valor,
  pendente,
  lida,
  onEscolher,
}: {
  foto: FotoGabarito | null;
  numQuestoes: number;
  numAlternativas: number;
  valorDiscursiva: number;
  /** nota escolhida; undefined = lançar depois */
  valor: number | undefined;
  /** a câmera viu marca fraca / 2+ bolinhas: o professor tem que escolher */
  pendente: boolean;
  lida?: LeituraDiscursiva;
  onEscolher: (v: number | undefined) => void;
}) {
  const linha =
    foto?.comDiscursiva
      ? moldeDaLeitura(numQuestoes, numAlternativas, valorDiscursiva, foto.tipo, true).layout.discursiva
      : undefined;
  const max = valorDiscursiva;
  const inteiros = Math.floor(max);
  const comBolinhas = inteiros <= MAX_DISCURSIVA_PAPEL;
  const meio = valor !== undefined && valor % 1 !== 0;
  const int = valor === undefined ? undefined : Math.floor(valor);
  const [digitado, setDigitado] = useState(valor === undefined ? "" : formatarNota(valor));
  const [erroDig, setErroDig] = useState(false);
  const estado = pendente
    ? lida?.estado === "dupla"
      ? "2+ bolinhas — escolha"
      : "marca fraca — escolha"
    : valor === undefined
      ? "lançar depois"
      : `${formatarNota(valor)} de ${formatarNota(max)}`;

  function digitar(t: string) {
    setDigitado(t);
    const limpo = t.trim().replace(",", ".");
    if (!limpo) {
      setErroDig(false);
      onEscolher(undefined);
      return;
    }
    const n = Number(limpo);
    const ok = Number.isFinite(n) && n >= 0 && n <= max;
    setErroDig(!ok);
    if (ok) onEscolher(Math.round(n * 100) / 100);
  }

  return (
    <section className="conferir-foto conferir-disc" aria-label="Nota das discursivas" data-pendente={pendente || undefined}>
      <div className="conferir-topo">
        <b>Nota das discursivas</b>
        <span>
          <strong>{estado}</strong>
        </span>
      </div>
      <p className="conferir-disc-sub">Soma dos pontos de todas as questões discursivas · vale até {formatarNota(max)}</p>
      {foto && linha && (
        <RecorteLinha
          foto={foto}
          x0={linha.meio.x - linha.meio.r * 2.2}
          x1={linha.inteiros[linha.inteiros.length - 1].x + linha.meio.r * 2.2}
          y0={linha.y - linha.meio.r * 2.4}
          y1={linha.y + linha.meio.r * 2.4}
          rotulo="Foto da nota das discursivas"
        />
      )}
      {pendente && lida?.valor != null && (
        <p className="conferir-dica">
          {lida.estado === "dupla"
            ? "Há mais de uma bolinha pintada. Olhe a foto e toque na nota certa."
            : `A câmera viu uma marca leve (${formatarNota(lida.valor)}). Olhe a foto e toque na nota certa.`}
        </p>
      )}
      {comBolinhas ? (
        <div className="conferir-letras conferir-notas" role="group" aria-label="Nota das discursivas">
          {Array.from({ length: inteiros + 1 }, (_, i) => {
            const ativo = !pendente && int === i;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={ativo}
                data-ativo={ativo || undefined}
                onClick={() => onEscolher(meio && i + 0.5 <= max ? i + 0.5 : i)}
              >
                {i}
              </button>
            );
          })}
          {max >= 0.5 && (
            <button
              type="button"
              className="conferir-meio"
              aria-pressed={!pendente && meio}
              data-ativo={(!pendente && meio) || undefined}
              disabled={valor !== undefined && !meio && valor + 0.5 > max}
              onClick={() => {
                if (pendente || valor === undefined) onEscolher(0.5);
                else if (meio) onEscolher(valor - 0.5);
                else onEscolher(valor + 0.5);
              }}
            >
              ,5
            </button>
          )}
          <button
            type="button"
            className="conferir-branco"
            aria-pressed={!pendente && valor === undefined}
            data-ativo={(!pendente && valor === undefined) || undefined}
            onClick={() => onEscolher(undefined)}
          >
            Lançar depois
          </button>
        </div>
      ) : (
        <div className="campo conferir-disc-campo">
          <label htmlFor="nota-disc">Nota (0 a {formatarNota(max)}) — em branco para lançar depois</label>
          <input
            id="nota-disc"
            inputMode="decimal"
            value={digitado}
            aria-invalid={erroDig || undefined}
            onChange={(e) => digitar(e.target.value)}
          />
        </div>
      )}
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
