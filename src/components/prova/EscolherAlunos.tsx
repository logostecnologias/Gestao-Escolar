"use client";

/**
 * QUEM VAI FAZER A PROVA — o professor desmarca quem não faz (faltou,
 * transferido, faz em outro dia) e só esses ficam de fora das cópias com nome
 * e dos cartões. Vale para o PDF da prova e para os cartões separados.
 *
 * A escolha fica guardada neste aparelho, por prova.
 */
import { useEffect, useState } from "react";

interface Aluno {
  numero: number;
  nome: string;
}

const chave = (idProva: string) => `sieg.imprimir.${idProva}`;

/** Estado da escolha: começa com todos marcados (ou o que foi guardado). */
export function useEscolhaDeAlunos(idProva: string, alunos: Aluno[]) {
  const [fora, setFora] = useState<Set<number>>(new Set());

  useEffect(() => {
    try {
      const salvo = localStorage.getItem(chave(idProva));
      if (salvo) setFora(new Set((JSON.parse(salvo) as number[]).filter((n) => Number.isInteger(n))));
    } catch {
      /* sem armazenamento ou dado estranho: todos marcados */
    }
  }, [idProva]);

  function mudar(novo: Set<number>) {
    setFora(novo);
    try {
      if (novo.size) localStorage.setItem(chave(idProva), JSON.stringify([...novo]));
      else localStorage.removeItem(chave(idProva));
    } catch {
      /* ignora */
    }
  }

  const escolhidos = alunos.filter((a) => !fora.has(a.numero));
  return {
    escolhidos,
    marcado: (n: number) => !fora.has(n),
    alternar: (n: number) => {
      const novo = new Set(fora);
      if (novo.has(n)) novo.delete(n);
      else novo.add(n);
      mudar(novo);
    },
    todos: () => mudar(new Set()),
    nenhum: () => mudar(new Set(alunos.map((a) => a.numero))),
  };
}

export type EscolhaDeAlunos = ReturnType<typeof useEscolhaDeAlunos>;

export function EscolherAlunos({ alunos, escolha }: { alunos: Aluno[]; escolha: EscolhaDeAlunos }) {
  const [aberto, setAberto] = useState(false);
  const n = escolha.escolhidos.length;
  const total = alunos.length;
  const deFora = alunos.filter((a) => !escolha.marcado(a.numero));

  return (
    <section className="cartao escolher-alunos" aria-label="Alunos que vão fazer a prova">
      <div className="escolher-topo">
        <div>
          <h2>Quem vai fazer a prova</h2>
          <p>
            <b>
              {n} de {total}
            </b>{" "}
            {n === total ? "alunos — todos" : n === 1 ? "aluno" : "alunos"}
            {deFora.length > 0 && deFora.length <= 3 && (
              <span className="escolher-fora"> · fora: {deFora.map((a) => primeiro(a.nome)).join(", ")}</span>
            )}
          </p>
        </div>
        <button type="button" className="btn btn-fantasma btn-auto" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? "Fechar" : "Escolher alunos"}
        </button>
      </div>

      {aberto && (
        <>
          <div className="escolher-atalhos">
            <button type="button" className="link-acao" onClick={escolha.todos} disabled={n === total}>
              Marcar todos
            </button>
            <button type="button" className="link-acao" onClick={escolha.nenhum} disabled={n === 0}>
              Desmarcar todos
            </button>
          </div>
          <ul className="escolher-lista">
            {alunos.map((a) => (
              <li key={a.numero}>
                <label>
                  <input type="checkbox" checked={escolha.marcado(a.numero)} onChange={() => escolha.alternar(a.numero)} />
                  <span className="escolher-num">{a.numero}</span>
                  <span className="escolher-nome">{a.nome}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="nota-rodape" style={{ margin: "10px 0 0" }}>
            Só os marcados saem com nome no PDF e nos cartões. Para quem fizer depois, imprima um em branco.
          </p>
        </>
      )}
    </section>
  );
}

function primeiro(nome: string) {
  return nome.trim().split(/\s+/)[0] || nome;
}
