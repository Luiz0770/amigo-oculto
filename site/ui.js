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

// `tela` escolhe o layout no CSS: entrada, participante, painel ou simples.
export function render(tela, ...nos) {
  document.body.dataset.tela = tela;
  document.getElementById('app').replaceChildren(...nos);
}

export function carregando(texto = 'Carregando…') {
  render('simples', el('p', { class: 'carregando' }, texto));
}

export function cabecalho(titulo, ...botoes) {
  return el('header', { class: 'topo' }, el('h1', {}, titulo), el('div', { class: 'acoes' }, botoes));
}

export function campo(rotulo, entrada, ...extras) {
  return el('label', { class: 'campo' }, el('span', {}, rotulo), entrada, extras);
}

// Abre uma caixa de diálogo. Resolve true se a pessoa confirmar, false se cancelar ou apertar Esc.
export function confirmar({ titulo, texto, acao, perigo = false }) {
  return abrirCaixa(titulo, texto, (fechar) => [
    el('button', { type: 'button', class: 'secundario', onclick: () => fechar(false) }, 'Cancelar'),
    el('button', { type: 'button', class: perigo ? 'perigo' : '', onclick: () => fechar(true) }, acao),
  ]);
}

export function avisar(texto) {
  return abrirCaixa('Algo deu errado', texto, (fechar) => [
    el('button', { type: 'button', onclick: () => fechar(true) }, 'Entendi'),
  ]);
}

function abrirCaixa(titulo, texto, criarBotoes) {
  return new Promise((resolver) => {
    const caixa = el('dialog', { class: 'caixa' }, el('h2', {}, titulo), el('p', {}, texto));
    const fechar = (resposta) => {
      caixa.close();
      caixa.remove();
      resolver(resposta);
    };
    caixa.append(el('div', { class: 'caixa-acoes' }, criarBotoes(fechar)));
    caixa.addEventListener('close', () => fechar(false)); // Esc
    document.body.append(caixa);
    caixa.showModal();
  });
}
