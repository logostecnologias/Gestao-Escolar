import { Suspense } from "react";
import ProvasCliente from "./ProvasCliente";

export default function Provas() {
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
      <ProvasCliente />
    </Suspense>
  );
}
