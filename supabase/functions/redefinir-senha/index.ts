import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
// telefone.js é uma cópia de site/telefone.js (o teste "cópias iguais" garante que não divergem).
import { normalizarTelefone } from './telefone.js';

// Troca a senha de um participante só com o telefone, SEM comprovação.
// Decisão do organizador, ciente de que quem souber o telefone de alguém pode entrar
// na conta dessa pessoa. Contas de organizador nunca são alteradas aqui.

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

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return resposta(400, { erro: 'Dados inválidos.' });
  }
  const telefone = normalizarTelefone(corpo?.telefone);
  const senha = String(corpo?.senha ?? '');
  if (!telefone) return resposta(400, { erro: 'Telefone inválido. Use DDD + número com 9 dígitos.' });
  if (senha.length < 6) return resposta(400, { erro: 'A senha precisa ter pelo menos 6 caracteres.' });

  const servico = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: pessoa, error: erroPessoa } = await servico
    .from('participantes').select('id').eq('telefone', telefone).maybeSingle();
  if (erroPessoa) return resposta(500, { erro: 'Não foi possível trocar a senha. Tente de novo.' });
  if (!pessoa) return resposta(404, { erro: 'Este telefone não tem cadastro. Use Criar conta.' });

  const { data: admin, error: erroAdmin } = await servico
    .from('administradores').select('id').eq('id', pessoa.id).maybeSingle();
  if (erroAdmin) return resposta(500, { erro: 'Não foi possível trocar a senha. Tente de novo.' });
  if (admin) return resposta(403, { erro: 'A senha do organizador não pode ser trocada por aqui.' });

  const { error: erroTroca } = await servico.auth.admin.updateUserById(pessoa.id, { password: senha });
  if (erroTroca) {
    console.error('redefinir-senha', erroTroca.message);
    return resposta(500, { erro: 'Não foi possível trocar a senha. Tente de novo.' });
  }

  return resposta(200, { ok: true });
});
