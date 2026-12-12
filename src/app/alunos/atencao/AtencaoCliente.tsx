"use client";

/**
 * ALUNOS EM ATENÇÃO — quem precisa de um olhar mais de perto, juntando o que
 * só o SIEG tem junto: chamadas, provas corrigidas e anotações. Serve para a
 * busca ativa, para chamar o responsável e para chegar preparado ao conselho.
 * Os graves (faltas seguidas, frequência baixa, média muito baixa) vêm primeiro.
 */
import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DIAS_OCORRENCIAS,
  DIAS_PARA_CORRIGIR,
  FREQUENCIA_MINIMA,
  LIMITE_FALTAS_SEGUIDAS,
  LIMITE_OCORRENCIAS,
  LIMITE_SEM_CARTAO,
  MEDIA_GRAVE,
  MIN_AULAS_FREQUENCIA,
  ordenarPorAtencao,
} from "@/lib/turma/resumo";
import { MEDIA_ESCOLA } from "@/lib/prova/relatorio";
import { linkFicha, useResumoTurma } from "@/lib/turma/cliente";
import { Sinais, resumoCurto } from "@/components/turma/Sinais";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";

export default function AtencaoCliente() {
  const router = useRouter();
  const params = useSearchParams();
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;

  const { dados, erro } = useResumoTurma(idTurma);
  const lista = useMemo(() => ordenarPorAtencao(dados?.alunos ?? []), [dados]);
  const graves = lista.filter((a) => a.sinais.some((s) => s.grave)).length;

  const trilha = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Alunos", href: `/alunos?${sufixo}` },
    { rotulo: "Em atenção" },
  ];

  if (!dados) {
    return (
      <div className="tela">
        <Topo trilha={trilha} />
        <div className="centro">
          <div className="spinner" />
          <p>Olhando chamadas, provas e anotações…</p>
        </div>
      </div>
    );
  }

  const semDados = dados.fontes.chamadas === 0 && dados.fontes.provas === 0 && dados.fontes.anotacoes === 0;

  return (
    <div className="tela">
      <Topo trilha={trilha} />
      <div className="conteudo">
        <h1 className="secao-titulo">Alunos em atenção</h1>
        <p className="secao-sub">Quem precisa de um olhar mais de perto, pelas suas chamadas, provas e anotações.</p>

        {erro && <div className="alerta alerta-erro">{erro}</div>}
        {dados.avisos.map((a) => (
          <div key={a} className="alerta alerta-info">
            {a}
          </div>
        ))}

        {lista.length > 0 && (
          <div className="resumo-provas at-resumo">
            <div className="num-prova" data-alerta={graves > 0 || undefined}>
              <b>{graves}</b>
              <span>{graves === 1 ? "caso urgente" : "casos urgentes"}</span>
            </div>
            <div className="num-prova">
              <b>{lista.length - graves}</b>
              <span>para acompanhar</span>
            </div>
          </div>
        )}

        {lista.length === 0 ? (
          <div className="vazio">
            <span className="vazio-icone">
              <Icone nome="atencao" tamanho={34} />
            </span>
            {semDados ? (
              <>
                <h2>Ainda sem dados desta turma</h2>
                <p>
                  Os sinais aparecem conforme você faz chamadas, corrige provas e escreve anotações aqui no SIEG.
                </p>
              </>
            ) : (
              <>
                <h2>Nenhum aluno em atenção</h2>
                <p>Ninguém acendeu nenhum dos sinais abaixo. Bom sinal!</p>
              </>
            )}
          </div>
        ) : (
          <ul className="al-lista">
            {lista.map((a) => (
              <li key={a.chave}>
                <button
                  type="button"
                  className="al-item"
                  data-grave={a.sinais.some((s) => s.grave) || undefined}
                  onClick={() => router.push(linkFicha(idTurma, nomeTurma, a))}
                >
                  <span className="al-nome">{a.nome}</span>
                  <Sinais sinais={a.sinais} />
                  <span className="al-meta">{resumoCurto(a)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <details className="cartao at-regras">
          <summary>Como o SIEG escolhe</summary>
          <ul>
            <li>
              <b className="sinal" data-grave>urgente</b> Faltou as últimas {LIMITE_FALTAS_SEGUIDAS} aulas seguidas (ou mais).
            </li>
            <li>
              <b className="sinal" data-grave>urgente</b> Frequência abaixo de {FREQUENCIA_MINIMA}%, depois de pelo menos{" "}
              {MIN_AULAS_FREQUENCIA} aulas registradas. Falta justificada conta como presença.
            </li>
            <li>
              <b className="sinal">acompanhar</b> Média abaixo de {MEDIA_ESCOLA} nas provas corrigidas (urgente se abaixo de{" "}
              {MEDIA_GRAVE}).
            </li>
            <li>
              <b className="sinal">acompanhar</b> Sem nota em {LIMITE_SEM_CARTAO} provas ou mais (provas com mais de{" "}
              {DIAS_PARA_CORRIGIR} dias).
            </li>
            <li>
              <b className="sinal">acompanhar</b> {LIMITE_OCORRENCIAS} ocorrências ou mais nos últimos {DIAS_OCORRENCIAS} dias.
            </li>
          </ul>
          <p className="nota-rodape">
            Só conta o que foi feito aqui no SIEG ({dados.fontes.chamadas}{" "}
            {dados.fontes.chamadas === 1 ? "chamada" : "chamadas"}, {dados.fontes.provas}{" "}
            {dados.fontes.provas === 1 ? "prova" : "provas"}, {dados.fontes.anotacoes}{" "}
            {dados.fontes.anotacoes === 1 ? "anotação" : "anotações"}). Chamada lançada direto no Geduc não entra.
          </p>
        </details>
      </div>
    </div>
  );
}
