/** Faz o navegador baixar um texto como arquivo (funciona também no iPhone). */
export function baixarTexto(nome: string, conteudo: string, tipo = "text/csv;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // o Safari precisa da URL viva um pouco depois do clique
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
