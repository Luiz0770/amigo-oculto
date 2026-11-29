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
