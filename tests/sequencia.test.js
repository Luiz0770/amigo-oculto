import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarSequencia, ENFEITES } from '../site/sequencia.js';

test('a roleta sempre para no nome final, com um item extra depois', () => {
  for (let i = 0; i < 100; i++) {
    const s = montarSequencia(['Ana', 'Beto', 'Caio'], 'Beto', 20);
    assert.equal(s.length, 22);
    assert.equal(s[20], 'Beto');
  }
});

test('não repete nomes vizinhos quando há nomes suficientes', () => {
  for (let i = 0; i < 100; i++) {
    const s = montarSequencia(['Ana', 'Beto', 'Caio'], 'Beto', 20);
    for (let j = 1; j < s.length; j++) assert.notEqual(s[j], s[j - 1], s.join(','));
  }
});

test('funciona com um nome só e com nenhum nome', () => {
  assert.equal(montarSequencia(['Ana'], 'Ana', 5)[5], 'Ana');
  const s = montarSequencia([], 'Ana', 5);
  assert.equal(s[5], 'Ana');
  for (const item of s.slice(0, 5)) assert.ok(ENFEITES.includes(item));
});
