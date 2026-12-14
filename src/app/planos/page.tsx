import { Suspense } from "react";
import PlanosCliente from "./PlanosCliente";

export default function Planos() {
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
      <PlanosCliente />
    </Suspense>
  );
}
