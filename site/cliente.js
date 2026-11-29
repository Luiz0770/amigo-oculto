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

export function erroDeLogin(erro, mensagemCredenciais = 'Telefone ou senha incorretos.') {
  if (erro?.code === 'invalid_credentials' || /invalid login credentials/i.test(erro?.message ?? '')) {
    return mensagemCredenciais;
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
