# Sorteador de Amigo Oculto — Plano de Implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas de seleção (`- [ ]`) para acompanhamento.

**Objetivo:** Criar uma página única, acessada por um link, em que a família se cadastra com nome, telefone e senha, o organizador configura num painel quem pode tirar quem, e o sorteio roda no Supabase sem repetições.

**Arquitetura:** O site é estático (HTML, CSS e JavaScript puro) e fala direto com o Supabase. O Supabase cuida de Auth, Postgres com RLS, Realtime e Edge Functions. O cadastro, o sorteio e a remoção de participantes rodam em Edge Functions com a chave `service_role`. O algoritmo do sorteio é um módulo TypeScript puro, testado localmente com Node.

**Tecnologias:** Supabase (Postgres 17, Auth, Realtime, Edge Functions em Deno), `@supabase/supabase-js@2.50.0` (via CDN no site e `npm:` nas funções), Node 24 (`node --test` com remoção nativa de tipos TS), Netlify Drop para hospedagem.

**Especificação:** `docs/superpowers/specs/2026-11-29-amigo-oculto-design.md`

**Sem Git:** a pasta do projeto não é um repositório, então este plano não tem passos de commit. Se o usuário pedir versionamento, rodar `git init` antes da Tarefa 1 e fazer um commit ao final de cada tarefa.

**Ferramentas MCP do Supabase:** os nomes começam com `mcp__61a44d7a-22db-428f-b78d-872f5dd55677__`. Neste plano, aparecem só pelo sufixo: `create_project`, `apply_migration`, `execute_sql`, `deploy_edge_function`, `get_advisors`, `get_project_url`, `get_publishable_keys`, `confirm_cost`, `get_project`. Antes de usar cada uma, carregue o esquema com `ToolSearch` (`select:<nome completo>`).

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `package.json` | Marca o projeto como ESM e define o script `npm test` |
| `tools/servidor.mjs` | Servidor estático local para testar `site/` no navegador |
| `.claude/launch.json` | Configuração do preview (`preview_start` com o nome `site`) |
| `site/telefone.js` | Funções puras de telefone: dígitos, validação, máscara, normalização e e-mail sintético |
| `site/config.js` | URL do projeto Supabase e chave publicável |
| `site/cliente.js` | Cliente Supabase, chamada às Edge Functions e tradução de erros |
| `site/ui.js` | Helpers de DOM (`el`, `render`, `cabecalho`, `carregando`) |
| `site/app.js` | Roteamento por estado, telas de entrada e de participante |
| `site/admin.js` | Painel do organizador |
| `site/index.html`, `site/style.css` | Estrutura e estilo da página |
| `supabase/migrations/001_esquema.sql` | Tabelas, RLS, gatilho, RPCs e Realtime |
| `supabase/functions/sortear/sorteio.ts` | Algoritmo puro do sorteio |
| `supabase/functions/sortear/index.ts` | Edge Function `sortear` |
| `supabase/functions/cadastrar/index.ts` | Edge Function `cadastrar` |
| `supabase/functions/remover-participante/index.ts` | Edge Function `remover-participante` |
| `tests/telefone.test.js`, `tests/sorteio.test.ts` | Testes unitários |
| `tests/integracao.mjs` | Teste de integração contra o Supabase real, em fases |

---

### Tarefa 1: Estrutura do projeto

**Arquivos:**
- Criar: `package.json`, `tools/servidor.mjs`, `.claude/launch.json`

- [ ] **Passo 1: Criar `package.json`**

```json
{
  "name": "amigo-oculto",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test tests/telefone.test.js tests/sorteio.test.ts",
    "servidor": "node tools/servidor.mjs"
  }
}
```

- [ ] **Passo 2: Criar `tools/servidor.mjs`**

```js
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const raiz = join(import.meta.dirname, '..', 'site');
const porta = Number(process.env.PORT ?? 5500);
const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

createServer(async (req, res) => {
  const caminho = new URL(req.url, 'http://localhost').pathname;
  const relativo = normalize(caminho === '/' ? '/index.html' : caminho).replace(/^[/\\]+/, '');
  if (relativo.startsWith('..')) {
    res.writeHead(403).end();
    return;
  }
  try {
    const corpo = await readFile(join(raiz, relativo));
    res.writeHead(200, { 'Content-Type': tipos[extname(relativo)] ?? 'application/octet-stream' });
    res.end(corpo);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado');
  }
}).listen(porta, () => console.log(`Servindo site/ em http://localhost:${porta}`));
```

- [ ] **Passo 3: Criar `.claude/launch.json`**

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "site",
      "runtimeExecutable": "node",
      "runtimeArgs": ["tools/servidor.mjs"],
      "port": 5500
    }
  ]
}
```

- [ ] **Passo 4: Verificar se o Node roda TypeScript nativamente**

Rodar: `node --version`
Esperado: `v24.x` (a remoção de tipos vem ativada por padrão a partir do 23.6).

---

### Tarefa 2: Módulo de telefone (TDD)

**Arquivos:**
- Criar: `tests/telefone.test.js`
- Criar: `site/telefone.js`

- [ ] **Passo 1: Escrever o teste que deve falhar**

`tests/telefone.test.js`:

```js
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
```

- [ ] **Passo 2: Rodar o teste e confirmar a falha**

Rodar: `node --test tests/telefone.test.js`
Esperado: FALHA com `Cannot find module` apontando para `site/telefone.js`.

