"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Turma } from "@/lib/geduc/tipos";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

const CORES = ["#1E7A6B", "#CF6A4C", "#3E6B9E", "#E0A32C", "#6E8C3A", "#8A5A86", "#1E8AA0"];

export default function Turmas() {
  const router = useRouter();
  const [turmas, setTurmas] = useState<Turma[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/turmas");
        if (r.status === 401) {
          router.replace("/");
          return;
        }
        const d = await r.json();
        if (!r.ok) {
          setErro(d.erro ?? "Não foi possível carregar as turmas.");
          return;
        }
        setTurmas(d.turmas);
      } catch {
        setErro("Sem conexão.");
      }
    })();
  }, [router]);

  async function sair() {
    await fetch("/api/sair", { method: "POST" });
    router.replace("/");
  }

  return (
    <div className="tela">
      <Topo
        trilha={[{ rotulo: "Turmas" }]}
        acao={
          <button className="btn-fantasma" style={{ width: "auto", padding: "9px 14px", gap: 7 }} onClick={sair}>
            <Icone nome="sair" tamanho={18} /> Sair
          </button>
        }
      />

      <div className="conteudo">
        <h1 className="secao-titulo">Suas turmas</h1>
        <p className="secao-sub">Escolha uma turma para começar.</p>

        {erro && <div className="alerta alerta-erro">{erro}</div>}

        {!turmas && !erro && (
          <div className="centro">
            <div className="spinner" />
            <p>Carregando suas turmas…</p>
          </div>
        )}

        {turmas && turmas.length === 0 && (
          <div className="alerta alerta-info">Nenhuma turma encontrada para este ano letivo.</div>
        )}

        {turmas && turmas.length > 0 && (
          <div className="grade-turmas">
            {turmas.map((t, i) => (
              <button
                key={t.idTurma}
                className="turma"
                style={{ ["--cor" as string]: CORES[i % CORES.length] }}
                onClick={() => router.push(`/turma/${t.idTurma}?nome=${encodeURIComponent(t.nome)}`)}
              >
                <span className="icone">
                  <Icone nome="alunos" tamanho={26} />
                </span>
                <span>
                  <span className="rotulo">Turma</span>
                  <span className="nome">{t.nome.replace(/^Turma\s+/i, "")}</span>
                </span>
                <span className="seta">
                  <Icone nome="trilha" tamanho={22} />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
