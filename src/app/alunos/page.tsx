import { Suspense } from "react";
import AlunosCliente from "./AlunosCliente";

export default function AlunosPagina() {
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
      <AlunosCliente />
    </Suspense>
  );
}
