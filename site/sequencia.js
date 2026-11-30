// Monta a lista de nomes que passa na roleta. Puro: só decide a ordem do que aparece.
// O resultado do sorteio vem pronto do servidor; a roleta apenas o apresenta.
export const ENFEITES = ['🎁', '✨', '🎄', '⭐', '🎉'];

// Devolve `voltas` itens, depois o `final`, depois um item extra (a linha de baixo da janela).
export function montarSequencia(nomes, final, voltas, aleatorio = Math.random) {
  const base = nomes.length > 0 ? nomes : ENFEITES;
  const sequencia = [];
  const escolher = (proibidos) => {
    const livres = base.filter((nome) => !proibidos.includes(nome));
    const opcoes = livres.length > 0 ? livres : base;
    return opcoes[Math.floor(aleatorio() * opcoes.length)];
  };
  for (let i = 0; i < voltas; i++) {
    const anterior = sequencia.at(-1);
    sequencia.push(escolher(i === voltas - 1 ? [anterior, final] : [anterior]));
  }
  sequencia.push(final);
  sequencia.push(escolher([final]));
  return sequencia;
}
