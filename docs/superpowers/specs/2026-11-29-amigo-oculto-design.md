# Sorteador de Amigo Oculto da Família — Especificação

**Data:** 2026-11-29
**Status:** Aprovado no brainstorming, aguardando revisão da especificação

## 1. Objetivo

Uma página web única, acessada por **um só link** enviado no grupo do WhatsApp, onde:

- cada familiar se cadastra com **nome, telefone e senha** e continua logado entre visitas;
- o administrador vê os cadastros chegando **em tempo real** num painel;
- o administrador define, para cada pessoa, a **lista de quem ela pode tirar**;
- o administrador **libera o sorteio** só quando todos estiverem cadastrados;
- o sorteio garante que **ninguém tira a si mesmo, ninguém é tirado duas vezes e todas as listas de permitidos são respeitadas**;
- cada pessoa vê **somente o próprio** amigo oculto.

### Fora do escopo (YAGNI)

- Envio de SMS, e-mail ou WhatsApp automático
- Comprovação por SMS ou e-mail na troca de senha (veja a seção 14)
- Vários sorteios ou grupos ao mesmo tempo (é um único sorteio)
- Lista de desejos e valor do presente
- Edição do próprio nome ou telefone pelo participante

## 2. Fluxo de uso

1. O organizador abre `/admin/` e, no **primeiro acesso**, define o e-mail (sugestão: `admin@amigo-oculto.local`) e a senha da conta **só de administrador**. A Edge Function `configurar-admin` cria a conta e a registra em `administradores`, mas só enquanto não existe nenhum organizador; depois disso, recusa sempre (migração `004_primeiro_admin`). Daí em diante, `/admin/` mostra só o login por e-mail e senha. Essa conta **não participa** do sorteio. Para participar, o organizador se cadastra com o telefone na página principal, como todo mundo.
2. O administrador manda o link no grupo da família.
3. Cada pessoa cria a conta e vê a tela "Aguardando o sorteio". O nome aparece no painel admin na hora.
4. O administrador ajusta as listas de permitidos.
5. O administrador clica em **Realizar sorteio**. O sistema valida as regras e sorteia todos de uma vez.
6. Cada pessoa abre o link, já logada, e toca em **Ver meu amigo oculto**.

Depois do sorteio, **novos cadastros ficam bloqueados** e as listas de permitidos ficam travadas. Para mudar qualquer coisa, o administrador usa **Desfazer sorteio**, e o estado volta a ser "aberto".

## 3. Arquitetura

```
Navegador (página estática na Netlify)
  ├── supabase-js ──► Supabase Auth     (login telefone + senha)
  ├── supabase-js ──► Postgres + RLS     (tabelas, funções RPC)
  ├── supabase-js ──► Realtime           (novos cadastros no painel admin)
  └── fetch ────────► Edge Functions     (cadastrar, sortear, remover-participante)
```

- **Frontend:** HTML, CSS e JavaScript puro, sem build. O `supabase-js` vem do CDN jsDelivr com versão fixa (`@supabase/supabase-js@2.50.0`).
- **Backend:** um projeto Supabase novo chamado `amigo-oculto`, na região `sa-east-1` (São Paulo), na organização "Luiz's Org", plano gratuito (custo confirmado: US$ 0/mês).
- **Hospedagem:** Netlify, publicando a pasta `site/` por arrastar e soltar (Netlify Drop). O GitHub Pages fica como alternativa.

Só a URL do projeto e a **chave publicável (anon)** vão para o frontend, e as duas podem ser públicas. A chave `service_role` existe **somente** dentro das Edge Functions.

## 4. Autenticação com telefone e senha (sem SMS)

- **Validação no navegador:** o campo aceita só dígitos e aplica a máscara `(DD) 9XXXX-XXXX`. São válidos 11 dígitos, com DDD de 11 a 99 (sem zero na frente) e o terceiro dígito igual a 9.
- **Normalização:** o telefone é guardado como `55` + 11 dígitos, por exemplo `5511987654321`.
- **Identificador interno:** o Supabase Auth exige e-mail ou telefone com SMS. Para dispensar o SMS, cada conta usa um e-mail sintético que **nunca recebe mensagens**: `5511987654321@amigo-oculto.local`. Se o Supabase recusar o domínio `.local`, a implementação escolhe outro domínio sem caixa de e-mail real e registra isso aqui. O usuário nunca vê esse e-mail.
- **Cadastro:** é feito pela Edge Function `cadastrar`, e não pelo `signUp` do cliente. Ela:
  1. valida nome (1 a 40 caracteres, depois de remover espaços), telefone (regra acima) e senha (no mínimo 6 caracteres) **de novo no servidor**;
  2. recusa o cadastro se o sorteio já foi realizado;
  3. recusa telefone repetido com a mensagem "Este telefone já tem cadastro. Use Entrar.";
  4. cria o usuário com `auth.admin.createUser({ email_confirm: true })`, o que dispensa confirmação e evita mexer nas configurações do painel do Supabase;
  5. insere a linha em `participantes`. Se essa etapa falhar, apaga o usuário recém-criado para não deixar conta órfã.

  Em seguida, o cliente faz `signInWithPassword` com o e-mail sintético e a senha.
