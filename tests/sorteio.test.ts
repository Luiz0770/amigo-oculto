import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortear, embaralhar, ERRO_POUCAS_PESSOAS, ERRO_IMPOSSIVEL } from '../supabase/functions/sortear/sorteio.ts';
import type { Participante, Permissao, ResultadoSorteio } from '../supabase/functions/sortear/sorteio.ts';

function pessoas(...nomes: string[]): Participante[] {
  return nomes.map((nome) => ({ id: nome.toLowerCase(), nome }));
}

function todosPodem(lista: Participante[]): Permissao[] {
  const regras: Permissao[] = [];
  for (const a of lista) for (const b of lista) if (a.id !== b.id) regras.push({ participante_id: a.id, pode_tirar_id: b.id });
  return regras;
}

function regras(mapa: Record<string, string[]>): Permissao[] {
  return Object.entries(mapa).flatMap(([de, paras]) => paras.map((para) => ({ participante_id: de, pode_tirar_id: para })));
}

function conferir(lista: Participante[], permissoes: Permissao[], resultado: ResultadoSorteio): void {
  assert.equal(resultado.ok, true, resultado.ok ? '' : resultado.erro);
  if (!resultado.ok) return;
  const permitido = new Set(permissoes.map((p) => `${p.participante_id}>${p.pode_tirar_id}`));
  assert.equal(resultado.pares.length, lista.length);
  assert.equal(new Set(resultado.pares.map((p) => p.participante_id)).size, lista.length);
  assert.equal(new Set(resultado.pares.map((p) => p.amigo_id)).size, lista.length);
  for (const par of resultado.pares) {
    assert.notEqual(par.participante_id, par.amigo_id);
    assert.ok(permitido.has(`${par.participante_id}>${par.amigo_id}`), `${par.participante_id}>${par.amigo_id} não permitido`);
  }
}

test('embaralhar mantém os mesmos itens e não altera o original', () => {
  const original = [1, 2, 3, 4, 5];
  const copia = embaralhar(original);
  assert.deepEqual(original, [1, 2, 3, 4, 5]);
  assert.deepEqual([...copia].sort(), [1, 2, 3, 4, 5]);
});

test('sorteio com todos permitidos é sempre válido', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio', 'Duda', 'Edu', 'Fabi', 'Gil', 'Hugo', 'Iris', 'Juca');
  const permissoes = todosPodem(lista);
  for (let i = 0; i < 200; i++) conferir(lista, permissoes, sortear(lista, permissoes));
});

test('respeita a lista de permitidos quando só existe uma solução', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio');
  const permissoes = regras({ ana: ['beto'], beto: ['caio'], caio: ['ana'] });
  const resultado = sortear(lista, permissoes);
  conferir(lista, permissoes, resultado);
  assert.ok(resultado.ok);
  const mapa = Object.fromEntries(resultado.pares.map((p) => [p.participante_id, p.amigo_id]));
  assert.deepEqual(mapa, { ana: 'beto', beto: 'caio', caio: 'ana' });
});

test('recusa menos de 3 pessoas', () => {
  const lista = pessoas('Ana', 'Beto');
  assert.deepEqual(sortear(lista, todosPodem(lista)), { ok: false, erro: ERRO_POUCAS_PESSOAS });
});

test('avisa quem não tem ninguém para tirar', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio');
  const permissoes = regras({ ana: ['beto'], beto: ['caio', 'ana'] });
  assert.deepEqual(sortear(lista, permissoes), { ok: false, erro: 'Caio não tem ninguém marcado para tirar.' });
});

test('avisa quem ninguém pode tirar', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio');
  const permissoes = regras({ ana: ['beto'], beto: ['ana'], caio: ['ana', 'beto'] });
  assert.deepEqual(sortear(lista, permissoes), { ok: false, erro: 'Ninguém pode tirar Caio.' });
});

test('detecta regras impossíveis mesmo com todos tendo opções', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio', 'Duda');
  const permissoes = regras({ ana: ['caio'], beto: ['caio'], caio: ['ana', 'beto', 'duda'], duda: ['ana', 'beto'] });
  assert.deepEqual(sortear(lista, permissoes), { ok: false, erro: ERRO_IMPOSSIVEL });
});

test('ignora permissões para si mesmo ou para ids desconhecidos', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio');
  const permissoes = [
    ...regras({ ana: ['beto'], beto: ['caio'], caio: ['ana'] }),
    { participante_id: 'ana', pode_tirar_id: 'ana' },
    { participante_id: 'ana', pode_tirar_id: 'fantasma' },
    { participante_id: 'fantasma', pode_tirar_id: 'ana' },
  ];
  const resultado = sortear(lista, permissoes);
  assert.ok(resultado.ok);
  assert.equal(resultado.pares.length, 3);
});

test('o resultado varia entre execuções', () => {
  const lista = pessoas('Ana', 'Beto', 'Caio', 'Duda');
  const permissoes = todosPodem(lista);
  const vistos = new Set<string>();
  for (let i = 0; i < 300; i++) {
    const resultado = sortear(lista, permissoes);
    assert.ok(resultado.ok);
    vistos.add(resultado.pares.map((p) => `${p.participante_id}>${p.amigo_id}`).sort().join(','));
  }
  assert.ok(vistos.size >= 3, `só ${vistos.size} resultados distintos`);
});

test('60 pessoas sorteiam em menos de 1 segundo', () => {
  const lista = pessoas(...Array.from({ length: 60 }, (_, i) => `P${i}`));
  const permissoes = todosPodem(lista);
  const inicio = performance.now();
  conferir(lista, permissoes, sortear(lista, permissoes));
  assert.ok(performance.now() - inicio < 1000);
});
