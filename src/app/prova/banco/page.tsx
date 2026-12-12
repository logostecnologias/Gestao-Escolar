import { Suspense } from "react";
import BancoCliente from "./BancoCliente";

export default function BancoPagina() {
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
      <BancoCliente />
    </Suspense>
  );
}
