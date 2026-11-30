// Uso: node tests/integracao.mjs cadastro   (fase 1)
//      node tests/integracao.mjs sorteio    (fase 2, depois de promover o admin de teste)
import assert from 'node:assert/strict';
import { SUPABASE_URL, SUPABASE_CHAVE } from '../site/config.js';
import { emailDoTelefone } from '../site/telefone.js';

const SENHA = 'teste-123456';
const CONTAS = [
  { nome: 'Teste Admin', telefone: '5599900000001' },
  { nome: 'Teste Ana', telefone: '5599900000002' },
  { nome: 'Teste Beto', telefone: '5599900000003' },
  { nome: 'Teste Caio', telefone: '5599900000004' },
];

async function chamar(caminho, { metodo = 'POST', token, corpo } = {}) {
  const headers = { apikey: SUPABASE_CHAVE, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${SUPABASE_URL}${caminho}`, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await r.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : null; } catch { json = texto; }
  return { status: r.status, json };
}

const cadastrar = (c, extra = {}) =>
  chamar('/functions/v1/cadastrar', { corpo: { nome: c.nome, telefone: c.telefone, senha: SENHA, ...extra } });
const ler = (tabela, token) => chamar(`/rest/v1/${tabela}?select=*`, { metodo: 'GET', token });
const rpc = (funcao, token, corpo = {}) => chamar(`/rest/v1/rpc/${funcao}`, { token, corpo });
const funcao = (nome, token, corpo = {}) => chamar(`/functions/v1/${nome}`, { token, corpo });

async function entrar(c) {
  const r = await chamar('/auth/v1/token?grant_type=password', {
    corpo: { email: emailDoTelefone(c.telefone), password: SENHA },
  });
  assert.equal(r.status, 200, `login de ${c.nome}: ${JSON.stringify(r.json)}`);
  return r.json.access_token;
}

async function faseCadastro() {
  for (const c of CONTAS) {
    const r = await cadastrar(c);
    assert.equal(r.status, 201, `cadastro de ${c.nome}: ${JSON.stringify(r.json)}`);
  }
  assert.equal((await cadastrar(CONTAS[1])).status, 409, 'telefone repetido deve dar 409');
  assert.equal((await cadastrar({ nome: 'X', telefone: '1234' })).status, 400, 'telefone inválido deve dar 400');
  assert.equal((await cadastrar({ nome: 'X', telefone: '5599900000009' }, { senha: '123' })).status, 400, 'senha curta deve dar 400');

  const tokenAna = await entrar(CONTAS[1]);
  const eu = await ler('participantes', tokenAna);
  assert.equal(eu.status, 200);
  assert.equal(eu.json.length, 1, 'participante comum só vê a própria linha');
  assert.equal(eu.json[0].nome, 'Teste Ana');

  assert.deepEqual((await ler('permissoes', tokenAna)).json, [], 'participante comum não vê permissões');
  assert.notEqual((await rpc('painel_admin', tokenAna)).status, 200, 'participante comum não abre o painel');

  const intruso = await chamar('/rest/v1/participantes', {
    token: tokenAna,
    corpo: { id: crypto.randomUUID(), nome: 'Intruso', telefone: '5599900000008' },
  });
  assert.notEqual(intruso.status, 201, 'cliente não insere participantes diretamente');

  console.log('Fase cadastro: OK');
}

async function faseSorteio() {
  const tokens = await Promise.all(CONTAS.map(entrar));
  const [tAdmin, tAna] = tokens;

  const painel = await rpc('painel_admin', tAdmin);
  assert.equal(painel.status, 200, JSON.stringify(painel.json));
  // Trava: esta fase sorteia, desfaz e remove. Nunca rodar com a família cadastrada.
  const telefonesDeTeste = new Set(CONTAS.map((c) => c.telefone));
  const reais = painel.json.participantes.filter((p) => !telefonesDeTeste.has(p.telefone)).length;
  assert.equal(reais, 0, `há ${reais} cadastro(s) real(is) no banco: teste cancelado`);
  assert.equal(painel.json.sorteio.status, 'aberto', 'há um sorteio feito no banco: teste cancelado');
  const id = Object.fromEntries(painel.json.participantes.map((p) => [p.nome, p.id]));
  for (const c of CONTAS) assert.ok(id[c.nome], `${c.nome} aparece no painel`);
  assert.ok(painel.json.permissoes.length >= 12, 'permissões padrão criadas pelo gatilho');

  assert.equal((await funcao('sortear', tAna)).status, 403, 'só o admin sorteia');

  // Regra: Ana só pode tirar Beto.
  for (const outro of ['Teste Admin', 'Teste Caio']) {
    const r = await chamar(
      `/rest/v1/permissoes?participante_id=eq.${id['Teste Ana']}&pode_tirar_id=eq.${id[outro]}`,
      { metodo: 'DELETE', token: tAdmin },
    );
    assert.ok(r.status < 300, `remover permissão: ${JSON.stringify(r.json)}`);
  }

  const s = await funcao('sortear', tAdmin);
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal(s.json.ok, true);
  assert.equal(s.json.pares, undefined, 'a resposta não expõe os pares');

  const nomes = [];
  for (let i = 0; i < CONTAS.length; i++) {
    const r = await rpc('meu_amigo', tokens[i]);
    assert.equal(r.status, 200);
    assert.ok(r.json, `${CONTAS[i].nome} recebeu um amigo`);
    assert.notEqual(r.json, CONTAS[i].nome, 'ninguém tira a si mesmo');
    nomes.push(r.json);
  }
  assert.equal(new Set(nomes).size, CONTAS.length, 'ninguém é tirado duas vezes');
  assert.equal(nomes[1], 'Teste Beto', 'a regra da Ana foi respeitada');

  assert.equal((await ler('resultados', tAdmin)).json.length, 1, 'admin só vê o próprio resultado');
  assert.equal((await funcao('sortear', tAdmin)).status, 409, 'não sorteia duas vezes');
  assert.equal((await cadastrar({ nome: 'Atrasado', telefone: '5599900000005' })).status, 409, 'cadastro bloqueado após sorteio');

  const travada = await chamar('/rest/v1/permissoes', {
    token: tAdmin,
    corpo: { participante_id: id['Teste Ana'], pode_tirar_id: id['Teste Caio'] },
  });
  assert.notEqual(travada.status, 201, 'permissões travadas após sorteio');

  assert.ok((await rpc('desfazer_sorteio', tAna)).status >= 400, 'só o admin desfaz');
  assert.ok((await rpc('desfazer_sorteio', tAdmin)).status < 300, 'admin desfaz');
  assert.equal((await rpc('meu_amigo', tAna)).json, null, 'resultados apagados');

  assert.equal((await funcao('remover-participante', tAna, { id: id['Teste Caio'] })).status, 403, 'só o admin remove');
  assert.equal((await funcao('remover-participante', tAdmin, { id: id['Teste Admin'] })).status, 400, 'admin não remove a si mesmo');
  assert.equal((await funcao('remover-participante', tAdmin, { id: id['Teste Caio'] })).status, 200, 'admin remove');
  const loginRemovido = await chamar('/auth/v1/token?grant_type=password', {
    corpo: { email: emailDoTelefone(CONTAS[3].telefone), password: SENHA },
  });
  assert.equal(loginRemovido.status, 400, 'conta removida não entra mais');

  console.log('Fase sorteio: OK');
}

const fase = process.argv[2];
if (fase === 'cadastro') await faseCadastro();
else if (fase === 'sorteio') await faseSorteio();
else {
  console.error('Uso: node tests/integracao.mjs cadastro|sorteio');
  process.exit(1);
}
