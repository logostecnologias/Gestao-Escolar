import { Suspense } from "react";
import FichaCliente from "./FichaCliente";

export default function FichaPagina() {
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
      <FichaCliente />
    </Suspense>
  );
}
