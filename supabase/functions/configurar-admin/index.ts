import { createClient } from 'npm:@supabase/supabase-js@2.50.0';

// Cria a conta do organizador no primeiro acesso a /admin.
// Só funciona enquanto não existe nenhum organizador; depois disso, recusa sempre.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resposta(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

const JA_CONFIGURADO = 'O organizador já foi configurado. Use Entrar.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido.' });

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return resposta(400, { erro: 'Dados inválidos.' });
  }
  const email = String(corpo?.email ?? '').trim().toLowerCase();
  const senha = String(corpo?.senha ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return resposta(400, { erro: 'E-mail inválido.' });
  if (senha.length < 6) return resposta(400, { erro: 'A senha precisa ter pelo menos 6 caracteres.' });

  const servico = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: existe, error: erroConsulta } = await servico.from('administradores').select('id').limit(1);
  if (erroConsulta) return resposta(500, { erro: 'Erro ao verificar o organizador.' });
  if (existe.length > 0) return resposta(409, { erro: JA_CONFIGURADO });

  const { data: criado, error: erroCriar } = await servico.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
  });
  if (erroCriar || !criado?.user) {
    if (/already|registered|exists/i.test(erroCriar?.message ?? '')) {
      return resposta(409, { erro: 'Este e-mail já está em uso.' });
    }
    return resposta(500, { erro: 'Não foi possível criar o acesso.', detalhe: erroCriar?.message });
  }

  const { data: registrado, error: erroRegistro } = await servico.rpc('registrar_primeiro_admin', { uid: criado.user.id });
  if (erroRegistro || !registrado) {
    await servico.auth.admin.deleteUser(criado.user.id);
    if (!erroRegistro) return resposta(409, { erro: JA_CONFIGURADO });
    return resposta(500, { erro: 'Não foi possível criar o acesso.', detalhe: erroRegistro.message });
  }

  return resposta(201, { ok: true });
});
