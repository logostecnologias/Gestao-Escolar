/**
 * MARCA — o logo do SIEG (identidade "Giz & Grifo").
 *
 * Símbolo: um s grifado com marca-texto. Regra da marca: o s nunca muda de cor —
 * é sempre lousa sobre amarelo. Por isso, sobre fundo escuro (`tom="giz"`), o
 * símbolo vai dentro do selo claro; sobre fundo claro, aparece solto.
 * Na palavra "sieg", o pingo do i é um grifo.
 *
 * Tudo em curvas (ver marca-vetores.ts) — não depende da fonte carregar.
 */
import {
  GRIFO,
  GRIFO_PONTA_D,
  GRIFO_PONTA_E,
  PALAVRA_PATH,
  PINGO,
  S_PATH,
} from "./marca-vetores";

function SimboloG() {
  return (
    <>
      <polygon points={GRIFO} fill="var(--marca-texto)" />
      <polygon points={GRIFO_PONTA_E} fill="var(--marca-texto-escuro)" />
      <polygon points={GRIFO_PONTA_D} fill="var(--marca-texto-escuro)" />
      <path d={S_PATH} fill="var(--lousa)" />
    </>
  );
}

/** Símbolo solto — para fundos claros. */
export function Simbolo({ tamanho = 34 }: { tamanho?: number }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 40 40"
      aria-hidden="true"
      style={{ display: "block", flex: "none", overflow: "visible" }}
    >
      <SimboloG />
    </svg>
  );
}

/** Selo (símbolo no quadrado papel) — para fundos escuros e ícone do app. */
export function Selo({ tamanho = 34 }: { tamanho?: number }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 48 48"
      aria-hidden="true"
      style={{ display: "block", flex: "none" }}
    >
      <rect width="48" height="48" rx="12.5" fill="var(--papel)" />
      <g transform="translate(3.75 .5)">
        <SimboloG />
      </g>
    </svg>
  );
}

/** A palavra "sieg" com o pingo-grifo. `altura` inclui a perna do g. */
export function Palavra({ altura = 36, cor = "var(--lousa)" }: { altura?: number; cor?: string }) {
  return (
    <svg
      width={(altura * 184) / 104}
      height={altura}
      viewBox="0 22 184 104"
      aria-hidden="true"
      style={{ display: "block", flex: "none" }}
    >
      <path d={PALAVRA_PATH} fill={cor} />
      <polygon points={PINGO} fill="var(--marca-texto)" />
    </svg>
  );
}

export function Marca({
  tom = "ink",
  tamanho = 34,
  comTexto = true,
  nomeCompleto = false,
}: {
  tom?: "ink" | "giz";
  tamanho?: number;
  comTexto?: boolean;
  /** Mostra "Sistema Integrado de Educação e Gestão" abaixo, alinhado à palavra. */
  nomeCompleto?: boolean;
}) {
  const escuro = tom === "giz";
  const vao = Math.round(tamanho * 0.3);
  const assinatura = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: vao }}>
      {escuro ? <Selo tamanho={tamanho} /> : <Simbolo tamanho={tamanho} />}
      {comTexto && (
        <Palavra altura={Math.round(tamanho * 1.05)} cor={escuro ? "var(--giz)" : "var(--lousa)"} />
      )}
    </span>
  );
  if (!nomeCompleto) {
    return (
      <span role="img" aria-label="SIEG — Sistema Integrado de Educação e Gestão" style={{ display: "inline-flex" }}>
        {assinatura}
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label="SIEG — Sistema Integrado de Educação e Gestão"
      style={{ display: "inline-flex", flexDirection: "column", gap: Math.round(tamanho * 0.22) }}
    >
      {assinatura}
      <span
        aria-hidden="true"
        style={{
          paddingLeft: comTexto ? tamanho + vao : 0,
          fontSize: Math.max(12, Math.round(tamanho * 0.36)),
          fontWeight: 400,
          lineHeight: 1.3,
          letterSpacing: "0.01em",
          color: escuro ? "var(--giz-suave)" : "var(--tinta-suave)",
        }}
      >
        Sistema Integrado de Educação e Gestão
      </span>
    </span>
  );
}
