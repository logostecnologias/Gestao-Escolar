/**
 * ÍCONES PRÓPRIOS — monoline, "traço de giz".
 *
 * Nada de emoji. Todos no mesmo grid 24, traço 1.7, pontas e cantos
 * arredondados: a consistência é o que dá identidade. Herdam `currentColor`,
 * então a cor vem do contexto (aba do módulo, giz no quadro, etc.).
 */
import type { CSSProperties } from "react";

export type NomeIcone =
  | "chamada"
  | "notas"
  | "conteudo"
  | "avaliacoes"
  | "fechamento-bim"
  | "fechamento-anual"
  | "conselho"
  | "alunos"
  | "pend-frequencia"
  | "pend-conteudo"
  | "casa"
  | "sair"
  | "trilha"
  | "presente"
  | "falta"
  | "justificada"
  | "prova"
  | "camera"
  | "imprimir"
  | "copiar"
  | "mais"
  | "atencao";

const CAMINHOS: Record<NomeIcone, React.ReactNode> = {
  // prancheta com check: a chamada
  chamada: (
    <>
      <path d="M9 3.5h6v3H9z" />
      <path d="M9 5H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5H15" />
      <path d="M8.5 13.5l2.5 2.5 4.5-5" />
    </>
  ),
  // lápis sobre linha: registrar notas
  notas: (
    <>
      <path d="M4 20h16" />
      <path d="M15.5 5.5l3 3L9 18l-4 1 1-4 9.5-9.5z" />
    </>
  ),
  // livro aberto
  conteudo: (
    <>
      <path d="M12 6c-1.8-1.3-4-2-6.5-2H3v13h2.5c2.5 0 4.7.7 6.5 2 1.8-1.3 4-2 6.5-2H21V4h-2.5C16 4 13.8 4.7 12 6z" />
      <path d="M12 6v13" />
    </>
  ),
  // alvo: avaliações
  avaliacoes: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  // barras: fechamento bimestral
  "fechamento-bim": (
    <>
      <path d="M4 20h16" />
      <rect x="6" y="11" width="3" height="6" rx="0.6" />
      <rect x="11" y="7" width="3" height="10" rx="0.6" />
      <rect x="16" y="13" width="3" height="4" rx="0.6" />
    </>
  ),
  // bandeira: fechamento anual
  "fechamento-anual": (
    <>
      <path d="M6 21V4" />
      <path d="M6 4h11l-2 3.5L17 11H6" />
    </>
  ),
  // balão de conversa com linhas: conselho de classe
  conselho: (
    <>
      <path d="M4 5h16v11H9l-4 3.5V16H4z" />
      <path d="M8 9h8" />
      <path d="M8 12.5h5" />
    </>
  ),
  // duas pessoas: relação de alunos
  alunos: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M16 6.2a3 3 0 0 1 0 5.6" />
      <path d="M17 14.4A5.5 5.5 0 0 1 20.5 19" />
    </>
  ),
  // relógio: pendências de frequência
  "pend-frequencia": (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.5l3 2" />
    </>
  ),
  // marcador de página: pendências de conteúdo
  "pend-conteudo": (
    <>
      <path d="M7 4h10v16l-5-3.5L7 20z" />
    </>
  ),
  casa: (
    <>
      <path d="M4 11.5 12 4l8 7.5" />
      <path d="M6 10.5V20h12v-9.5" />
    </>
  ),
  sair: (
    <>
      <path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" />
      <path d="M10 8l-4 4 4 4" />
      <path d="M6 12h10" />
    </>
  ),
  trilha: <path d="M9 5l6 7-6 7" />,
  presente: <path d="M5 12.5l4.5 4.5L19 7" />,
  falta: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  justificada: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v5" />
      <path d="M12 16h.01" />
    </>
  ),
  // folha com bolinhas, uma pintada: cartão-resposta
  prova: (
    <>
      <path d="M6.5 3h11A1.5 1.5 0 0 1 19 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z" />
      <circle cx="9.5" cy="8.5" r="1.6" fill="currentColor" />
      <circle cx="14.5" cy="8.5" r="1.6" />
      <circle cx="9.5" cy="13.5" r="1.6" />
      <circle cx="14.5" cy="13.5" r="1.6" fill="currentColor" />
      <path d="M8.5 17.5h7" />
    </>
  ),
  camera: (
    <>
      <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2.2h6L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
      <circle cx="12" cy="13" r="3.4" />
    </>
  ),
  imprimir: (
    <>
      <path d="M7 9V4h10v5" />
      <path d="M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-5A1.5 1.5 0 0 1 5.5 9h13a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H17" />
      <path d="M7 14h10v6H7z" />
    </>
  ),
  copiar: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.6" />
      <path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  mais: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  // bandeira: alunos em atenção
  atencao: (
    <>
      <path d="M6 21V4" />
      <path d="M6 4.5c2.5-1.4 4.6-.6 6.5.3s4 1.7 5.5.6v8.2c-1.5 1.1-3.6.3-5.5-.6s-4-1.7-6.5-.3" />
    </>
  ),
};

export function Icone({
  nome,
  tamanho = 24,
  traco = 1.7,
  style,
  className,
}: {
  nome: NomeIcone;
  tamanho?: number;
  traco?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={traco}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {CAMINHOS[nome]}
    </svg>
  );
}