- **Login:** o cliente faz `signInWithPassword` a partir do telefone normalizado e da senha.
- **Sessão persistente:** a sessão fica no `localStorage`, que é o padrão do `supabase-js`. Ao reabrir a página com uma sessão válida, a pessoa vai direto para a tela correspondente.
- **Sair:** um botão discreto "Sair" chama `signOut`.

## 5. Modelo de dados

```sql
participantes (
  id          uuid primary key references auth.users on delete cascade,
  nome        text not null check (char_length(trim(nome)) between 1 and 40),
  telefone    text not null unique,          -- '55' + 11 dígitos
  criado_em   timestamptz not null default now()
)

permissoes (                                  -- "participante_id PODE tirar pode_tirar_id"
  participante_id uuid references participantes on delete cascade,
  pode_tirar_id   uuid references participantes on delete cascade,
  primary key (participante_id, pode_tirar_id),
  check (participante_id <> pode_tirar_id)
)

sorteio (                                     -- linha única
  id           int primary key default 1 check (id = 1),
  status       text not null default 'aberto' check (status in ('aberto','realizado')),
  realizado_em timestamptz
)

resultados (
  participante_id uuid primary key references participantes on delete cascade,
  amigo_id        uuid not null unique references participantes on delete cascade,
  check (participante_id <> amigo_id)
)
```

**Permissões padrão:** um gatilho em `participantes` (depois do insert) cria as permissões nos **dois sentidos** entre a pessoa nova e todas as já cadastradas. Assim, cada pessoa começa com todos marcados, menos ela mesma, e o administrador só desmarca as exceções.

### Segurança (RLS, ativada em todas as tabelas)

Quem é admin fica na tabela `administradores (id → auth.users)`. Ela tem RLS ativada e nenhuma política, então nenhum cliente lê nem escreve nela. A função auxiliar `is_admin()` é `security definer` e retorna `true` se `auth.uid()` estiver nessa tabela (migração `003_admin_por_email`).

| Tabela | Ler (`select`) | Escrever |
|---|---|---|
| `participantes` | a própria linha, ou todas se for admin | nenhum cliente (só as Edge Functions) |
| `permissoes` | admin | admin pode inserir e apagar, **só com status `aberto`** |
| `sorteio` | qualquer usuário logado | nenhum cliente (só funções) |
| `resultados` | **somente a própria linha**. O admin **não** tem exceção aqui | nenhum cliente (só funções) |

O RLS deixa o participante comum ver só a própria linha em `participantes`, então os nomes dos outros ficam escondidos dele.

### Funções RPC (Postgres)

- `meu_amigo() returns text`: é `security definer` e retorna o nome do amigo de `auth.uid()`, ou `null` se ainda não houve sorteio.
- `painel_admin() returns jsonb`: só admin (senão, erro `42501`). Devolve participantes, permissões e status do sorteio numa única chamada. Isso evita o limite de 1000 linhas por consulta da API e também serve às Edge Functions para verificar se quem chamou é admin.
- `desfazer_sorteio()`: só admin. Apaga `resultados` e volta o status para `aberto`.
- `gravar_sorteio(pares jsonb)`: executável **somente pelo `service_role`**. Em uma transação, verifica se o status é `aberto`, insere todos os pares e marca o status como `realizado`.

### Realtime

A tabela `participantes` entra na publicação `supabase_realtime`. O painel admin assina os eventos de `INSERT`, e como o Realtime respeita o RLS, só o admin recebe essas linhas. Também assina os de `DELETE`, que trazem só o `id`; o painel usa esse `id` para tirar a pessoa da lista.

## 6. Algoritmo do sorteio (Edge Function `sortear`)

1. Chama `painel_admin()` com o JWT de quem chamou. Se der erro de permissão, responde 403.
2. Usa os participantes e as permissões que `painel_admin()` devolveu.
3. **Pré-validações**, cada uma com uma mensagem clara para o painel:
   - menos de 3 participantes: "São necessárias pelo menos 3 pessoas.";
   - alguém sem nenhum permitido: "<Nome> não tem ninguém marcado para tirar.";
   - alguém que ninguém pode tirar: "Ninguém pode tirar <Nome>.";
   - sorteio já realizado: "O sorteio já foi realizado."
