"use client";

import { Suspense } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { MODULOS } from "@/lib/modulos";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

function Hub() {
  const router = useRouter();
  const params = useParams();
  const busca = useSearchParams();
  const idTurma = String(params.id ?? "");
  const nomeTurma = busca.get("nome") ?? "Turma";

  function abrir(rota: string) {
    router.push(`${rota}?turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`);
  }

  return (
    <div className="tela">
      <Topo trilha={[{ rotulo: "Turmas", href: "/turmas" }, { rotulo: nomeTurma }]} />

      <div className="conteudo">
        <h1 className="secao-titulo">O que vamos fazer?</h1>
        <p className="secao-sub">Tudo do Geduc, aqui — começando pela chamada.</p>

        <div className="grade-modulos">
          {MODULOS.map((m) => (
            <button
              key={m.chave}
              className={`modulo ${m.destaque ? "destaque" : ""} ${m.pronto ? "" : "em-breve"}`}
              style={{ ["--cor" as string]: m.cor }}
              disabled={!m.pronto}
              onClick={() => m.rota && abrir(m.rota)}
            >
              <span className="icone">
                <Icone nome={m.icone} tamanho={26} />
              </span>
              <span className="nome">{m.nome}</span>
              <span className="desc">{m.descricao}</span>
              <span className="rodape">
                {m.pronto ? (
                  <>
                    <span className="abrir">Abrir</span>
                    {m.destaque && <span className="tag tag-nova">novo</span>}
                  </>
                ) : (
                  <span className="tag tag-breve">em breve</span>
                )}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function TurmaHub() {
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
      <Hub />
    </Suspense>
  );
}
