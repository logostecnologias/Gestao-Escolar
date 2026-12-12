import type { Sinal } from "@/lib/turma/resumo";

/** Os sinais de atenção de um aluno, como etiquetas (vermelho = grave). */
export function Sinais({ sinais }: { sinais: Sinal[] }) {
  if (sinais.length === 0) return null;
  return (
    <span className="sinais">
      {sinais.map((s, i) => (
        <span key={i} className="sinal" data-grave={s.grave || undefined}>
          {s.texto}
        </span>
      ))}
    </span>
  );
}

/** Linha curta do que se sabe do aluno: faltas · média · anotações. */
export function resumoCurto(a: {
  aulas: number;
  faltas: number;
  medias: { media: number | null }[];
  anotacoes: unknown[];
}): string {
  const partes: string[] = [];
  if (a.aulas > 0) partes.push(a.faltas === 1 ? "1 falta" : `${a.faltas} faltas`);
  const comMedia = a.medias.filter((m) => m.media !== null);
  if (comMedia.length === 1) {
    partes.push(`média ${comMedia[0].media!.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}`);
  } else if (comMedia.length > 1) {
    partes.push(`médias ${comMedia.map((m) => m.media!.toLocaleString("pt-BR", { maximumFractionDigits: 1 })).join(" / ")}`);
  }
  if (a.anotacoes.length > 0) partes.push(a.anotacoes.length === 1 ? "1 anotação" : `${a.anotacoes.length} anotações`);
  return partes.length ? partes.join(" · ") : "nada registrado ainda";
}
