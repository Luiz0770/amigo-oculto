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
