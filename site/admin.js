import { sb, chamarFuncao, mensagemErro } from './cliente.js';
import { el, render, carregando, cabecalho, confirmar, avisar } from './ui.js';
import { formatarTelefone } from './telefone.js';

const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const chave = (de, para) => `${de}>${para}`;

export async function telaAdmin({ sair }) {
  let dados = null; // { participantes, permissoes, sorteio }
  let erroSorteio = '';
  let canal = null;
  const abertos = new Set(); // blocos "quem pode tirar" expandidos

  function encerrar() {
    if (canal) sb.removeChannel(canal);
    canal = null;
  }

  async function carregar() {
    const { data, error } = await sb.rpc('painel_admin');
    if (error) throw error;
    dados = data;
    desenhar();
  }

  const recarregar = () => carregar().catch((e) => avisar(mensagemErro(e)));

  async function alternar(de, para, caixa) {
    caixa.disabled = true;
    const { error } = caixa.checked
      ? await sb.from('permissoes').insert({ participante_id: de, pode_tirar_id: para })
      : await sb.from('permissoes').delete().eq('participante_id', de).eq('pode_tirar_id', para);
    if (error) {
      await avisar(mensagemErro(error));
      return recarregar();
    }
    dados.permissoes = caixa.checked
      ? [...dados.permissoes, { participante_id: de, pode_tirar_id: para }]
      : dados.permissoes.filter((p) => !(p.participante_id === de && p.pode_tirar_id === para));
    desenhar();
  }

  async function remover(pessoa) {
    const liberado = dados.sorteio.status !== 'aberto';
    const sim = await confirmar({
      titulo: `Remover ${pessoa.nome}?`,
      texto: liberado
        ? 'O sorteio já foi liberado: remover esta pessoa cancela o sorteio e apaga todos os resultados. A conta dela também será apagada, e isso não pode ser desfeito.'
        : 'A conta desta pessoa será apagada, e isso não pode ser desfeito. Para voltar, ela precisa se cadastrar de novo.',
      acao: liberado ? 'Cancelar sorteio e remover' : 'Remover',
      perigo: true,
    });
    if (!sim) return;
    try {
      // O servidor só remove com o sorteio aberto.
      if (liberado) {
        const { error } = await sb.rpc('desfazer_sorteio');
        if (error) throw error;
      }
      await chamarFuncao('remover-participante', { id: pessoa.id });
    } catch (e) {
      await avisar(mensagemErro(e));
    }
    await recarregar();
  }

  async function liberar(evento) {
    const botao = evento.currentTarget;
    const total = dados.participantes.length;
    const sim = await confirmar({
      titulo: 'Liberar o sorteio?',
      texto: `Cadastrados: ${total}. Cada pessoa poderá entrar e sortear. Novos cadastros e mudanças nas regras ficam bloqueados.`,
      acao: 'Liberar sorteio',
    });
    if (!sim) return;
    erroSorteio = '';
    try {
      botao.disabled = true;
      botao.textContent = 'Liberando…';
      await chamarFuncao('sortear');
    } catch (e) {
      erroSorteio = mensagemErro(e);
    }
    await recarregar();
  }

  async function cancelar() {
    const sim = await confirmar({
      titulo: 'Cancelar o sorteio?',
      texto: 'Todos os resultados serão apagados. Quem já sorteou terá que sortear de novo quando você liberar.',
      acao: 'Cancelar sorteio',
      perigo: true,
    });
    if (!sim) return;
    const { error } = await sb.rpc('desfazer_sorteio');
    if (error) await avisar(mensagemErro(error));
    await recarregar();
  }

  function desenhar() {
    const { participantes, permissoes, sorteio } = dados;
    const aberto = sorteio.status === 'aberto';
    const pode = new Set(permissoes.map((p) => chave(p.participante_id, p.pode_tirar_id)));

    const topo = cabecalho('Painel do organizador',
      el('button', { class: 'secundario', onclick: () => { encerrar(); sair(); } }, 'Sair'));

    const cadastrados = el('section', { class: 'secao area-cadastrados' },
      el('h2', {}, `Cadastrados (${participantes.length})`),
      participantes.length === 0 ? el('p', { class: 'dica' }, 'Ninguém se cadastrou ainda.') : null,
      el('ul', { class: 'lista' }, participantes.map((p) => el('li', {},
        el('span', { class: 'avatar', 'aria-hidden': 'true' }, [...p.nome.trim()][0].toUpperCase()),
        el('div', { class: 'pessoa' },
          el('strong', {}, p.nome),
          el('small', {}, formatarTelefone(p.telefone)),
          el('small', {}, `Entrou em ${formatoData.format(new Date(p.criado_em))}`)),
        el('button', { class: 'secundario perigo', 'aria-label': `Remover ${p.nome}`, onclick: () => remover(p) }, 'Remover')))),
      el('button', { class: 'secundario', onclick: recarregar }, 'Atualizar lista'));

    const regras = el('section', { class: 'secao area-regras' },
      el('h2', {}, 'Quem pode tirar quem'),
      el('p', { class: 'dica' }, aberto
        ? 'Toque no nome para abrir. Desmarque quem a pessoa NÃO pode tirar.'
        : 'As regras ficam travadas enquanto o sorteio está liberado.'),
      participantes.map((p) => {
        const outros = participantes.filter((o) => o.id !== p.id);
        const total = outros.filter((o) => pode.has(chave(p.id, o.id))).length;
        const bloco = el('details', { open: abertos.has(p.id) },
          el('summary', {}, p.nome,
            el('span', { class: total === 0 ? 'contador zero' : 'contador' }, `${total} ${total === 1 ? 'opção' : 'opções'}`)),
          outros.map((o) => el('label', { class: 'opcao' },
            el('input', {
              type: 'checkbox',
              checked: pode.has(chave(p.id, o.id)),
              disabled: !aberto,
              onchange: (evento) => alternar(p.id, o.id, evento.target),
            }),
            o.nome)));
        bloco.addEventListener('toggle', () => (bloco.open ? abertos.add(p.id) : abertos.delete(p.id)));
        return bloco;
      }));

    const secaoSorteio = aberto
      ? el('section', { class: 'secao area-sorteio' },
        el('h2', {}, 'Sorteio'),
        el('p', {}, 'Quando todos tiverem se cadastrado e as regras estiverem prontas, libere o sorteio. Cada pessoa sorteia na própria conta.'),
        el('p', { class: 'erro', role: 'alert' }, erroSorteio),
        el('button', { class: 'destaque', onclick: liberar }, 'Liberar sorteio'))
      : el('section', { class: 'secao area-sorteio' },
        el('h2', {}, 'Sorteio'),
        el('p', { class: 'neon-ciano' }, 'Sorteio liberado!'),
        el('p', {}, `Desde ${formatoData.format(new Date(sorteio.realizado_em))}, cada pessoa pode entrar e sortear.`),
        el('p', { class: 'dica' }, 'Ninguém, nem o organizador, vê quem tirou quem pelo aplicativo.'),
        el('button', { class: 'secundario', onclick: cancelar }, 'Cancelar sorteio'));

    render('painel', topo, cadastrados, regras, secaoSorteio);
  }

  carregando('Carregando painel…');
  try {
    await carregar();
  } catch (e) {
    render('simples', el('section', { class: 'secao centro' },
      el('p', { class: 'erro' }, mensagemErro(e)),
      el('button', { onclick: () => telaAdmin({ sair }) }, 'Tentar de novo')));
    return;
  }

  // Novos cadastros (ou remoções) aparecem sozinhos no painel.
  canal = sb.channel('painel-cadastros')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'participantes' }, recarregar)
    .subscribe();
}
