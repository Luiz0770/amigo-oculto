import { sb, chamarFuncao, mensagemErro, erroDeLogin } from './cliente.js';
import { el, render, carregando, cabecalho } from './ui.js';
import { mascararTelefone, normalizarTelefone, telefoneValido, emailDoTelefone } from './telefone.js';
import { telaAdmin } from './admin.js';

async function iniciar(aviso = '') {
  carregando();
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return telaEntrada(aviso);
    const { data: ehAdmin, error: erroAdmin } = await sb.rpc('is_admin');
    if (erroAdmin) throw erroAdmin;
    if (ehAdmin) return telaAdmin({ sair });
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
  telaEntrada();
}

function telaErroConexao(erro) {
  render(el('section', { class: 'card centro' },
    el('p', { class: 'erro' }, mensagemErro(erro)),
    el('button', { onclick: () => iniciar() }, 'Tentar de novo')));
}

function campo(rotulo, entrada, ...extras) {
  return el('label', { class: 'campo' }, el('span', {}, rotulo), entrada, extras);
}

function telaEntradaOrganizador() {
  const erro = el('p', { class: 'erro', role: 'alert' });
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
    cabecalho('🎁 Amigo Oculto da Família'),
    el('form', { class: 'card', novalidate: true, onsubmit: enviar },
      el('h2', {}, 'Entrar como organizador'),
      campo('E-mail', email),
      campo('Senha', senha),
      erro,
      botao),
    el('button', { type: 'button', class: 'link', onclick: () => telaEntrada() }, '← Voltar'));
  email.focus();
}

function telaEntrada(aviso = '', aba = 'entrar') {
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
      type: 'button', role: 'tab', 'aria-selected': String(!criando),
      class: criando ? '' : 'ativa', onclick: () => telaEntrada('', 'entrar'),
    }, 'Entrar'),
    el('button', {
      type: 'button', role: 'tab', 'aria-selected': String(criando),
      class: criando ? 'ativa' : '', onclick: () => telaEntrada('', 'criar'),
    }, 'Criar conta'));

  render(
    cabecalho('🎁 Amigo Oculto da Família'),
    el('form', { class: 'card', novalidate: true, onsubmit: enviar },
      abas,
      criando ? campo('Seu nome (como a família te conhece)', nome) : null,
      campo('Telefone com DDD', telefone, dicaTelefone),
      campo('Senha (mínimo 6 caracteres)', senha),
      erro,
      botao),
    el('button', { type: 'button', class: 'link', onclick: telaEntradaOrganizador }, 'Sou o organizador'));
  (criando ? nome : telefone).focus();
}

async function telaParticipante(eu) {
  carregando();
  try {
    const { data: sorteio, error } = await sb.from('sorteio').select('status').eq('id', 1).single();
    if (error) throw error;

    const topo = cabecalho(`Olá, ${eu.nome}!`, el('button', { class: 'secundario', onclick: sair }, 'Sair'));

    if (sorteio.status !== 'realizado') {
      render(topo, el('section', { class: 'card centro' },
        el('p', { class: 'emoji', 'aria-hidden': 'true' }, '🎁'),
        el('h2', {}, 'Aguardando o sorteio'),
        el('p', {}, 'O sorteio ainda não foi feito. Volte aqui quando o organizador avisar.'),
        el('button', { class: 'secundario', onclick: () => telaParticipante(eu) }, 'Atualizar')));
      return;
    }

    const area = el('div');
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
        area.replaceChildren(
          el('p', {}, 'Seu amigo oculto é'),
          el('p', { class: 'nome-amigo' }, nome ?? '—'),
          el('p', { class: 'dica' }, 'Guarde segredo! 🤫'));
        botao.remove();
      },
    }, 'Ver meu amigo oculto');

    render(topo, el('section', { class: 'card centro' },
      el('p', { class: 'emoji', 'aria-hidden': 'true' }, '🎉'),
      el('h2', {}, 'O sorteio foi realizado!'),
      area, erro, botao));
  } catch (e) {
    telaErroConexao(e);
  }
}

iniciar();
