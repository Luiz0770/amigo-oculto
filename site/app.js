import { sb, chamarFuncao, mensagemErro, erroDeLogin } from './cliente.js';
import { el, render, carregando, cabecalho, campo, campoSenha } from './ui.js';
import { roletaRevelar } from './roleta.js';
import { mascararTelefone, normalizarTelefone, telefoneValido, emailDoTelefone } from './telefone.js';
import { telaAdmin } from './admin.js';

// /amigo-oculto/admin/ é a entrada do organizador; a raiz é a entrada da família.
const NA_PAGINA_ADMIN = /\/admin\/?$/.test(location.pathname);

async function iniciar(aviso = '') {
  carregando();
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return NA_PAGINA_ADMIN ? telaPaginaAdmin() : telaEntrada(aviso);
    const { data: ehAdmin, error: erroAdmin } = await sb.rpc('is_admin');
    if (erroAdmin) throw erroAdmin;
    if (ehAdmin) return telaAdmin({ sair });
    if (NA_PAGINA_ADMIN) {
      return telaEntradaOrganizador('Você está conectado como participante. Entre com a conta do organizador.');
    }
    const { data: eu, error } = await sb
      .from('participantes')
      .select('id, nome')
      .eq('id', session.user.id)
      .maybeSingle();
    if (error) throw error;
    if (!eu) {
      await sb.auth.signOut();
      return telaEntrada('Sua conta foi removida pelo organizador.');
    }
    return telaParticipante(eu);
  } catch (erro) {
    telaErroConexao(erro);
  }
}

async function sair() {
  await sb.auth.signOut();
  iniciar();
}

function telaErroConexao(erro) {
  render('simples', el('section', { class: 'secao centro' },
    el('p', { class: 'erro' }, mensagemErro(erro)),
    el('button', { onclick: () => iniciar() }, 'Tentar de novo')));
}

// Letreiro à esquerda no computador; em cima no celular.
function letreiro(linha1, linha2, texto) {
  return el('header', { class: 'letreiro' },
    el('span', { class: 'letreiro-presente', 'aria-hidden': 'true' }, '🎁'),
    el('h1', {}, el('span', { class: 'neon-rosa' }, linha1), ' ', el('span', { class: 'neon-ciano' }, linha2)),
    el('p', {}, texto));
}

const letreiroFamilia = () => letreiro('Amigo', 'Oculto', 'O sorteio da família. Entre, espere a hora e descubra quem você tirou.');
const letreiroPainel = () => letreiro('Painel do', 'organizador', 'Cadastros, regras e sorteio em um só lugar.');

async function telaPaginaAdmin() {
  const { data: configurado, error } = await sb.rpc('admin_configurado');
  if (error) return telaErroConexao(error);
  return configurado ? telaEntradaOrganizador() : telaConfigurarOrganizador();
}

// Primeiro acesso a /admin: o próprio organizador define o e-mail e a senha.
// Depois que existe um organizador, a função configurar-admin recusa novas tentativas.
function telaConfigurarOrganizador() {
  const erro = el('p', { class: 'erro', role: 'alert' });
  const email = el('input', { name: 'email', type: 'email', autocomplete: 'username', required: true, value: 'admin@amigo-oculto.local' });
  const senha = el('input', { name: 'senha', type: 'password', autocomplete: 'new-password', minlength: 6, required: true });
  const confirmacao = el('input', { name: 'confirmacao', type: 'password', autocomplete: 'new-password', required: true });
  const dica = el('small');
  const botao = el('button', { type: 'submit', disabled: true }, 'Criar acesso do organizador');

  function validar() {
    const iguais = senha.value === confirmacao.value;
    dica.textContent = confirmacao.value && !iguais ? 'As senhas não são iguais.' : '';
    botao.disabled = !(email.value.includes('@') && senha.value.length >= 6 && iguais);
  }
  for (const campoAtual of [email, senha, confirmacao]) campoAtual.addEventListener('input', validar);

  async function enviar(evento) {
    evento.preventDefault();
    botao.disabled = true;
    erro.textContent = '';
    try {
      await chamarFuncao('configurar-admin', { email: email.value.trim(), senha: senha.value });
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: senha.value });
      if (error) throw new Error(erroDeLogin(error, 'E-mail ou senha incorretos.'));
      await iniciar();
    } catch (e) {
      erro.textContent = mensagemErro(e);
      validar();
    }
  }

  render(
    'entrada',
    letreiroPainel(),
    el('form', { class: 'secao', novalidate: true, onsubmit: enviar },
      el('h2', {}, 'Primeiro acesso'),
      el('p', { class: 'dica' }, 'Defina o e-mail e a senha que você vai usar para entrar no painel. Isso só pode ser feito uma vez.'),
      campo('E-mail', email),
      campoSenha('Senha (mínimo 6 caracteres)', senha),
      campoSenha('Repita a senha', confirmacao, dica),
      erro,
      botao));
  senha.focus();
}