- [ ] **Passo 3: Implementar `site/telefone.js`**

```js
// Funções puras de telefone. Usadas pelo site e pela Edge Function `cadastrar`.
export const DOMINIO_EMAIL = 'amigo-oculto.local';

export function apenasDigitos(valor) {
  return String(valor ?? '').replace(/\D/g, '');
}

// Retira o código do país (55) quando a pessoa cola o número completo.
function digitosNacionais(valor) {
  const digitos = apenasDigitos(valor);
  return digitos.length === 13 && digitos.startsWith('55') ? digitos.slice(2) : digitos;
}

export function telefoneValido(valor) {
  return /^[1-9]{2}9\d{8}$/.test(digitosNacionais(valor));
}

export function normalizarTelefone(valor) {
  return telefoneValido(valor) ? `55${digitosNacionais(valor)}` : null;
}

export function mascararTelefone(valor) {
  const d = digitosNacionais(valor).slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function formatarTelefone(normalizado) {
  return mascararTelefone(normalizado);
}

export function emailDoTelefone(normalizado) {
  return `${normalizado}@${DOMINIO_EMAIL}`;
}
```

- [ ] **Passo 4: Rodar o teste e confirmar que passa**

Rodar: `node --test tests/telefone.test.js`
Esperado: `# pass 7` e `# fail 0`.

---

### Tarefa 3: Algoritmo do sorteio (TDD)

O algoritmo usa **caminhos aumentantes** (algoritmo de Kuhn para emparelhamento bipartido) sobre listas de opções embaralhadas. Ele sempre encontra um sorteio válido quando existe e detecta com certeza quando é impossível, em tempo polinomial (sem risco de travar como o retrocesso puro). O embaralhamento com `crypto.getRandomValues` torna o resultado aleatório.

**Arquivos:**
- Criar: `tests/sorteio.test.ts`
- Criar: `supabase/functions/sortear/sorteio.ts`

- [ ] **Passo 1: Escrever o teste que deve falhar**

`tests/sorteio.test.ts`:

```ts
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
```

- [ ] **Passo 2: Rodar o teste e confirmar a falha**

Rodar: `node --test tests/sorteio.test.ts`
Esperado: FALHA com `Cannot find module` apontando para `sorteio.ts`.

- [ ] **Passo 3: Implementar `supabase/functions/sortear/sorteio.ts`**

```ts
// Algoritmo puro do sorteio. Sem dependências: roda no Deno (Edge Function) e no Node (testes).
export interface Participante {
  id: string;
  nome: string;
}

export interface Permissao {
  participante_id: string;
  pode_tirar_id: string;
}

export interface Par {
  participante_id: string;
  amigo_id: string;
}

export type ResultadoSorteio = { ok: true; pares: Par[] } | { ok: false; erro: string };

export const ERRO_POUCAS_PESSOAS = 'São necessárias pelo menos 3 pessoas.';
export const ERRO_IMPOSSIVEL = 'Com essas regras não existe sorteio possível. Libere mais opções para alguém.';

export function aleatorioSeguro(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] / 4294967296;
}

export function embaralhar<T>(itens: readonly T[], aleatorio: () => number = aleatorioSeguro): T[] {
  const copia = [...itens];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

export function sortear(
  participantes: readonly Participante[],
  permissoes: readonly Permissao[],
  aleatorio: () => number = aleatorioSeguro,
): ResultadoSorteio {
  if (participantes.length < 3) return { ok: false, erro: ERRO_POUCAS_PESSOAS };

  const opcoes = new Map<string, string[]>();
  for (const p of participantes) opcoes.set(p.id, []);
  const podeSerTirado = new Set<string>();
  for (const { participante_id: de, pode_tirar_id: para } of permissoes) {
    const lista = opcoes.get(de);
    if (!lista || !opcoes.has(para) || de === para || lista.includes(para)) continue;
    lista.push(para);
    podeSerTirado.add(para);
  }

  for (const p of participantes) {
    if (opcoes.get(p.id)!.length === 0) return { ok: false, erro: `${p.nome} não tem ninguém marcado para tirar.` };
  }
  for (const p of participantes) {
    if (!podeSerTirado.has(p.id)) return { ok: false, erro: `Ninguém pode tirar ${p.nome}.` };
  }

  for (const [id, lista] of opcoes) opcoes.set(id, embaralhar(lista, aleatorio));

  // quemTirou: amigo -> participante que o tirou
  const quemTirou = new Map<string, string>();
  const tentar = (de: string, visitados: Set<string>): boolean => {
    for (const para of opcoes.get(de)!) {
      if (visitados.has(para)) continue;
      visitados.add(para);
      const atual = quemTirou.get(para);
      if (atual === undefined || tentar(atual, visitados)) {
        quemTirou.set(para, de);
        return true;
      }
    }
    return false;
  };

  for (const p of embaralhar(participantes, aleatorio)) {
    if (!tentar(p.id, new Set())) return { ok: false, erro: ERRO_IMPOSSIVEL };
  }

  const pares: Par[] = [...quemTirou].map(([amigo_id, participante_id]) => ({ participante_id, amigo_id }));
  return { ok: true, pares };
}
```

- [ ] **Passo 4: Rodar todos os testes unitários**

Rodar: `npm test`
Esperado: `# pass 17` e `# fail 0` (7 de telefone e 10 de sorteio). Um `ExperimentalWarning` sobre a remoção de tipos é aceitável.