4. **Emparelhamento por caminhos aumentantes** (algoritmo de Kuhn) sobre a lista de permitidos:
   - embaralha a ordem das pessoas e a ordem das opções de cada uma (Fisher–Yates com `crypto.getRandomValues`), para que o resultado seja aleatório;
   - sempre encontra um sorteio válido quando ele existe, e prova que é impossível quando não existe, em tempo polinomial (sem o risco de travar que o retrocesso puro tem);
   - cada amigo é usado no máximo uma vez, e todos os participantes são cobertos.
5. Se não existir atribuição válida, responde: "Com essas regras não existe sorteio possível. Libere mais opções para alguém."
6. Se existir, chama `gravar_sorteio(pares)`.
7. A resposta ao painel **não contém os pares**, só `{ ok: true, total: N }`.

O algoritmo fica num módulo puro (`sorteio.ts`), sem dependência do Supabase, para ser testado localmente.

## 7. Telas (uma única página `index.html`)

O roteamento é por estado. Ao carregar, a página verifica a sessão, carrega o participante, o status do sorteio e se a pessoa é admin, e mostra uma das telas abaixo.

| Estado | Tela |
|---|---|
| Sem sessão | **Entrar / Criar conta**, com abas. "Criar conta" tem nome, telefone e senha. "Entrar" tem telefone e senha. |
| Participante, status `aberto` | **Aguardando:** "Olá, <Nome>! O sorteio ainda não foi feito. Volte aqui quando o organizador avisar." |
| Participante, status `realizado` | **Revelar:** botão "Ver meu amigo oculto". Ao tocar, mostra o nome em destaque. |
| Sem sessão, em `/admin/` | **Primeiro acesso** (define e-mail e senha) se ainda não há organizador; senão, **Entrar** com e-mail e senha |
| Participante logado, em `/admin/` | Login do organizador, com o aviso "Você está conectado como participante." |
| Admin | **Painel**, com as seções abaixo. A conta de admin não participa do sorteio. |

**Painel admin:**
- **Cadastrados (N):** lista atualizada ao vivo com nome, telefone formatado e horário do cadastro. Cada pessoa tem um botão "Remover", que pede confirmação e chama a Edge Function `remover-participante`.
- **Quem pode tirar quem:** para cada pessoa, um bloco expansível com caixinhas para os demais participantes. Cada mudança é salva na hora (insert ou delete em `permissoes`). Um contador mostra "X opções", em vermelho quando for 0.
- **Sorteio:**
  - com status `aberto`: botão "Realizar sorteio", com confirmação "Todos já se cadastraram? Depois do sorteio, novos cadastros ficam bloqueados.";
  - com status `realizado`: "Sorteio realizado em <data>." e o botão "Desfazer sorteio", com confirmação.
  - O painel **nunca** mostra quem tirou quem.

A interface é em português do Brasil, pensada primeiro para o celular, com toque fácil e fonte legível.

**Edge Function `remover-participante`:** só admin, e só com status `aberto`. Apaga o usuário no Auth, e as tabelas se limpam em cascata. Um admin não pode remover a si mesmo.

## 8. Erros e casos especiais

| Situação | Comportamento |
|---|---|
| Telefone inválido | Mensagem embaixo do campo; o botão fica desabilitado |
| Telefone já cadastrado (no cadastro) | "Este telefone já tem cadastro. Use Entrar." |
| Telefone ou senha errados (no login) | "Telefone ou senha incorretos." |
| Cadastro depois do sorteio | "O sorteio já foi realizado. Fale com o organizador." |
| Sem internet ou erro do servidor | Aviso "Não foi possível conectar. Tente de novo." e um botão para tentar de novo |
| Sessão de uma conta removida | `signOut` e volta para a tela de login, com o aviso "Sua conta foi removida pelo organizador." |
| Pessoa esqueceu a senha | "Esqueci minha senha" na aba Entrar: telefone e senha nova, sem comprovação (seção 14) |
| Regras impossíveis | Mensagem específica da seção 6, e nada é gravado |

**Transparência:** o dono do projeto Supabase consegue ver a tabela `resultados` pelo painel do Supabase. O aplicativo nunca mostra essa tabela a ninguém, nem ao admin.

## 9. Estrutura de arquivos

