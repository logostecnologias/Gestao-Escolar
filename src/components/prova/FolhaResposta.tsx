/**
 * CARTÃO-RESPOSTA — uma folha A4 em SVG, medida em milímetros.
 *
 * Tudo aqui vem de src/lib/prova/layout.ts, o mesmo arquivo que o leitor
 * óptico usa. Regras para não atrapalhar a leitura:
 *  - a região em volta dos 4 marcadores fica limpa;
 *  - letras dentro das bolinhas em cinza claro (o leitor desconta);
 *  - a faixa de código é preta sólida (1) ou só contorno (0).
 */
import {
  LADO_MARCADOR,
  MARCADORES,
  PAGINA,
  TITULO_DISCURSIVA,
  bitsDoCodigo,
  codigoDaProva,
  moldeCartao,
} from "@/lib/prova/layout";

export interface DadosFolha {
  id: string;
  titulo: string;
  nomeTurma: string;
  nomeDisciplina: string;
  dataProva: string | null;
  numQuestoes: number;
  numAlternativas: number;
  /** valor das discursivas (0 = prova só objetiva: sem a linha de bolinhas) */
  valorDiscursiva?: number;
}

const FONTE = "Lexend, Arial, Helvetica, sans-serif";

function dataBR(iso: string | null): string {
  if (!iso) return "";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export function FolhaResposta({
  prova,
  numero,
  nome,
  className,
}: {
  prova: DadosFolha;
  /** nº do aluno na prova; 0 = folha em branco */
  numero: number;
  nome?: string;
  className?: string;
}) {
  const molde = moldeCartao(prova.numQuestoes, prova.numAlternativas, prova.valorDiscursiva ?? 0);
  const lay = molde.layout;
  // com a linha das discursivas, o quadradinho de orientação muda de lugar (o leitor sabe que ela existe)
  const ORIENTACAO = molde.orientacao;
  const disc = lay.discursiva;
  const bits = bitsDoCodigo(numero, codigoDaProva(prova.id));
  const meioM = LADO_MARCADOR / 2;
  const linhaInfo = [prova.nomeTurma, prova.nomeDisciplina, dataBR(prova.dataProva)].filter(Boolean).join("  ·  ");

  return (
    <svg
      className={className}
      viewBox={`0 0 ${PAGINA.largura} ${PAGINA.altura}`}
      width={`${PAGINA.largura}mm`}
      height={`${PAGINA.altura}mm`}
      xmlns="http://www.w3.org/2000/svg"
      fontFamily={FONTE}
      role="img"
      aria-label={`Cartão-resposta ${numero ? `nº ${numero}` : "em branco"}`}
    >
      <rect x="0" y="0" width={PAGINA.largura} height={PAGINA.altura} fill="#fff" />

      {/* marcadores de canto + orientação */}
      {MARCADORES.map(([x, y], i) => (
        <rect key={i} x={x - meioM} y={y - meioM} width={LADO_MARCADOR} height={LADO_MARCADOR} fill="#000" />
      ))}
      <rect
        x={ORIENTACAO.x - ORIENTACAO.lado / 2}
        y={ORIENTACAO.y - ORIENTACAO.lado / 2}
        width={ORIENTACAO.lado}
        height={ORIENTACAO.lado}
        fill="#000"
      />

      {/* cabeçalho (longe dos cantos) */}
      <text x="105" y="16" textAnchor="middle" fontSize="3.1" fill="#666" letterSpacing="0.4">
        SIEG · CARTÃO-RESPOSTA
      </text>
      <text x="105" y="28.5" textAnchor="middle" fontSize="6.4" fontWeight="700" fill="#111">
        {prova.titulo.length > 40 ? prova.titulo.slice(0, 39) + "…" : prova.titulo}
      </text>
      {linhaInfo && (
        <text x="105" y="35.5" textAnchor="middle" fontSize="3.5" fill="#333">
          {linhaInfo.length > 80 ? linhaInfo.slice(0, 79) + "…" : linhaInfo}
        </text>
      )}

      {/* aluno */}
      <rect x="22" y="40" width="166" height="14" rx="2" fill="none" stroke="#555" strokeWidth="0.3" />
      <text x="25" y="44.2" fontSize="2.6" fill="#666" letterSpacing="0.3">
        ALUNO(A)
      </text>
      {nome ? (
        <text x="25" y="50.6" fontSize="4.6" fontWeight="700" fill="#111">
          {nome.length > 52 ? nome.slice(0, 51) + "…" : nome}
        </text>
      ) : (
        <line x1="25" y1="51" x2="160" y2="51" stroke="#bbb" strokeWidth="0.25" />
      )}
      <text x="185" y="44.2" textAnchor="end" fontSize="2.6" fill="#666" letterSpacing="0.3">
        Nº
      </text>
      <text x="185" y="50.6" textAnchor="end" fontSize="5" fontWeight="700" fill="#111">
        {numero || "—"}
      </text>

      {/* faixa de código */}
      <text x="22" y="62" fontSize="2.6" fill="#666" letterSpacing="0.3">
        CÓDIGO DO CARTÃO
      </text>
      <text x="22" y="65.6" fontSize="2.4" fill="#999">
        não rabisque esta faixa
      </text>
      {lay.codigo.map((c, i) =>
        bits[i] ? (
          <rect key={i} x={c.x - c.lado / 2} y={c.y - c.lado / 2} width={c.lado} height={c.lado} fill="#000" />
        ) : (
          <rect
            key={i}
            x={c.x - c.lado / 2 + 0.15}
            y={c.y - c.lado / 2 + 0.15}
            width={c.lado - 0.3}
            height={c.lado - 0.3}
            fill="none"
            stroke="#aaa"
            strokeWidth="0.3"
          />
        ),
      )}

      {/* instrução */}
      <text x="105" y="73.4" textAnchor="middle" fontSize="3" fill="#444">
        Pinte toda a bolinha com caneta azul ou preta. Uma alternativa por questão. Não rasure.
      </text>

      {/* letras no topo de cada coluna */}
      {lay.cabecalhos.map((h, i) => (
        <text key={i} x={h.x} y={h.y} textAnchor="middle" fontSize="3" fontWeight="700" fill="#555">
          {h.letra}
        </text>
      ))}

      {/* questões */}
      {lay.numeros.map((n) => (
        <text key={n.questao} x={n.x} y={n.y + 1.15} textAnchor="end" fontSize="3.3" fontWeight="700" fill="#222">
          {String(n.questao + 1).padStart(2, "0")}
        </text>
      ))}
      {lay.bolinhas.flat().map((b) => (
        <g key={`${b.questao}-${b.alternativa}`}>
          <circle cx={b.x} cy={b.y} r={b.r} fill="none" stroke="#666" strokeWidth="0.3" />
          <text x={b.x} y={b.y + 0.9} textAnchor="middle" fontSize="2.5" fill="#b5b5b5">
            {"ABCDE"[b.alternativa]}
          </text>
        </g>
      ))}

      {/* nota das discursivas: a SOMA de todas, pintada pelo professor */}
      {disc && (
        <g>
          <text x={disc.titulo.x} y={disc.titulo.y} textAnchor="middle" fontSize="2.9" fontWeight="700" fill="#222">
            {TITULO_DISCURSIVA}
          </text>
          {disc.inteiros.map((b) => (
            <g key={`d${b.alternativa}`}>
              <circle cx={b.x} cy={b.y} r={b.r} fill="none" stroke="#666" strokeWidth="0.3" />
              <text x={b.x} y={b.y + 0.9} textAnchor="middle" fontSize="2.5" fill="#b5b5b5">
                {b.alternativa}
              </text>
            </g>
          ))}
          <circle cx={disc.meio.x} cy={disc.meio.y} r={disc.meio.r} fill="none" stroke="#666" strokeWidth="0.3" />
          <text x={disc.meio.x} y={disc.meio.y + 0.9} textAnchor="middle" fontSize="2.5" fill="#b5b5b5">
            ,5
          </text>
          <text x={disc.titulo.x} y={disc.y + disc.meio.r + 4} textAnchor="middle" fontSize="2.4" fill="#777">
            Pinte um número e, se a soma tiver meio ponto, também o ,5 (ex.: 3 e ,5 = 3,5). Em branco = lançar no app.
          </text>
        </g>
      )}

      {/* rodapé */}
      <text x="105" y="291" textAnchor="middle" fontSize="2.5" fill="#999">
        {prova.numQuestoes} questões · não dobre nem amasse
      </text>
    </svg>
  );
}
