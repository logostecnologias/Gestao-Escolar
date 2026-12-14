import { Suspense } from "react";
import PlanoCliente from "./PlanoCliente";

export default function VerPlano() {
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
      <PlanoCliente />
    </Suspense>
  );
}