```
amigo-oculto/
├── site/                       # pasta publicada na Netlify
│   ├── index.html
│   ├── style.css
│   ├── config.js               # SUPABASE_URL + chave publicável
│   ├── telefone.js             # validação/máscara/normalização (puro)
│   ├── cliente.js              # cliente Supabase + tradução de erros
│   ├── ui.js                   # helpers de DOM
│   ├── app.js                  # sessão, roteamento, telas de entrada e participante
│   └── admin.js                # painel do organizador
├── tools/servidor.mjs          # servidor local para testes no navegador
├── package.json                # "type": "module" + npm test
├── supabase/
│   ├── migrations/             # SQL: tabelas, RLS, gatilho, RPCs, realtime
│   └── functions/
│       ├── cadastrar/index.ts
│       ├── cadastrar/telefone.js   # cópia de site/telefone.js (teste garante igualdade)
│       ├── sortear/index.ts
│       ├── sortear/sorteio.ts  # algoritmo puro
│       └── remover-participante/index.ts
├── tests/
│   ├── telefone.test.js
│   ├── sorteio.test.ts
│   └── integracao.mjs          # testes contra o Supabase real, em fases
└── docs/superpowers/
    ├── specs/2026-11-29-amigo-oculto-design.md
    └── plans/2026-11-29-amigo-oculto.md
```

## 10. Testes

- **Unitários (locais):**
  - `telefone.js`: números válidos e inválidos (DDD 0X, 10 dígitos, sem o 9, letras), máscara e normalização.
  - `sorteio.ts`: respeita os permitidos, não repete ninguém, ninguém tira a si mesmo, detecta casos impossíveis (alguém sem opções, ninguém pode tirar X, ciclo impossível) e se mantém aleatório em várias execuções. Roda com N até 60 em menos de 1 segundo.
- **Integração no Supabase** (com contas de teste, que são apagadas no final):
  - cadastro de 4 contas de teste pela Edge Function;
  - um participante comum não consegue ler `permissoes`, os outros participantes nem `resultados` alheios;
  - o admin **não** consegue ler `resultados`;
  - `sortear` com regras válidas grava N pares, e `meu_amigo()` retorna o nome certo para cada conta;
  - cadastro bloqueado depois do sorteio; `desfazer_sorteio` volta o status para `aberto`.
  - `get_advisors` (segurança) sem alertas críticos.
- **Manual no navegador:** fluxo completo no celular (largura de 375 px), incluindo fechar e reabrir a página e continuar logado.

## 11. Passos manuais do usuário

1. Abrir `/admin/` e fazer o primeiro acesso (veja a seção 2).
2. Publicar a pasta `site/` na Netlify (arrastar e soltar em app.netlify.com/drop) e copiar o link.
3. Mandar o link no grupo do WhatsApp.

## 12. Visual neon, roleta e remoção (atualização)

- **Visual:** fundo quase preto; neon suave em pontos escolhidos: títulos, nome sorteado, botão principal, aba e campo ativos e linhas da roleta (fontes Poiret One e Jost). Sem cards: seções direto na página, separadas por espaço e linhas finas. Uma coluna no celular; a partir de 900 px, entrada e painel usam duas colunas. Respeita "reduzir movimento" do aparelho.
- **Roleta** (`site/roleta.js`): só apresenta o que o servidor sorteou. Na revelação, para no amigo da pessoa.
- **Nomes na roleta:** `nomes_da_roleta()` (migração `005`) devolve só os nomes dos outros participantes, e só a quem participou de um sorteio já realizado. Telefones e regras continuam escondidos.
- **Remover:** disponível também depois do sorteio. Nesse caso, após confirmação, o painel chama `desfazer_sorteio()` e então remove a pessoa.
- **Simulador** (`tools/simulador.mjs`): serve o site com um Supabase de mentira. `tests/integracao.mjs sorteio` recusa rodar se houver cadastros reais ou sorteio feito.

## 13. Liberar o sorteio (atualização)

- O botão do painel passa a se chamar **Liberar sorteio**. O servidor continua sorteando todos de uma vez nesse momento, conferindo as listas de permitidos; a roleta do painel saiu.
- Para o participante, o sorteio acontece quando ele toca em **Sortear meu amigo oculto**: a roleta gira e para no nome dele. Depois disso, no mesmo aparelho, o botão **Ver meu amigo oculto** mostra o nome direto (lembrete em `localStorage`, por conta e por sorteio liberado).
- "Desfazer" passa a se chamar **Cancelar sorteio**. Cadastros e regras continuam travados enquanto o sorteio está liberado.

## 14. Esqueci minha senha (atualização)

- Na aba Entrar, "Esqueci minha senha" pede o telefone e a senha nova, troca e já entra. Usa a Edge Function `redefinir-senha`.
- **Sem comprovação, por decisão do organizador.** Risco aceito: quem souber o telefone de uma pessoa pode entrar na conta dela e ver quem ela tirou.
- A função só altera participantes e recusa contas que estejam em `administradores`.