---

### Tarefa 4: Criar o projeto Supabase e o `config.js`

O usuário aprovou um projeto gratuito (US$ 0/mês) na organização `uhcoknogseevrjibqvyl` ("Luiz's Org").

**Arquivos:**
- Criar: `site/config.js`

- [ ] **Passo 1: Confirmar o custo**

Chamar `get_cost` com `{ "type": "project", "organization_id": "uhcoknogseevrjibqvyl" }`. Esperado: `amount: 0`, `recurrence: monthly`.
Em seguida, chamar `confirm_cost` com `{ "type": "project", "recurrence": "monthly", "amount": 0 }` e guardar o ID devolvido.

- [ ] **Passo 2: Criar o projeto**

Chamar `create_project` com `{ "name": "amigo-oculto", "region": "sa-east-1", "organization_id": "uhcoknogseevrjibqvyl", "confirm_cost_id": "<id do passo 1>" }`. Guardar o `id` (ref) do projeto.

- [ ] **Passo 3: Esperar o projeto ficar ativo**

Chamar `get_project` com o `id` até o `status` ser `ACTIVE_HEALTHY`. Use o Monitor ou chamadas espaçadas, sem `sleep` em primeiro plano.

- [ ] **Passo 4: Obter a URL e a chave**

Chamar `get_project_url` e `get_publishable_keys`. Usar a chave publicável (`sb_publishable_...`) se existir e estiver ativa. Se não existir, usar a chave `anon` legada.

- [ ] **Passo 5: Criar `site/config.js`** com os valores reais do passo 4

```js
// Valores públicos: podem ficar no navegador. A chave service_role NUNCA entra aqui.
export const SUPABASE_URL = 'https://<ref-do-projeto>.supabase.co';
export const SUPABASE_CHAVE = '<chave publicável do passo 4>';
```

- [ ] **Passo 6: Conferir se a versão do supabase-js existe no CDN**

Rodar: `curl -sI https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.js | head -1`
Esperado: `HTTP/2 200`. Se não for 200, escolher a versão 2.x estável mais próxima e com pelo menos duas semanas de publicação, e trocar `2.50.0` em todos os arquivos deste plano.

---

### Tarefa 5: Esquema do banco (migração)

**Arquivos:**
- Criar: `supabase/migrations/001_esquema.sql`

- [ ] **Passo 1: Escrever `supabase/migrations/001_esquema.sql`**

```sql
-- ============ Tabelas ============
create table public.participantes (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null check (char_length(trim(nome)) between 1 and 40),
  telefone   text not null unique check (telefone ~ '^55[1-9]{2}9[0-9]{8}$'),
  is_admin   boolean not null default false,
  criado_em  timestamptz not null default now()
);

create table public.permissoes (
  participante_id uuid not null references public.participantes(id) on delete cascade,
  pode_tirar_id   uuid not null references public.participantes(id) on delete cascade,
  primary key (participante_id, pode_tirar_id),
  check (participante_id <> pode_tirar_id)
);
create index permissoes_pode_tirar_idx on public.permissoes (pode_tirar_id);

create table public.sorteio (
  id           int primary key default 1 check (id = 1),
  status       text not null default 'aberto' check (status in ('aberto', 'realizado')),
  realizado_em timestamptz
);
insert into public.sorteio (id) values (1);

create table public.resultados (
  participante_id uuid primary key references public.participantes(id) on delete cascade,
  amigo_id        uuid not null unique references public.participantes(id) on delete cascade,
  check (participante_id <> amigo_id)
);

alter table public.participantes enable row level security;
alter table public.permissoes    enable row level security;
alter table public.sorteio       enable row level security;
alter table public.resultados    enable row level security;

-- ============ Funções auxiliares ============
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.participantes p where p.id = auth.uid()), false);
$$;

create or replace function public.sorteio_aberto() returns boolean
language sql stable security definer set search_path = '' as $$
  select s.status = 'aberto' from public.sorteio s where s.id = 1;
$$;

-- ============ Políticas RLS ============
create policy participantes_select on public.participantes
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy permissoes_select on public.permissoes
  for select to authenticated
  using ((select public.is_admin()));

create policy permissoes_insert on public.permissoes
  for insert to authenticated
  with check ((select public.is_admin()) and (select public.sorteio_aberto()));

create policy permissoes_delete on public.permissoes
  for delete to authenticated
  using ((select public.is_admin()) and (select public.sorteio_aberto()));

create policy sorteio_select on public.sorteio
  for select to authenticated
  using (true);

create policy resultados_select on public.resultados
  for select to authenticated
  using (participante_id = (select auth.uid()));

-- ============ Permissões padrão: todos podem tirar todos ============
create or replace function public.criar_permissoes_padrao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.permissoes (participante_id, pode_tirar_id)
    select new.id, p.id from public.participantes p where p.id <> new.id
    union all
    select p.id, new.id from public.participantes p where p.id <> new.id
  on conflict do nothing;
  return new;
end;
$$;

create trigger participantes_permissoes_padrao
  after insert on public.participantes
  for each row execute function public.criar_permissoes_padrao();

-- ============ RPCs ============
create or replace function public.meu_amigo() returns text
language sql stable security definer set search_path = '' as $$
  select p.nome
  from public.resultados r
  join public.participantes p on p.id = r.amigo_id
  where r.participante_id = auth.uid();
$$;

create or replace function public.painel_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas o organizador pode acessar o painel.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'telefone', p.telefone,
        'is_admin', p.is_admin, 'criado_em', p.criado_em) order by p.criado_em)
      from public.participantes p), '[]'::jsonb),
    'permissoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participante_id', x.participante_id, 'pode_tirar_id', x.pode_tirar_id))
      from public.permissoes x), '[]'::jsonb),
    'sorteio', (
      select jsonb_build_object('status', s.status, 'realizado_em', s.realizado_em)
      from public.sorteio s where s.id = 1)
  );
end;
$$;

create or replace function public.desfazer_sorteio() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas o organizador pode desfazer o sorteio.' using errcode = '42501';
  end if;
  delete from public.resultados where true;
  update public.sorteio set status = 'aberto', realizado_em = null where id = 1;
end;
$$;

create or replace function public.gravar_sorteio(pares jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.sorteio where id = 1 and status = 'aberto' for update;
  if not found then
    raise exception 'O sorteio já foi realizado.';
  end if;
  insert into public.resultados (participante_id, amigo_id)
    select (x->>'participante_id')::uuid, (x->>'amigo_id')::uuid
    from jsonb_array_elements(pares) x;
  if (select count(*) from public.resultados) <> (select count(*) from public.participantes) then
    raise exception 'O sorteio não cobre todos os participantes.';
  end if;
  update public.sorteio set status = 'realizado', realizado_em = now() where id = 1;
end;
$$;

-- ============ Quem pode executar o quê ============
revoke execute on function public.is_admin()                from public, anon;
revoke execute on function public.sorteio_aberto()          from public, anon;
revoke execute on function public.meu_amigo()               from public, anon;
revoke execute on function public.painel_admin()            from public, anon;
revoke execute on function public.desfazer_sorteio()        from public, anon;
revoke execute on function public.gravar_sorteio(jsonb)     from public, anon, authenticated;
revoke execute on function public.criar_permissoes_padrao() from public, anon, authenticated;
grant execute on function public.is_admin(), public.sorteio_aberto(), public.meu_amigo(),
  public.painel_admin(), public.desfazer_sorteio() to authenticated;
grant execute on function public.gravar_sorteio(jsonb) to service_role;

-- ============ Realtime para o painel ============
alter publication supabase_realtime add table public.participantes;
```

