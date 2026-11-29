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
