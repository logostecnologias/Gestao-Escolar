/**
 * Lista de notas em PDF (nome do aluno e nota), gerada no navegador.
 * Usa o mesmo gerador de PDF dos documentos dos planos.
 */
import type { Bloco } from "@/lib/planos/documento";

export interface ListaNotas {
  nomeArquivo: string;
  titulo: string;
  /** linhas de identificação abaixo do título (turma, disciplina, data…) */
  campos: [string, string][];
  colunas: string[];
  /** peso de cada coluna na largura da página */
  larguras: number[];
  linhas: string[][];
}

export async function baixarNotasPdf(l: ListaNotas): Promise<void> {
  const blocos: Bloco[] = [
    { t: "titulo", texto: l.titulo },
    { t: "campos", campos: l.campos },
    { t: "tabela", colunas: l.colunas, larguras: l.larguras, linhas: l.linhas },
  ];
  const { gerarPdf } = await import("@/lib/planos/pdfDoc");
  const blob = await gerarPdf({ nomeArquivo: l.nomeArquivo, blocos });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${l.nomeArquivo}.pdf`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