- [ ] **Passo 2: Aplicar a migração**

Chamar `apply_migration` com `{ "project_id": "<ref>", "name": "001_esquema", "query": <conteúdo do arquivo> }`.
Esperado: sucesso, sem erros.

- [ ] **Passo 3: Conferir as tabelas**

Chamar `execute_sql` com a consulta abaixo.

```sql
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename;
```

Esperado: 4 linhas (`participantes`, `permissoes`, `resultados`, `sorteio`), todas com `rowsecurity = true`.

- [ ] **Passo 4: Conferir os avisos de segurança**

Chamar `get_advisors` com `{ "project_id": "<ref>", "type": "security" }`.
Esperado: nenhum aviso de nível `ERROR`. O aviso sobre "leaked password protection" pode ser ignorado, porque é um recurso pago. Corrigir qualquer outro aviso que cite as tabelas ou funções acima.

---

### Tarefa 6: Edge Function `cadastrar`

**Arquivos:**
- Criar: `supabase/functions/cadastrar/index.ts`
- Usa: `site/telefone.js`, enviado junto como `telefone.js`

- [ ] **Passo 1: Escrever `supabase/functions/cadastrar/index.ts`**

```ts
import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
// No deploy, o conteúdo de site/telefone.js é enviado junto com o nome telefone.js.
import { normalizarTelefone, emailDoTelefone } from './telefone.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resposta(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

const JA_CADASTRADO = 'Este telefone já tem cadastro. Use Entrar.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido.' });

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return resposta(400, { erro: 'Dados inválidos.' });
  }

  const nome = String(corpo?.nome ?? '').trim();
  const telefone = normalizarTelefone(corpo?.telefone);
  const senha = String(corpo?.senha ?? '');
  if (nome.length < 1 || nome.length > 40) return resposta(400, { erro: 'Informe seu nome (até 40 letras).' });
  if (!telefone) return resposta(400, { erro: 'Telefone inválido. Use DDD + número com 9 dígitos.' });
  if (senha.length < 6) return resposta(400, { erro: 'A senha precisa ter pelo menos 6 caracteres.' });

  const servico = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: sorteio, error: erroSorteio } = await servico.from('sorteio').select('status').eq('id', 1).single();
  if (erroSorteio) return resposta(500, { erro: 'Erro ao verificar o sorteio.' });
  if (sorteio.status !== 'aberto') return resposta(409, { erro: 'O sorteio já foi realizado. Fale com o organizador.' });

  const { data: existente } = await servico.from('participantes').select('id').eq('telefone', telefone).maybeSingle();
  if (existente) return resposta(409, { erro: JA_CADASTRADO });

  const { data: criado, error: erroCriar } = await servico.auth.admin.createUser({
    email: emailDoTelefone(telefone),
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  });
  if (erroCriar || !criado?.user) {
    if (/already|registered|exists/i.test(erroCriar?.message ?? '')) return resposta(409, { erro: JA_CADASTRADO });
    return resposta(500, { erro: 'Não foi possível criar a conta.', detalhe: erroCriar?.message });
  }

  const { error: erroInserir } = await servico.from('participantes').insert({ id: criado.user.id, nome, telefone });
  if (erroInserir) {
    await servico.auth.admin.deleteUser(criado.user.id);
    if (erroInserir.code === '23505') return resposta(409, { erro: JA_CADASTRADO });
    return resposta(500, { erro: 'Não foi possível criar a conta.', detalhe: erroInserir.message });
  }

  return resposta(201, { ok: true });
});
```

