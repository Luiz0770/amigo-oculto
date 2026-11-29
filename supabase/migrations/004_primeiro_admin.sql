-- Configuração inicial do organizador pela página /admin.

-- A página /admin pergunta, sem login, se já existe organizador.
create or replace function public.admin_configurado() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administradores);
$$;
revoke execute on function public.admin_configurado() from public;
grant execute on function public.admin_configurado() to anon, authenticated;

-- Registra o primeiro (e único) organizador. A trava evita que duas
-- configurações simultâneas criem dois organizadores.
create or replace function public.registrar_primeiro_admin(uid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  lock table public.administradores in exclusive mode;
  if exists (select 1 from public.administradores) then
    return false;
  end if;
  insert into public.administradores (id) values (uid);
  return true;
end;
$$;
revoke execute on function public.registrar_primeiro_admin(uuid) from public, anon, authenticated;
grant execute on function public.registrar_primeiro_admin(uuid) to service_role;
