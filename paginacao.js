// Busca todas as páginas; não confunde o limite do servidor com o total de registros.
export async function lerTudo(pagina, tamanho = 500) {
  const linhas = [];
  for (let inicio = 0; ; inicio += tamanho) {
    const r = await pagina(inicio, inicio + tamanho - 1);
    if (r.error) throw r.error;
    const lote = r.data || [];
    linhas.push(...lote);
    if (lote.length < tamanho) return linhas;
  }
}
