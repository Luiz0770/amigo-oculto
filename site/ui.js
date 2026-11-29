// Cria um elemento: el('button', { class: 'x', onclick: fn, disabled: true }, 'texto', outroNo)
export function el(tag, atributos = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(atributos)) {
    if (valor === false || valor == null) continue;
    if (chave.startsWith('on')) no.addEventListener(chave.slice(2), valor);
    else if (chave === 'class') no.className = valor;
    else no.setAttribute(chave, valor === true ? '' : String(valor));
  }
  for (const filho of filhos.flat(Infinity)) {
    if (filho == null || filho === false) continue;
    no.append(filho instanceof Node ? filho : String(filho));
  }
  return no;
}

export function render(...nos) {
  document.getElementById('app').replaceChildren(...nos);
}

export function carregando(texto = 'Carregando…') {
  render(el('p', { class: 'carregando' }, texto));
}

export function cabecalho(titulo, ...botoes) {
  return el('header', { class: 'topo' }, el('h1', {}, titulo), el('div', { class: 'acoes' }, botoes));
}
