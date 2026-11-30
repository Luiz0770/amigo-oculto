-- Nomes que giram na roleta de quem vai revelar o amigo oculto.
-- Só nomes (nunca telefones), só para quem participou de um sorteio já realizado.
-- Em ordem alfabética e sem relação com os resultados nem com as listas de permitidos.
create or replace function public.nomes_da_roleta() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.nome order by p.nome), '{}')
  from public.participantes p
  where p.id <> auth.uid()
    and exists (select 1 from public.resultados r where r.participante_id = auth.uid());
$$;

revoke execute on function public.nomes_da_roleta() from public, anon;
grant execute on function public.nomes_da_roleta() to authenticated;
