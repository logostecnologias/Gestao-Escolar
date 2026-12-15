"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Topo } from "@/components/Topo";
import { Icone, type NomeIcone } from "@/components/Icone";

/** Submódulos de Avaliações. */
const SUBMODULOS: { rota: string; nome: string; descricao: string; icone: NomeIcone; cor: string }[] = [
  {
    rota: "/prova",
    nome: "Provas e gabaritos",
    descricao: "Marque o gabarito, imprima os cartões-resposta e corrija apontando a câmera.",
    icone: "prova",
    cor: "#5B4FA3",
  },
  {
    rota: "/prova/trabalhos",
    nome: "Trabalhos e seminários",
    descricao: "Seminários, trabalhos e apresentações: você digita a nota de cada aluno.",
    icone: "avaliacoes",
    cor: "#E3A52E",
  },
  {
    rota: "/prova/boletim",
    nome: "Boletim da turma",
    descricao: "Provas e trabalhos lado a lado, com a média de cada aluno.",
    icone: "notas",
    cor: "#1E7A6B",
  },
];

function Avaliacoes() {
  const router = useRouter();
  const busca = useSearchParams();
  const idTurma = busca.get("turma") ?? "";
  const nomeTurma = busca.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  return (
    <div className="tela">
      <Topo
        trilha={[
          { rotulo: "Turmas", href: "/turmas" },
          { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
          { rotulo: "Avaliações" },
        ]}
      />
      <div className="conteudo">
        <h1 className="secao-titulo">Avaliações</h1>
        <p className="secao-sub" style={{ marginBottom: 24 }}>
          Tudo que vira nota: provas, trabalhos e seminários. As notas entram no boletim e vão ao Geduc.
        </p>
        <div className="grade-modulos">
          {SUBMODULOS.map((m) => (
            <button
              key={m.rota}
              className="modulo"
              style={{ ["--cor" as string]: m.cor }}
              onClick={() => router.push(`${m.rota}?${sufixo}`)}
            >
              <span className="icone">
                <Icone nome={m.icone} tamanho={26} />
              </span>
              <span className="nome">{m.nome}</span>
              <span className="desc-modulo">{m.descricao}</span>
              <span className="rodape">
                <span className="abrir">Abrir</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AvaliacoesPagina() {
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
      <Avaliacoes />
    </Suspense>
  );
}
