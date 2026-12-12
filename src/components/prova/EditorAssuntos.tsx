"use client";

/**
 * ASSUNTO DE CADA QUESTÃO (opcional) — é o que alimenta o Banco de questões:
 * com o assunto marcado, o professor vê quanto os alunos acertam de cada
 * conteúdo, somando todas as provas e turmas.
 *
 * Como as questões costumam vir em blocos do mesmo conteúdo, há um atalho
 * "da questão X à Y" além da lista uma a uma. As sugestões vêm dos assuntos
 * que o professor já usou em outras provas (carregadas só ao abrir).
 */
import { useEffect, useId, useState } from "react";
import { pedir } from "@/lib/prova/http";
import { MAX_ASSUNTO } from "@/lib/prova/tipos";

export function EditorAssuntos({
  assuntos,
  onMudar,
}: {
  assuntos: string[];
  onMudar: (novos: string[]) => void;
}) {
  const idLista = useId();
  const n = assuntos.length;
  const [aberto, setAberto] = useState(false);
  const [de, setDe] = useState("1");
  const [ate, setAte] = useState(String(n));
  const [texto, setTexto] = useState("");
  const [sugestoes, setSugestoes] = useState<string[]>([]);
  const marcadas = assuntos.filter((a) => a.trim()).length;

  useEffect(() => {
    if (!aberto || sugestoes.length) return;
    pedir<{ assuntos: { assunto: string }[] }>("/api/provas/banco")
      .then((d) => setSugestoes(d.assuntos.map((a) => a.assunto)))
      .catch(() => {
        /* sem sugestão: digita à mão */
      });
  }, [aberto, sugestoes.length]);

  // assuntos já digitados nesta prova também viram sugestão
  const todas = [...new Set([...assuntos.map((a) => a.trim()).filter(Boolean), ...sugestoes])];

  function aplicarFaixa() {
    const a = Math.max(1, Math.min(n, Number(de) || 1));
    const b = Math.max(a, Math.min(n, Number(ate) || n));
    const t = texto.trim().replace(/\s+/g, " ").slice(0, MAX_ASSUNTO);
    onMudar(assuntos.map((x, i) => (i >= a - 1 && i <= b - 1 ? t : x)));
    // já deixa o próximo bloco engatilhado
    if (b < n) {
      setDe(String(b + 1));
      setAte(String(n));
    }
    setTexto("");
  }

  return (
    <details className="cartao assuntos" open={aberto} onToggle={(e) => setAberto((e.target as HTMLDetailsElement).open)}>
      <summary>
        <span>
          <b>Assunto das questões</b> <span className="assuntos-opcional">opcional</span>
        </span>
        <span className="assuntos-cont">
          {marcadas} de {n}
        </span>
      </summary>
      <p className="nota-rodape">
        Marque o conteúdo de cada questão (ex.: Frações). No Banco de questões você vê quanto os alunos acertam de cada
        assunto, somando todas as provas e turmas.
      </p>

      <datalist id={idLista}>
        {todas.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      <div className="assuntos-faixa">
        <span>Da</span>
        <input aria-label="Da questão" inputMode="numeric" value={de} onChange={(e) => setDe(e.target.value.replace(/\D/g, ""))} />
        <span>à</span>
        <input aria-label="Até a questão" inputMode="numeric" value={ate} onChange={(e) => setAte(e.target.value.replace(/\D/g, ""))} />
        <input
          className="assuntos-texto"
          aria-label="Assunto"
          placeholder="Assunto"
          list={idLista}
          maxLength={MAX_ASSUNTO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), aplicarFaixa())}
        />
        <button type="button" className="btn btn-fantasma btn-auto" onClick={aplicarFaixa}>
          Aplicar
        </button>
      </div>

      <ol className="assuntos-lista">
        {assuntos.map((a, i) => (
          <li key={i}>
            <span className="q-num">{String(i + 1).padStart(2, "0")}</span>
            <input
              aria-label={`Assunto da questão ${i + 1}`}
              list={idLista}
              maxLength={MAX_ASSUNTO}
              value={a}
              placeholder="—"
              onChange={(e) => onMudar(assuntos.map((x, j) => (j === i ? e.target.value : x)))}
            />
          </li>
        ))}
      </ol>
    </details>
  );
}
