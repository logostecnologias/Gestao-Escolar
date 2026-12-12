"use client";

/**
 * USAR EM OUTRA TURMA — o professor escolhe a turma e cai na tela de prova
 * nova dela, já com esta prova como ponto de partida (mesmas questões,
 * gabarito e assuntos; a lista de alunos é a da outra turma).
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Turma } from "@/lib/geduc/tipos";
import { pedir } from "@/lib/prova/http";

export function UsarEmOutraTurma({ idProva, idTurmaAtual }: { idProva: string; idTurmaAtual: string }) {
  const router = useRouter();
  const [turmas, setTurmas] = useState<Turma[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState("");

  async function abrir() {
    setAberto(true);
    setErro("");
    if (turmas) return;
    try {
      const d = await pedir<{ turmas: Turma[] }>("/api/turmas");
      setTurmas(d.turmas);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui buscar as turmas.");
    }
  }

  function ir(t: Turma) {
    router.push(`/prova?turma=${t.idTurma}&nome=${encodeURIComponent(t.nome)}&base=${idProva}`);
  }

  if (!aberto) {
    return (
      <button type="button" className="link-acao usar-outra" onClick={abrir}>
        Usar esta prova em outra turma
      </button>
    );
  }

  return (
    <div className="cartao usar-outra-painel">
      <h2>Usar em qual turma?</h2>
      <p className="nota-rodape">
        A prova é copiada com o gabarito e os assuntos. Dá para escolher esta mesma turma (para o ano que vem, por
        exemplo).
      </p>
      {erro && <div className="alerta alerta-erro">{erro}</div>}
      {!turmas && !erro && <div className="spinner" />}
      {turmas && (
        <div className="usar-outra-turmas">
          {turmas.map((t) => (
            <button key={t.idTurma} type="button" className="btn btn-fantasma" onClick={() => ir(t)}>
              {t.nome}
              {t.idTurma === idTurmaAtual && <small> (esta)</small>}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="link-acao" onClick={() => setAberto(false)}>
        Cancelar
      </button>
    </div>
  );
}
