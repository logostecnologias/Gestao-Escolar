/**
 * MARCA — o logo do LOGOS Escola.
 *
 * Um ladrilho de lousa com um traço de giz: o "risco" que o professor faz na
 * caderneta. O mesmo gesto da chamada. `tom="giz"` para usar sobre fundo escuro.
 */
export function Marca({
  tom = "ink",
  tamanho = 34,
  comTexto = true,
}: {
  tom?: "ink" | "giz";
  tamanho?: number;
  comTexto?: boolean;
}) {
  const corTexto = tom === "giz" ? "var(--giz)" : "var(--tinta)";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 11 }}>
      <svg
        width={tamanho}
        height={tamanho}
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        style={{ flex: "none", transform: "rotate(-3deg)" }}
      >
        <rect x="2" y="2" width="36" height="36" rx="11" fill="var(--lousa)" />
        <rect
          x="4.5"
          y="4.5"
          width="31"
          height="31"
          rx="8.5"
          fill="none"
          stroke="var(--giz)"
          strokeOpacity="0.28"
          strokeWidth="1.3"
        />
        {/* traço de giz: o risco da chamada */}
        <path
          d="M11 21.5l5.5 6L29 13"
          fill="none"
          stroke="var(--ocre)"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {comTexto && (
        <span
          style={{
            fontFamily: "var(--fonte-titulo)",
            fontWeight: 600,
            fontSize: tamanho * 0.56,
            color: corTexto,
            letterSpacing: "-0.01em",
            lineHeight: 1,
          }}
        >
          LOGOS<span style={{ color: "var(--ocre)" }}>.</span>
          <span style={{ fontWeight: 400, opacity: 0.75 }}> Escola</span>
        </span>
      )}
    </span>
  );
}