- [ ] **Passo 2: Publicar a função**

Chamar `deploy_edge_function` com `name: "cadastrar"`, `entrypoint_path: "index.ts"` e `verify_jwt: false` (o cadastro acontece antes do login). Em `files`, enviar:
- `{ "name": "index.ts", "content": <conteúdo de supabase/functions/cadastrar/index.ts> }`
- `{ "name": "telefone.js", "content": <conteúdo de site/telefone.js> }`

Esperado: status `ACTIVE`.

- [ ] **Passo 3: Teste rápido de validação, sem criar conta**

Rodar, trocando `<URL>` e `<CHAVE>` pelos valores de `site/config.js`:

```bash
curl -s -X POST "<URL>/functions/v1/cadastrar" -H "apikey: <CHAVE>" -H "Content-Type: application/json" -d '{"nome":"X","telefone":"123","senha":"123456"}'
```

Esperado: `{"erro":"Telefone inválido. Use DDD + número com 9 dígitos."}`

---

### Tarefa 7: Edge Function `sortear`

**Arquivos:**
- Criar: `supabase/functions/sortear/index.ts`
- Usa: `supabase/functions/sortear/sorteio.ts` (Tarefa 3)

- [ ] **Passo 1: Escrever `supabase/functions/sortear/index.ts`**

```ts
import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
import { sortear } from './sorteio.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resposta(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido.' });

  const autorizacao = req.headers.get('Authorization') ?? '';
  if (!autorizacao.startsWith('Bearer ')) return resposta(401, { erro: 'Faça login novamente.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const chavePublica = Deno.env.get('SUPABASE_ANON_KEY') ?? req.headers.get('apikey') ?? '';
  const doUsuario = createClient(url, chavePublica, {
    global: { headers: { Authorization: autorizacao } },
    auth: { persistSession: false },
  });

  // painel_admin() só responde para administradores: serve como verificação de permissão.
  const { data: painel, error: erroPainel } = await doUsuario.rpc('painel_admin');
  if (erroPainel) {
    const status = erroPainel.code === '42501' ? 403 : 401;
    return resposta(status, { erro: 'Apenas o organizador pode realizar o sorteio.' });
  }
  if (painel.sorteio.status !== 'aberto') return resposta(409, { erro: 'O sorteio já foi realizado.' });

  const resultado = sortear(painel.participantes, painel.permissoes);
  if (!resultado.ok) return resposta(422, { erro: resultado.erro });

  const servico = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error: erroGravar } = await servico.rpc('gravar_sorteio', { pares: resultado.pares });
  if (erroGravar) {
    const status = erroGravar.message.includes('já foi realizado') ? 409 : 500;
    return resposta(status, { erro: erroGravar.message });
  }

  // Nunca devolver os pares: ninguém, nem o organizador, deve ver quem tirou quem.
  return resposta(200, { ok: true, total: resultado.pares.length });
});
```

- [ ] **Passo 2: Publicar a função**

Chamar `deploy_edge_function` com `name: "sortear"`, `entrypoint_path: "index.ts"` e `verify_jwt: false` (a permissão é verificada no código, via `painel_admin`). Em `files`, enviar:
- `{ "name": "index.ts", "content": <conteúdo de supabase/functions/sortear/index.ts> }`
- `{ "name": "sorteio.ts", "content": <conteúdo de supabase/functions/sortear/sorteio.ts> }`

Esperado: status `ACTIVE`.

- [ ] **Passo 3: Teste rápido sem login**

```bash
curl -s -X POST "<URL>/functions/v1/sortear" -H "apikey: <CHAVE>" -H "Content-Type: application/json" -d '{}'
```

Esperado: `{"erro":"Faça login novamente."}`

---

### Tarefa 8: Edge Function `remover-participante`

**Arquivos:**
- Criar: `supabase/functions/remover-participante/index.ts`

- [ ] **Passo 1: Escrever `supabase/functions/remover-participante/index.ts`**

```ts
import { createClient } from 'npm:@supabase/supabase-js@2.50.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resposta(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido.' });

  const autorizacao = req.headers.get('Authorization') ?? '';
  if (!autorizacao.startsWith('Bearer ')) return resposta(401, { erro: 'Faça login novamente.' });

  let id = '';
  try {
    id = String((await req.json())?.id ?? '');
  } catch {
    return resposta(400, { erro: 'Dados inválidos.' });
  }

  const url = Deno.env.get('SUPABASE_URL')!;
  const chavePublica = Deno.env.get('SUPABASE_ANON_KEY') ?? req.headers.get('apikey') ?? '';
  const doUsuario = createClient(url, chavePublica, {
    global: { headers: { Authorization: autorizacao } },
    auth: { persistSession: false },
  });

  const { data: painel, error: erroPainel } = await doUsuario.rpc('painel_admin');
  if (erroPainel) {
    const status = erroPainel.code === '42501' ? 403 : 401;
    return resposta(status, { erro: 'Apenas o organizador pode remover participantes.' });
  }
  if (painel.sorteio.status !== 'aberto') return resposta(409, { erro: 'Desfaça o sorteio antes de remover alguém.' });
  if (!painel.participantes.some((p: { id: string }) => p.id === id)) {
    return resposta(404, { erro: 'Participante não encontrado.' });
  }

  const { data: quem } = await doUsuario.auth.getUser(autorizacao.slice('Bearer '.length));
  if (quem?.user?.id === id) return resposta(400, { erro: 'Você não pode remover a si mesmo.' });

  const servico = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error } = await servico.auth.admin.deleteUser(id); // apaga participantes, permissões e resultados em cascata
  if (error) return resposta(500, { erro: 'Não foi possível remover.', detalhe: error.message });

  return resposta(200, { ok: true });
});
```

