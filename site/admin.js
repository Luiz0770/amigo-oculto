import { sb, chamarFuncao, mensagemErro } from './cliente.js';
import { el, render, carregando, cabecalho } from './ui.js';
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

  const recarregar = () => carregar().catch((e) => alert(mensagemErro(e)));

  async function alternar(de, para, caixa) {
    caixa.disabled = true;
    const { error } = caixa.checked
      ? await sb.from('permissoes').insert({ participante_id: de, pode_tirar_id: para })
      : await sb.from('permissoes').delete().eq('participante_id', de).eq('pode_tirar_id', para);
    if (error) {
      alert(mensagemErro(error));
      return recarregar();
    }
    dados.permissoes = caixa.checked
      ? [...dados.permissoes, { participante_id: de, pode_tirar_id: para }]
      : dados.permissoes.filter((p) => !(p.participante_id === de && p.pode_tirar_id === para));
    desenhar();
  }

  async function remover(pessoa) {
    if (!confirm(`Remover ${pessoa.nome} do sorteio? A conta será apagada.`)) return;
    try {
      await chamarFuncao('remover-participante', { id: pessoa.id });
      await carregar();
    } catch (e) {
      alert(mensagemErro(e));
    }
  }

  async function realizar() {
    if (!confirm('Todos já se cadastraram? Depois do sorteio, novos cadastros ficam bloqueados.')) return;
    erroSorteio = '';
    try {
      await chamarFuncao('sortear');
    } catch (e) {
      erroSorteio = mensagemErro(e);
    }
    await recarregar();
  }

  async function desfazer() {
    if (!confirm('Desfazer o sorteio? Todos os resultados serão apagados e será preciso sortear de novo.')) return;
    const { error } = await sb.rpc('desfazer_sorteio');
    if (error) alert(mensagemErro(error));
    await recarregar();
  }

  function desenhar() {
    const { participantes, permissoes, sorteio } = dados;
    const aberto = sorteio.status === 'aberto';
    const pode = new Set(permissoes.map((p) => chave(p.participante_id, p.pode_tirar_id)));

    const topo = cabecalho('Painel do organizador',
      el('button', { class: 'secundario', onclick: () => { encerrar(); sair(); } }, 'Sair'));

    const cadastrados = el('section', { class: 'card' },
      el('h2', {}, `Cadastrados (${participantes.length})`),
      participantes.length === 0 ? el('p', { class: 'dica' }, 'Ninguém se cadastrou ainda.') : null,
      el('ul', { class: 'lista' }, participantes.map((p) => el('li', {},
        el('div', {},
          el('strong', {}, p.nome),
          el('small', {}, `${formatarTelefone(p.telefone)} · ${formatoData.format(new Date(p.criado_em))}`)),
        aberto
          ? el('button', { class: 'secundario perigo', onclick: () => remover(p) }, 'Remover')
          : null))),
      el('button', { class: 'secundario', onclick: recarregar }, 'Atualizar lista'));

    const regras = el('section', { class: 'card' },
      el('h2', {}, 'Quem pode tirar quem'),
      el('p', { class: 'dica' }, aberto
        ? 'Toque no nome para abrir. Desmarque quem a pessoa NÃO pode tirar.'
        : 'As regras ficam travadas depois do sorteio.'),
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
      ? el('section', { class: 'card' },
        el('h2', {}, 'Sorteio'),
        el('p', {}, 'Quando todos tiverem se cadastrado e as regras estiverem prontas, faça o sorteio.'),
        el('p', { class: 'erro', role: 'alert' }, erroSorteio),
        el('button', { onclick: realizar }, 'Realizar sorteio'))
      : el('section', { class: 'card' },
        el('h2', {}, 'Sorteio'),
        el('p', {}, `Sorteio realizado em ${formatoData.format(new Date(sorteio.realizado_em))}.`),
        el('p', { class: 'dica' }, 'Ninguém, nem o organizador, vê quem tirou quem pelo aplicativo.'),
        el('button', { class: 'secundario', onclick: desfazer }, 'Desfazer sorteio'));

    render(topo, cadastrados, regras, secaoSorteio);
  }

  carregando('Carregando painel…');
  try {
    await carregar();
  } catch (e) {
    render(el('section', { class: 'card centro' },
      el('p', { class: 'erro' }, mensagemErro(e)),
      el('button', { onclick: () => telaAdmin({ sair }) }, 'Tentar de novo')));
    return;
  }

  // Novos cadastros (ou remoções) aparecem sozinhos no painel.
  canal = sb.channel('painel-cadastros')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'participantes' }, recarregar)
    .subscribe();
}
