-- Fecha a corrida entre um cadastro em andamento e o sorteio:
-- trava a linha do sorteio antes de inserir um participante. Isso também
-- serializa cadastros simultâneos, para que o gatilho de permissões padrão
-- de cada um enxergue o outro.
create or replace function public.bloquear_cadastro_pos_sorteio() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.sorteio where id = 1 and status = 'aberto' for update;
  if not found then
    raise exception 'O sorteio já foi realizado.';
  end if;
  return new;
end;
$$;

revoke execute on function public.bloquear_cadastro_pos_sorteio() from public, anon, authenticated;

create trigger participantes_bloqueio_pos_sorteio
  before insert on public.participantes
  for each row execute function public.bloquear_cadastro_pos_sorteio();
