// Serve o site com um Supabase de mentira, para testar sem tocar no banco real.
// Abra http://localhost:5501/?cena=entrada|aguardando|revelar|painel|impossivel, ou /admin/?cena=primeiro (a cena fica guardada na aba).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const raiz = join(import.meta.dirname, '..', 'site');
const porta = Number(process.env.PORT ?? 5501);
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function supabaseFalso() {
  const cena = new URLSearchParams(location.search).get('cena') ?? sessionStorage.getItem('cena') ?? 'entrada';
  sessionStorage.setItem('cena', cena);
  const nomes = ['Ana Clara', 'Beto', 'Tia Rosângela', 'Vô Antônio', 'Caio', 'Duda', 'Maria Eduarda de Albuquerque Silva'];
  const ps = nomes.map((nome, i) => ({ id: `p${i}`, nome, telefone: `551198765432${i}`, criado_em: new Date(Date.now() - i * 36e5).toISOString() }));
  const estado = {
    participantes: ps,
    permissoes: ps.flatMap((a) => ps.filter((b) => b !== a).map((b) => ({ participante_id: a.id, pode_tirar_id: b.id }))),
    sorteio: { status: cena === 'revelar' ? 'realizado' : 'aberto', realizado_em: cena === 'revelar' ? '2026-12-01T12:00:00Z' : null },
  };
  window.simulador = estado;
  let senhaNova = null;
  let sessao = cena === 'entrada' || cena === 'primeiro' ? null : { user: { id: 'p0' } };
  const ok = (data) => Promise.resolve({ data: structuredClone(data), error: null });
  const rpcs = {
    is_admin: () => ok(cena === 'painel' || cena === 'impossivel'),
    admin_configurado: () => ok(cena !== 'primeiro'),
    painel_admin: () => ok(estado),
    meu_amigo: () => ok('Tia Rosângela'),
    nomes_da_roleta: () => ok(nomes.slice(1)),
    desfazer_sorteio: () => { estado.sorteio = { status: 'aberto', realizado_em: null }; return ok(null); },
  };
  const falha = (erro) => ({ data: null, error: { context: { json: async () => ({ erro }) } } });
  const funcoes = {
    'sortear': async () => {
      await new Promise((r) => setTimeout(r, 900));
      if (cena === 'impossivel') return falha('Ninguém pode tirar Beto.');
      estado.sorteio = { status: 'realizado', realizado_em: new Date().toISOString() };
      return { data: { ok: true }, error: null };
    },
    'redefinir-senha': async ({ telefone, senha }) => {
      if (!estado.participantes.some((p) => p.telefone === telefone)) return falha('Este telefone não tem cadastro. Use Criar conta.');
      senhaNova = senha;
      return { data: { ok: true }, error: null };
    },
    'remover-participante': async ({ id }) => {
      if (estado.sorteio.status !== 'aberto') return falha('Desfaça o sorteio antes de remover alguém.');
      estado.participantes = estado.participantes.filter((p) => p.id !== id);
      estado.permissoes = estado.permissoes.filter((p) => p.participante_id !== id && p.pode_tirar_id !== id);
      return { data: { ok: true }, error: null };
    },
  };
  const tabela = (nome) => {
    const filtros = {};
    const consulta = {
      select: () => consulta,
      eq: (coluna, valor) => { filtros[coluna] = valor; return consulta; },
      single: () => ok(estado.sorteio),
      maybeSingle: () => ok(estado.participantes.find((p) => p.id === filtros.id) ?? null),
      insert: (linha) => { estado[nome].push(linha); return ok(null); },
      delete: () => ({ eq: (_, de) => ({ eq: (_c, para) => {
        estado[nome] = estado[nome].filter((p) => !(p.participante_id === de && p.pode_tirar_id === para));
        return ok(null);
      } }) }),
    };
    return consulta;
  };
  const canal = { on: () => canal, subscribe: () => canal };
  window.supabase = { createClient: () => ({
    auth: {
      getSession: () => ok({ session: sessao }),
      signOut: async () => { sessao = null; },
      signInWithPassword: async ({ password }) => {
        if (password !== senhaNova) return { error: { code: 'invalid_credentials', message: 'Invalid login credentials' } };
        sessao = { user: { id: 'p0' } };
        return { error: null };
      },
    },
    rpc: (nome) => rpcs[nome](),
    from: tabela,
    functions: { invoke: (nome, { body }) => funcoes[nome](body) },
    channel: () => canal,
    removeChannel: () => {},
  }) };
}

createServer(async (req, res) => {
  const caminho = new URL(req.url, 'http://localhost').pathname;
  const relativo = normalize(caminho.endsWith('/') ? `${caminho}index.html` : caminho).replace(/^[/\\]+/, '');
  if (relativo.startsWith('..')) return res.writeHead(403).end();
  try {
    let corpo = await readFile(join(raiz, relativo));
    if (extname(relativo) === '.html') {
      corpo = corpo.toString().replace(/<script src="https:\/\/cdn[^>]*><\/script>/, `<script>(${supabaseFalso})()</script>`);
    }
    res.writeHead(200, { 'Content-Type': tipos[extname(relativo)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(corpo);
  } catch {
    res.writeHead(404).end('Não encontrado');
  }
}).listen(porta, '127.0.0.1', () => console.log(`Simulador em http://localhost:${porta}`));