- [ ] **Passo 2: Publicar a função**

Chamar `deploy_edge_function` com `name: "remover-participante"`, `entrypoint_path: "index.ts"`, `verify_jwt: false` e `files: [{ "name": "index.ts", "content": <conteúdo do arquivo> }]`.
Esperado: status `ACTIVE`.

---

### Tarefa 9: Teste de integração contra o Supabase

Ele usa 4 contas de teste com telefones `55999000000X`. A fase 1 cadastra as contas, um passo SQL promove a primeira a admin, e a fase 2 sorteia e verifica a segurança. No fim, a limpeza apaga tudo.

**Arquivos:**
- Criar: `tests/integracao.mjs`

- [ ] **Passo 1: Escrever `tests/integracao.mjs`**

```js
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
```

- [ ] **Passo 2: Rodar a fase 1**

Rodar: `node tests/integracao.mjs cadastro`
Esperado: `Fase cadastro: OK`

**Se o cadastro falhar com `detalhe` falando de e-mail inválido** (o Supabase recusou o domínio `.local`):
1. Em `site/telefone.js`, trocar `DOMINIO_EMAIL` para `'amigo-oculto.example.com'` (domínio reservado, sem caixa de e-mail).
2. Rodar `npm test` (deve continuar passando).
3. Publicar `cadastrar` de novo (Tarefa 6, Passo 2).
4. Rodar a limpeza (Passo 5) e repetir este passo.
5. Atualizar a seção 4 da especificação com o domínio novo.

- [ ] **Passo 3: Promover o admin de teste**

Chamar `execute_sql` com a consulta abaixo.

```sql
update public.participantes set is_admin = true where telefone = '5599900000001';
```

- [ ] **Passo 4: Rodar a fase 2**

Rodar: `node tests/integracao.mjs sorteio`
Esperado: `Fase sorteio: OK`

- [ ] **Passo 5: Limpar os dados de teste**

Chamar `execute_sql` com a consulta abaixo.

```sql
delete from auth.users where email like '55999000000%@%';
delete from public.resultados where true;
update public.sorteio set status = 'aberto', realizado_em = null where id = 1;
select (select count(*) from public.participantes) as participantes,
       (select status from public.sorteio) as status;
```

Esperado: `participantes = 0` e `status = aberto`.

---

### Tarefa 10: Base do site (HTML, CSS, cliente e helpers)

**Arquivos:**
- Criar: `site/index.html`, `site/style.css`, `site/ui.js`, `site/cliente.js`

- [ ] **Passo 1: Criar `site/index.html`**

```html
<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Amigo Oculto da Família</title>
  <link rel="stylesheet" href="style.css">
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.js"></script>
  <script type="module" src="app.js"></script>
</head>
<body>
  <main id="app" aria-live="polite">
    <p class="carregando">Carregando…</p>
  </main>
</body>
</html>
```

- [ ] **Passo 2: Criar `site/style.css`**

```css
:root {
  --fundo: #f6f3ee;
  --cartao: #ffffff;
  --texto: #1f2328;
  --suave: #5f6670;
  --borda: #e3ddd3;
  --primaria: #b3261e;
  --primaria-texto: #ffffff;
  --erro: #b3261e;
  color-scheme: light dark;
}
@media (prefers-color-scheme: dark) {
  :root {
    --fundo: #16181c;
    --cartao: #21242a;
    --texto: #eceef1;
    --suave: #a3a9b2;
    --borda: #343842;
    --primaria: #e2574c;
    --erro: #ff8a80;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-size: 17px;
  line-height: 1.45;
  background: var(--fundo);
  color: var(--texto);
}
main { max-width: 560px; margin: 0 auto; padding: 16px; }
.topo { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 8px 0 16px; }
.topo h1 { font-size: 1.35rem; margin: 0; }
.acoes { display: flex; gap: 8px; }
.card { background: var(--cartao); border: 1px solid var(--borda); border-radius: 14px; padding: 18px; margin-bottom: 16px; }
.centro { text-align: center; }
h2 { font-size: 1.15rem; margin: 0 0 10px; }
.campo { display: block; margin-bottom: 14px; }
.campo > span { display: block; font-weight: 600; margin-bottom: 6px; }
.campo input {
  width: 100%;
  font: inherit;
  font-size: 1.05rem;
  padding: 12px;
  border: 1px solid var(--borda);
  border-radius: 10px;
  background: var(--fundo);
  color: var(--texto);
}
button {
  font: inherit;
  font-weight: 600;
  border: 0;
  border-radius: 10px;
  padding: 12px 16px;
  min-height: 44px;
  background: var(--primaria);
  color: var(--primaria-texto);
  cursor: pointer;
}
.card > button { width: 100%; }
button:disabled { opacity: .5; cursor: not-allowed; }
button.secundario { background: transparent; color: var(--texto); border: 1px solid var(--borda); width: auto; }
button.perigo { color: var(--erro); }
.abas { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; }
.abas button { background: transparent; color: var(--texto); border: 1px solid var(--borda); }
.abas button.ativa { background: var(--primaria); color: var(--primaria-texto); border-color: var(--primaria); }
.erro { color: var(--erro); min-height: 1.2em; margin: 8px 0; }
.dica { color: var(--suave); font-size: .9rem; }
.campo small { display: block; margin-top: 4px; color: var(--erro); font-size: .9rem; }
.carregando { text-align: center; color: var(--suave); margin-top: 40px; }
.emoji { font-size: 3rem; margin: 0; }
.nome-amigo { font-size: 2rem; font-weight: 800; color: var(--primaria); margin: 4px 0 12px; overflow-wrap: anywhere; }
.lista { list-style: none; padding: 0; margin: 0 0 12px; }
.lista li { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--borda); }
.lista li:first-child { border-top: 0; }
.lista small { display: block; color: var(--suave); }
details { border-top: 1px solid var(--borda); padding: 10px 0; }
summary { cursor: pointer; font-weight: 600; }
.contador { float: right; font-weight: 500; color: var(--suave); }
.contador.zero { color: var(--erro); font-weight: 700; }
.opcao { display: flex; align-items: center; gap: 10px; padding: 8px 4px; }
.opcao input { width: 22px; height: 22px; }
```

