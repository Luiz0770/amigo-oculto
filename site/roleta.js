// Palco em tela cheia com a roleta de nomes. Só apresenta: quem sorteia é o servidor.
import { el } from './ui.js';
import { montarSequencia } from './sequencia.js';

const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function criarRolo() {
  const lista = el('div', { class: 'rolo-lista' });
  return { lista, no: el('div', { class: 'rolo', 'aria-hidden': 'true' }, lista) };
}

function preencher(lista, itens) {
  lista.replaceChildren(...itens.map((item) => el('div', { class: 'rolo-item' }, item)));
}

const deslocar = (linhas) => `translateY(calc(var(--linha) * ${-linhas}))`;

// Gira sem parar, enquanto o servidor trabalha.
function girarSemFim(lista, nomes) {
  const bloco = montarSequencia(nomes, '🎁', 10);
  preencher(lista, [...bloco, ...bloco]);
  return lista.animate(
    [{ transform: deslocar(0) }, { transform: deslocar(bloco.length) }],
    { duration: bloco.length * 75, iterations: Infinity },
  );
}

// Espera a animação, mas sem ficar presa a ela: em aba oculta ou celular em economia
// de bateria, os quadros podem atrasar.
async function terminar(animacao, duracao) {
  await Promise.race([animacao.finished.catch(() => {}), esperar(duracao + 400)]);
  if (animacao.playState === 'running') animacao.finish();
}

// Desacelera até parar com `final` na linha do meio.
function pararEm(lista, nomes, final, voltas, duracao) {
  preencher(lista, montarSequencia(nomes, final, voltas));
  return lista.animate(
    [{ transform: deslocar(0) }, { transform: deslocar(voltas - 1) }],
    { duration: duracao, easing: 'cubic-bezier(.1, .7, .08, 1)', fill: 'forwards' },
  );
}

function soltarConfete(palco) {
  if (semMovimento()) return;
  const tela = el('canvas', { class: 'confete', 'aria-hidden': 'true' });
  palco.append(tela);
  const largura = (tela.width = innerWidth);
  const altura = (tela.height = innerHeight);
  const pincel = tela.getContext('2d');
  const cores = ['#ff5fa8', '#5fd0e4', '#e0c074', '#a99be0'];
  const pedacos = Array.from({ length: 150 }, (_, i) => ({
    x: largura / 2, y: altura * 0.45, cor: cores[i % cores.length],
    vx: (Math.random() - 0.5) * largura * 0.022, vy: -Math.random() * 17 - 4,
    lado: Math.random() * 7 + 5, giro: Math.random() * Math.PI,
  }));
  const inicio = performance.now();
  (function quadro(agora) {
    if (agora - inicio > 4000 || !tela.isConnected) return tela.remove();
    pincel.clearRect(0, 0, largura, altura);
    pincel.globalAlpha = Math.min(1, Math.max(0, (4000 - (agora - inicio)) / 900));
    for (const p of pedacos) {
      p.vy += 0.36;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.giro += 0.12;
      pincel.save();
      pincel.translate(p.x, p.y);
      pincel.rotate(p.giro);
      pincel.fillStyle = p.cor;
      pincel.fillRect(-p.lado / 2, -p.lado / 4, p.lado, p.lado / 2);
      pincel.restore();
    }
    requestAnimationFrame(quadro);
  })(inicio);
}

function abrirPalco(titulo, rolos, rodape) {
  const tituloNo = el('h2', { class: 'palco-titulo', tabindex: -1 }, titulo);
  const corpo = el('div', { class: `rolos rolos-${rolos.length}` }, rolos.map((r) => r.no));
  const rodapeNo = el('div', { class: 'palco-rodape' }, rodape);
  const palco = el('dialog', { class: 'palco' }, el('div', { class: 'palco-conteudo', 'aria-live': 'polite' }, tituloNo, corpo, rodapeNo));
  document.body.append(palco);
  palco.showModal();
  tituloNo.focus();
  let fechar;
  const fechado = new Promise((resolver) => {
    fechar = () => { palco.close(); palco.remove(); resolver(); };
  });
  palco.addEventListener('close', () => fechar());
  return { palco, tituloNo, corpo, rodapeNo, fechado, fechar };
}

function mostrarFim({ palco, tituloNo, corpo, rodapeNo, fechar }, titulo, conteudo, textoBotao) {
  const botao = el('button', { type: 'button', onclick: () => fechar() }, textoBotao);
  tituloNo.textContent = titulo;
  corpo.replaceWith(el('div', { class: 'palco-fim' }, conteudo));
  rodapeNo.replaceChildren(botao);
  botao.focus();
  soltarConfete(palco);
}

// Participante: a roleta para no nome que o servidor já sorteou para ele.
export async function roletaRevelar({ nomes, amigo }) {
  const rolo = criarRolo();
  const pular = el('button', { type: 'button', class: 'secundario' }, 'Pular animação');
  const cena = abrirPalco('Quem será?', [rolo], pular);
  if (!semMovimento()) {
    const animacao = pararEm(rolo.lista, nomes, amigo, 44, 6000);
    const aoCancelar = (evento) => { evento.preventDefault(); animacao.finish(); };
    pular.addEventListener('click', () => animacao.finish());
    cena.palco.addEventListener('cancel', aoCancelar);
    await terminar(animacao, 6000);
    cena.palco.removeEventListener('cancel', aoCancelar);
    rolo.no.classList.add('parou');
    await esperar(650);
  }
  mostrarFim(cena, 'Seu amigo oculto é', [
    el('p', { class: 'nome-amigo' }, amigo),
    el('p', { class: 'dica' }, 'Guarde segredo! 🤫'),
  ], 'Fechar');
  await cena.fechado;
}

// Organizador: os nomes giram enquanto o servidor sorteia, e param em presentes.
// Nunca mostra quem tirou quem. Se `tarefa` falhar, fecha o palco e repassa o erro.
export async function roletaSorteio({ nomes, tarefa }) {
  const rolos = [criarRolo(), criarRolo(), criarRolo()];
  const cena = abrirPalco('Sorteando…', rolos, null);
  const travar = (evento) => evento.preventDefault();
  cena.palco.addEventListener('cancel', travar);
  try {
    if (semMovimento()) {
      await tarefa();
    } else {
      rolos.forEach((r) => girarSemFim(r.lista, nomes));
      await Promise.all([tarefa(), esperar(2600)]);
      await Promise.all(rolos.map(async (r, i) => {
        r.lista.getAnimations().forEach((a) => a.cancel());
        const duracao = 1900 + i * 900;
        await terminar(pararEm(r.lista, nomes, '🎁', 18 + i * 7, duracao), duracao);
        r.no.classList.add('parou');
      }));
      await esperar(500);
    }
  } catch (erro) {
    cena.fechar();
    throw erro;
  }
  cena.palco.removeEventListener('cancel', travar);
  mostrarFim(cena, 'Sorteio realizado!', [
    el('p', { class: 'palco-emoji', 'aria-hidden': 'true' }, '🎁'),
    el('p', {}, 'Cada pessoa já pode abrir o link e descobrir quem tirou.'),
  ], 'Voltar ao painel');
  await cena.fechado;
}
