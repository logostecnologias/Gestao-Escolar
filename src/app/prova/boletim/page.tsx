import { Suspense } from "react";
import BoletimCliente from "./BoletimCliente";

export default function BoletimPagina() {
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
      <BoletimCliente />
    </Suspense>
  );
}
