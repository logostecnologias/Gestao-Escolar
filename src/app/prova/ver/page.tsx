import { Suspense } from "react";
import ProvaDetalhe from "./ProvaDetalhe";

export default function ProvaPagina() {
  return (
    <Suspense
      fallback={
        <div className="tela">
          <div className="centro">
            <div className="spinner" />
          </div>
        </div>
      }
    >
      <ProvaDetalhe />
    </Suspense>
  );
}