- [ ] **Passo 3: Criar `site/ui.js`**

```js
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

export function render(...nos) {
  document.getElementById('app').replaceChildren(...nos);
}

export function carregando(texto = 'Carregando…') {
  render(el('p', { class: 'carregando' }, texto));
}

export function cabecalho(titulo, ...botoes) {
  return el('header', { class: 'topo' }, el('h1', {}, titulo), el('div', { class: 'acoes' }, botoes));
}
```

- [ ] **Passo 4: Criar `site/cliente.js`**

```js
import { SUPABASE_URL, SUPABASE_CHAVE } from './config.js';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_CHAVE, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export const MSG_CONEXAO = 'Não foi possível conectar. Tente de novo.';

export function mensagemErro(erro) {
  const texto = String(erro?.message ?? erro ?? '');
  if (!texto || /failed to fetch|networkerror|load failed|fetch failed/i.test(texto)) return MSG_CONEXAO;
  return texto;
}

export function erroDeLogin(erro) {
  if (erro?.code === 'invalid_credentials' || /invalid login credentials/i.test(erro?.message ?? '')) {
    return 'Telefone ou senha incorretos.';
  }
  return mensagemErro(erro);
}

// Chama uma Edge Function e devolve o JSON, ou lança Error com a mensagem `erro` vinda do servidor.
export async function chamarFuncao(nome, corpo = {}) {
  const { data, error } = await sb.functions.invoke(nome, { body: corpo });
  if (error) {
    let mensagem = MSG_CONEXAO;
    try {
      const json = await error.context.json();
      if (json?.erro) mensagem = json.erro;
    } catch {
      // erro de rede: mantém MSG_CONEXAO
    }
    throw new Error(mensagem);
  }
  return data;
}
```

---

### Tarefa 11: Telas de entrada e de participante (`app.js`)

**Arquivos:**
- Criar: `site/app.js`

- [ ] **Passo 1: Criar `site/app.js`**

```js
import { sb, chamarFuncao, mensagemErro, erroDeLogin } from './cliente.js';
import { el, render, carregando, cabecalho } from './ui.js';
import { mascararTelefone, normalizarTelefone, telefoneValido, emailDoTelefone } from './telefone.js';
import { telaAdmin } from './admin.js';

async function iniciar(aviso = '') {
  carregando();
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return telaEntrada(aviso);
    const { data: eu, error } = await sb
      .from('participantes')
      .select('id, nome, is_admin')
      .eq('id', session.user.id)
      .maybeSingle();
    if (error) throw error;
    if (!eu) {
      await sb.auth.signOut();
      return telaEntrada('Sua conta foi removida pelo organizador.');
    }
    if (eu.is_admin) return telaAdmin(eu, { sair, abrirMinhaTela: () => telaParticipante(eu, true) });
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
      botao));
  (criando ? nome : telefone).focus();
}

async function telaParticipante(eu, ehAdmin = false) {
  carregando();
  try {
    const { data: sorteio, error } = await sb.from('sorteio').select('status').eq('id', 1).single();
    if (error) throw error;

    const botoes = [
      ehAdmin ? el('button', { class: 'secundario', onclick: () => iniciar() }, 'Painel') : null,
      el('button', { class: 'secundario', onclick: sair }, 'Sair'),
    ];
    const topo = cabecalho(`Olá, ${eu.nome}!`, botoes);

    if (sorteio.status !== 'realizado') {
      render(topo, el('section', { class: 'card centro' },
        el('p', { class: 'emoji', 'aria-hidden': 'true' }, '🎁'),
        el('h2', {}, 'Aguardando o sorteio'),
        el('p', {}, 'O sorteio ainda não foi feito. Volte aqui quando o organizador avisar.'),
        el('button', { class: 'secundario', onclick: () => telaParticipante(eu, ehAdmin) }, 'Atualizar')));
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
```

---

### Tarefa 12: Painel do organizador (`admin.js`)

**Arquivos:**
- Criar: `site/admin.js`

