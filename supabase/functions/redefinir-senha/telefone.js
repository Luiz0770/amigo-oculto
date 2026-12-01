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
