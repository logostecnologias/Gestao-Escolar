import { Suspense } from "react";
import ChamadaCliente from "./ChamadaCliente";

export default function Chamada() {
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
      <ChamadaCliente />
    </Suspense>
  );
}
