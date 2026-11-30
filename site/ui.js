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

const OLHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>';

// Campo de senha com o olhinho à direita, que mostra ou esconde o que foi digitado.
export function campoSenha(rotulo, entrada, ...extras) {
  entrada.id = `campo-${entrada.name}`;
  const olho = el('button', { type: 'button', class: 'olho' });
  function mostrar(visivel) {
    entrada.type = visivel ? 'text' : 'password';
    olho.innerHTML = `${OLHO}${visivel ? '<path d="M4 4l16 16"/>' : ''}</svg>`;
    olho.setAttribute('aria-label', visivel ? 'Ocultar senha' : 'Mostrar senha');
  }
  olho.addEventListener('mousedown', (evento) => evento.preventDefault()); // o teclado do celular continua aberto
  olho.addEventListener('click', () => {
    const { selectionStart, selectionEnd } = entrada;
    mostrar(entrada.type === 'password');
    entrada.setSelectionRange(selectionStart, selectionEnd);
  });
  mostrar(false);
  return el('div', { class: 'campo' },
    el('label', { for: entrada.id }, rotulo),
    el('div', { class: 'senha' }, entrada, olho),
    extras);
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
