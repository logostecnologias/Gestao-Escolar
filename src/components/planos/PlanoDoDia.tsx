"use client";

/**
 * Fim da chamada: "Plano de hoje". Só a confirmação — configurar o plano é no
 * módulo Planos de Aula. Componente sem plano → não aparece nada.
 */
import "@/app/prova/prova.css";
import "@/app/planos/planos.css";
import { useCallback, useEffect, useState } from "react";
import { pedir } from "@/lib/prova/http";
import type { AulaVista } from "@/lib/planos/semana";
import type { ItemPlano } from "@/lib/planos/tipos";
import { AulaCartao } from "./AulaCartao";

interface Hoje {
  plano: { id: string; nomeDisciplina: string; itens: ItemPlano[] } | null;
  idBimestre?: string;
  aula?: AulaVista | null;
  habilidades?: { codigo: string; texto: string }[];
}

export function PlanoDoDia({
  idTurma,
  nomeTurma,
  idDisciplina,
  data,
  idBimestre,
}: {
  idTurma: string;
  nomeTurma: string;
  idDisciplina: string;
  data: string;
  idBimestre: string;
}) {
  const [hoje, setHoje] = useState<Hoje | null>(null);

  const carregar = useCallback(async () => {
    try {
      const q = new URLSearchParams({ turma: idTurma, disciplina: idDisciplina, data, bimestre: idBimestre });
      setHoje(await pedir<Hoje>(`/api/planos/hoje?${q}`));
    } catch {
      // o cartão é um extra: sem ele a chamada segue igual
      setHoje({ plano: null });
    }
  }, [idTurma, idDisciplina, data, idBimestre]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (!hoje?.plano || !hoje.aula) return null;
  const link = `/planos/ver?id=${hoje.plano.id}&turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}&data=${data}`;
  return (
    <div className="plano-hoje">
      <h2>Plano de hoje · {hoje.plano.nomeDisciplina}</h2>
      <AulaCartao
        aula={hoje.aula}
        planoId={hoje.plano.id}
        itens={hoje.plano.itens}
        habilidades={hoje.habilidades ?? []}
        idBimestre={hoje.idBimestre ?? idBimestre}
        onMudou={carregar}
        compacto
        linkAlterar={link}
      />
    </div>
  );
}
