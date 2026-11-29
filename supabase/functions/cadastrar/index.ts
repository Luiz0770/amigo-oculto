import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
// telefone.js é uma cópia de site/telefone.js (o teste "cópias iguais" garante que não divergem).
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
    if (erroInserir.message.includes('já foi realizado')) {
      return resposta(409, { erro: 'O sorteio já foi realizado. Fale com o organizador.' });
    }
    return resposta(500, { erro: 'Não foi possível criar a conta.', detalhe: erroInserir.message });
  }

  return resposta(201, { ok: true });
});