function telaEntradaOrganizador(aviso = '') {
  const erro = el('p', { class: 'erro', role: 'alert' }, aviso);
  const email = el('input', { name: 'email', type: 'email', autocomplete: 'username', required: true });
  const senha = el('input', { name: 'senha', type: 'password', autocomplete: 'current-password', required: true });
  const botao = el('button', { type: 'submit', disabled: true }, 'Entrar no painel');

  const validar = () => { botao.disabled = !(email.value.includes('@') && senha.value.length >= 6); };
  email.addEventListener('input', validar);
  senha.addEventListener('input', validar);

  async function enviar(evento) {
    evento.preventDefault();
    botao.disabled = true;
    erro.textContent = '';
    try {
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: senha.value });
      if (error) throw new Error(erroDeLogin(error, 'E-mail ou senha incorretos.'));
      await iniciar();
    } catch (e) {
      erro.textContent = mensagemErro(e);
      validar();
    }
  }

  render(
    'entrada',
    letreiroPainel(),
    el('form', { class: 'secao', novalidate: true, onsubmit: enviar },
      el('h2', {}, 'Entrar'),
      campo('E-mail', email),
      campoSenha('Senha', senha),
      erro,
      botao));
  email.focus();
}

// Troca a senha só com o telefone (decisão do organizador: sem comprovação).
function telaNovaSenha(telefoneDigitado = '') {
  const erro = el('p', { class: 'erro', role: 'alert' });
  const telefone = el('input', {
    name: 'telefone', type: 'tel', inputmode: 'numeric', autocomplete: 'tel',
    placeholder: '(11) 98765-4321', required: true, value: telefoneDigitado,
  });
  const dicaTelefone = el('small');
  const senha = el('input', { name: 'senha', type: 'password', autocomplete: 'new-password', minlength: 6, required: true });
  const confirmacao = el('input', { name: 'confirmacao', type: 'password', autocomplete: 'new-password', required: true });
  const dicaSenha = el('small');
  const botao = el('button', { type: 'submit', disabled: true }, 'Trocar senha e entrar');

  function validar() {
    const telefoneOk = telefoneValido(telefone.value);
    const iguais = senha.value === confirmacao.value;
    dicaTelefone.textContent = telefone.value && !telefoneOk ? 'Digite DDD + número com 9 dígitos.' : '';
    dicaSenha.textContent = confirmacao.value && !iguais ? 'As senhas não são iguais.' : '';
    botao.disabled = !(telefoneOk && senha.value.length >= 6 && iguais);
  }
  telefone.addEventListener('input', () => {
    telefone.value = mascararTelefone(telefone.value);
    validar();
  });
  senha.addEventListener('input', validar);
  confirmacao.addEventListener('input', validar);

  async function enviar(evento) {
    evento.preventDefault();
    botao.disabled = true;
    erro.textContent = '';
    const tel = normalizarTelefone(telefone.value);
    try {
      await chamarFuncao('redefinir-senha', { telefone: tel, senha: senha.value });
      const { error } = await sb.auth.signInWithPassword({ email: emailDoTelefone(tel), password: senha.value });
      if (error) throw new Error(erroDeLogin(error));
      await iniciar();
    } catch (e) {
      erro.textContent = mensagemErro(e);
      validar();
    }
  }

  render(
    'entrada',
    letreiroFamilia(),
    el('form', { class: 'secao', novalidate: true, onsubmit: enviar },
      el('h2', {}, 'Nova senha'),
      el('p', { class: 'dica' }, 'Digite o telefone do seu cadastro e escolha uma senha nova.'),
      campo('Telefone com DDD', telefone, dicaTelefone),
      campoSenha('Nova senha (mínimo 6 caracteres)', senha),
      campoSenha('Repita a nova senha', confirmacao, dicaSenha),
      erro,
      botao,
      el('button', { type: 'button', class: 'secundario', onclick: () => telaEntrada('', 'entrar') }, 'Voltar')));
  validar();
  (telefoneDigitado ? senha : telefone).focus();
}

