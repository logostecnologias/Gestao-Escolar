"use client";

/**
 * TOPO — a barra com trilha de navegação.
 *
 * Nada de "‹ Voltar" solto: a marca é sempre o início (volta às turmas) e a
 * trilha mostra onde você está (Turmas › Turma 81 › Chamada), cada etapa
 * clicável. Em telas estreitas a trilha rola na horizontal.
 */
import { useRouter } from "next/navigation";
import { Marca } from "./Marca";
import { Icone } from "./Icone";

export interface Passo {
  rotulo: string;
  href?: string;
}

export function Topo({
  trilha = [],
  tom = "ink",
  acao,
}: {
  trilha?: Passo[];
  tom?: "ink" | "giz";
  acao?: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <header className={`topo ${tom === "giz" ? "topo-giz" : ""}`}>
      <div className="topo-centro">
        <button className="topo-marca" onClick={() => router.push("/turmas")} aria-label="Ir para as turmas">
          <Marca tom={tom} tamanho={32} comTexto={false} />
        </button>

        <nav className="trilha" aria-label="Navegação">
          {trilha.map((p, i) => (
            <span className="trilha-item" key={i}>
              <Icone nome="trilha" tamanho={15} className="trilha-sep" />
              {p.href ? (
                <button className="trilha-link" onClick={() => router.push(p.href!)}>
                  {p.rotulo}
                </button>
              ) : (
                <span className="trilha-atual">{p.rotulo}</span>
              )}
            </span>
          ))}
        </nav>

        <div className="topo-acao">{acao}</div>
      </div>
    </header>
  );
}
