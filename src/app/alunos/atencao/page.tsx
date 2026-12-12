import { Suspense } from "react";
import AtencaoCliente from "./AtencaoCliente";

export default function AtencaoPagina() {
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
      <AtencaoCliente />
    </Suspense>
  );
}