function telaEntrada(aviso = '', aba = 'criar') {
  const criando = aba === 'criar';
  const erro = el('p', { class: 'erro', role: 'alert' }, aviso);
  const nome = el('input', { name: 'nome', maxlength: 40, autocomplete: 'name', required: true });
  const telefone = el('input', {
    name: 'telefone', type: 'tel', inputmode: 'numeric', autocomplete: 'tel',
    placeholder: '(11) 98765-4321', required: true,
  });
  const dicaTelefone = el('small');
  const senha = el('input', {
    name: 'senha', type: 'password', minlength: 6, required: true,
    autocomplete: criando ? 'new-password' : 'current-password',
  });
  const botao = el('button', { type: 'submit', disabled: true }, criando ? 'Criar conta' : 'Entrar');

  function validar() {
    const telefoneOk = telefoneValido(telefone.value);
    dicaTelefone.textContent = telefone.value && !telefoneOk ? 'Digite DDD + número com 9 dígitos.' : '';
    const nomeOk = !criando || nome.value.trim().length > 0;
    botao.disabled = !(telefoneOk && nomeOk && senha.value.length >= 6);
  }
  telefone.addEventListener('input', () => {
    telefone.value = mascararTelefone(telefone.value);
    validar();
  });
  nome.addEventListener('input', validar);
  senha.addEventListener('input', validar);

  async function enviar(evento) {
    evento.preventDefault();
    botao.disabled = true;
    erro.textContent = '';
    const tel = normalizarTelefone(telefone.value);
    try {
      if (criando) await chamarFuncao('cadastrar', { nome: nome.value.trim(), telefone: tel, senha: senha.value });
      const { error } = await sb.auth.signInWithPassword({ email: emailDoTelefone(tel), password: senha.value });
      if (error) throw new Error(erroDeLogin(error));
      await iniciar();
    } catch (e) {
      erro.textContent = mensagemErro(e);
      validar();
    }
  }

  const abas = el('div', { class: 'abas', role: 'tablist' },
    el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(criando),
      class: criando ? 'ativa' : '', onclick: () => telaEntrada('', 'criar'),
    }, 'Criar conta'),
    el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(!criando),
      class: criando ? '' : 'ativa', onclick: () => telaEntrada('', 'entrar'),
    }, 'Entrar'));

  render(
    'entrada',
    letreiroFamilia(),
    el('form', { class: 'secao', novalidate: true, onsubmit: enviar },
      abas,
      criando ? campo('Seu nome (como a família te conhece)', nome) : null,
      campo('Telefone com DDD', telefone, dicaTelefone),
      campoSenha('Senha (mínimo 6 caracteres)', senha),
      erro,
      botao,
      criando ? null : el('button', {
        type: 'button', class: 'secundario', onclick: () => telaNovaSenha(telefone.value),
      }, 'Esqueci minha senha')));
  (criando ? nome : telefone).focus();
}

// Lembretes deste aparelho. Sem armazenamento (aba privada), a roleta só gira de novo.
function lembrado(marca) {
  try { return localStorage.getItem(marca) !== null; } catch { return false; }
}

function lembrar(marca) {
  try { localStorage.setItem(marca, '1'); } catch { /* segue sem lembrar */ }
}

async function telaParticipante(eu) {
  carregando();
  try {
    const { data: sorteio, error } = await sb.from('sorteio').select('status, realizado_em').eq('id', 1).single();
    if (error) throw error;

    const topo = cabecalho(`Olá, ${eu.nome}!`, el('button', { class: 'secundario', onclick: sair }, 'Sair'));

    if (sorteio.status !== 'realizado') {
      render('participante', topo, el('section', { class: 'secao centro' },
        el('p', { class: 'emoji flutua', 'aria-hidden': 'true' }, '🎁'),
        el('h2', {}, 'Aguardando o sorteio'),
        el('p', {}, 'O sorteio ainda não foi liberado. Volte aqui quando o organizador avisar.'),
        el('button', { class: 'secundario', onclick: () => telaParticipante(eu) }, 'Atualizar')));
      return;
    }

    // A roleta gira uma vez por sorteio neste aparelho; depois, o nome aparece direto.
    const marca = `sorteou:${eu.id}:${sorteio.realizado_em}`;
    const jaSorteou = lembrado(marca);
    const titulo = el('h2', {}, jaSorteou ? 'Você já sorteou!' : 'Chegou a hora do sorteio!');
    const area = el('div', {}, jaSorteou ? null : el('p', {}, 'Toque no botão para descobrir quem você vai tirar.'));
    const erro = el('p', { class: 'erro', role: 'alert' });
    const botao = el('button', {
      onclick: async () => {
        botao.disabled = true;
        erro.textContent = '';
        const { data: nome, error: e } = await sb.rpc('meu_amigo');
        if (e) {
          erro.textContent = mensagemErro(e);
          botao.disabled = false;
          return;
        }
        if (!nome) {
          erro.textContent = 'Você não entrou neste sorteio. Fale com o organizador.';
          return;
        }
        if (!jaSorteou) {
          // Os nomes só enfeitam a roleta: sem eles, ela gira com figuras.
          const { data: nomes } = await sb.rpc('nomes_da_roleta');
          lembrar(marca);
          await roletaRevelar({ nomes: nomes ?? [], amigo: nome });
        }
        titulo.textContent = 'Você já sorteou!';
        area.replaceChildren(
          el('p', {}, 'Seu amigo oculto é'),
          el('p', { class: 'nome-amigo' }, nome),
          el('p', { class: 'dica' }, 'Guarde segredo! 🤫'));
        botao.remove();
      },
    }, jaSorteou ? 'Ver meu amigo oculto' : 'Sortear meu amigo oculto');

    render('participante', topo, el('section', { class: 'secao centro' },
      el('p', { class: 'emoji flutua', 'aria-hidden': 'true' }, '🎉'),
      titulo, area, erro, botao));
  } catch (e) {
    telaErroConexao(e);
  }
}

iniciar();