- [ ] **Passo 1: Criar `site/admin.js`**

```js
import { sb, chamarFuncao, mensagemErro } from './cliente.js';
import { el, render, carregando, cabecalho } from './ui.js';
import { formatarTelefone } from './telefone.js';

const formatoData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const chave = (de, para) => `${de}>${para}`;

export async function telaAdmin(eu, { sair, abrirMinhaTela }) {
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
      el('button', { class: 'secundario', onclick: () => { encerrar(); abrirMinhaTela(); } }, 'Minha tela'),
      el('button', { class: 'secundario', onclick: () => { encerrar(); sair(); } }, 'Sair'));

    const cadastrados = el('section', { class: 'card' },
      el('h2', {}, `Cadastrados (${participantes.length})`),
      participantes.length === 0 ? el('p', { class: 'dica' }, 'Ninguém se cadastrou ainda.') : null,
      el('ul', { class: 'lista' }, participantes.map((p) => el('li', {},
        el('div', {},
          el('strong', {}, p.nome, p.is_admin ? ' (organizador)' : ''),
          el('small', {}, `${formatarTelefone(p.telefone)} · ${formatoData.format(new Date(p.criado_em))}`)),
        aberto && p.id !== eu.id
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
      el('button', { onclick: () => telaAdmin(eu, { sair, abrirMinhaTela }) }, 'Tentar de novo')));
    return;
  }

  // Novos cadastros (ou remoções) aparecem sozinhos no painel.
  canal = sb.channel('painel-cadastros')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'participantes' }, recarregar)
    .subscribe();
}
```

---

### Tarefa 13: Teste manual no navegador

- [ ] **Passo 1: Subir o servidor local**

Chamar `preview_start` com `name: "site"`. Esperado: a página "Amigo Oculto da Família" abre em `http://localhost:5500`.

- [ ] **Passo 2: Simular o celular**

Chamar `resize_window` com `preset: "mobile"` e recarregar a página.

- [ ] **Passo 3: Fluxo de cadastro e persistência**

Na aba "Criar conta", cadastrar `Teste Admin` com o telefone `(99) 90000-0001` e a senha `teste-123456`. Conferir:
- a máscara do telefone é aplicada enquanto se digita;
- o botão fica desabilitado com um telefone inválido, por exemplo `(11) 8765-4321`;
- depois do cadastro, aparece "Aguardando o sorteio";
- ao recarregar a página, a pessoa continua logada (`navigate` para a mesma URL).

- [ ] **Passo 4: Painel admin com tempo real**

Promover a conta com `execute_sql` usando `update public.participantes set is_admin = true where telefone = '5599900000001';` e recarregar a página: o painel deve aparecer.
Em outra aba (`tabs_create`), cadastrar `Teste Ana` (`(99) 90000-0002`) e `Teste Beto` (`(99) 90000-0003`). Voltar à aba do admin. Os dois devem aparecer **sem recarregar**, cada bloco com "2 opções".

- [ ] **Passo 5: Regras, sorteio e revelação**

No painel, desmarcar todas as opções de "Teste Ana" e clicar em "Realizar sorteio". Deve aparecer "Teste Ana não tem ninguém marcado para tirar.". Remarcar "Teste Beto" para a Ana e sortear de novo: deve aparecer "Sorteio realizado em …".
Na aba da Ana, "Atualizar", depois "Ver meu amigo oculto": deve aparecer "Teste Beto".

- [ ] **Passo 6: Erros visíveis**

Sair e tentar entrar com uma senha errada: deve aparecer "Telefone ou senha incorretos.". Tentar criar conta com o telefone `(99) 90000-0004`: deve aparecer "O sorteio já foi realizado. Fale com o organizador.".
Conferir também `read_console_messages` com `onlyErrors: true`: não deve haver erros.

- [ ] **Passo 7: Limpar e restaurar**

Rodar o SQL de limpeza da Tarefa 9, Passo 5. Depois, chamar `resize_window` com `preset: "desktop"`.

---

### Tarefa 14: Publicação e entrega (com o usuário)

- [ ] **Passo 1: Conferir os testes finais**

Rodar: `npm test`
Esperado: `# fail 0`.

- [ ] **Passo 2: Orientar a publicação na Netlify**

Pedir ao usuário que:
1. abra https://app.netlify.com/drop e faça login ou crie uma conta (quem faz isso é o usuário);
2. arraste a pasta `site/` do projeto para a página;
3. em "Site configuration → Change site name", escolha um nome, por exemplo `amigo-oculto-familia`;
4. copie o link `https://<nome>.netlify.app`.

- [ ] **Passo 3: Cadastro do organizador**

O usuário abre o link e cria a própria conta. Depois, rodar `execute_sql`:

```sql
select nome, telefone, criado_em from public.participantes order by criado_em;
```

Confirmar com o usuário que a primeira linha é ele e então promover:

```sql
update public.participantes set is_admin = true
where id = (select id from public.participantes order by criado_em limit 1);
```

O usuário recarrega a página e vê o painel.

- [ ] **Passo 4: Mensagem para o WhatsApp**

Entregar ao usuário um texto pronto para o grupo:

```
🎁 Amigo Oculto da Família!
Entre neste link e crie sua conta com nome, telefone e uma senha:
https://<nome>.netlify.app
Depois é só aguardar o sorteio. Quando eu avisar, abra o link de novo para ver quem você tirou. 🤫
```
