import { Suspense } from "react";
import TrabalhosCliente from "./TrabalhosCliente";

export default function TrabalhosPagina() {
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
      <TrabalhosCliente />
    </Suspense>
  );
}
