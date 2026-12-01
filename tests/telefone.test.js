import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  apenasDigitos,
  telefoneValido,
  normalizarTelefone,
  mascararTelefone,
  formatarTelefone,
  emailDoTelefone,
  DOMINIO_EMAIL,
} from '../site/telefone.js';

test('apenasDigitos remove tudo que não é número', () => {
  assert.equal(apenasDigitos('(11) 98765-4321'), '11987654321');
  assert.equal(apenasDigitos(undefined), '');
  assert.equal(apenasDigitos(null), '');
});

test('telefoneValido aceita celular brasileiro com DDD', () => {
  for (const valor of [
    '11987654321',
    '(21) 99876-5432',
    '+55 (11) 98765-4321',
    '5511987654321',
    '55 55 99999-8888',
  ]) {
    assert.equal(telefoneValido(valor), true, valor);
  }
});

test('telefoneValido recusa formatos errados', () => {
  for (const valor of [
    '',
    'abc',
    '1198765432',   // 10 dígitos
    '119876543210', // 12 dígitos
    '01987654321',  // DDD começando com 0
    '10987654321',  // DDD terminando em 0
    '11887654321',  // não começa com 9
  ]) {
    assert.equal(telefoneValido(valor), false, valor);
  }
});

test('normalizarTelefone devolve 55 + 11 dígitos ou null', () => {
  assert.equal(normalizarTelefone('(11) 98765-4321'), '5511987654321');
  assert.equal(normalizarTelefone('+55 11 98765-4321'), '5511987654321');
  assert.equal(normalizarTelefone('123'), null);
});

test('mascararTelefone formata enquanto a pessoa digita', () => {
  assert.equal(mascararTelefone(''), '');
  assert.equal(mascararTelefone('1'), '(1');
  assert.equal(mascararTelefone('11'), '(11');
  assert.equal(mascararTelefone('119'), '(11) 9');
  assert.equal(mascararTelefone('1198765'), '(11) 98765');
  assert.equal(mascararTelefone('11987654'), '(11) 98765-4');
  assert.equal(mascararTelefone('11987654321'), '(11) 98765-4321');
  assert.equal(mascararTelefone('(11) 98765-43219'), '(11) 98765-4321');
});

test('formatarTelefone exibe o telefone normalizado', () => {
  assert.equal(formatarTelefone('5511987654321'), '(11) 98765-4321');
  assert.equal(formatarTelefone('5555999998888'), '(55) 99999-8888');
});

test('emailDoTelefone gera o identificador interno', () => {
  assert.equal(emailDoTelefone('5511987654321'), `5511987654321@${DOMINIO_EMAIL}`);
});

test('cópias iguais: as Edge Functions usam o mesmo telefone.js do site', async () => {
  const { readFile } = await import('node:fs/promises');
  const site = await readFile(new URL('../site/telefone.js', import.meta.url), 'utf8');
  for (const nome of ['cadastrar', 'redefinir-senha']) {
    const funcao = await readFile(new URL(`../supabase/functions/${nome}/telefone.js`, import.meta.url), 'utf8');
    assert.equal(funcao, site, nome);
  }
});
