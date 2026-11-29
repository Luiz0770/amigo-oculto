-- O organizador passa a ser uma conta separada (login por e-mail),
-- que não participa do sorteio. Quem é admin fica numa tabela própria.
create table public.administradores (
  id        uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.administradores enable row level security;
-- Sem políticas: nenhum cliente lê ou escreve; só funções security definer consultam.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administradores a where a.id = auth.uid());
$$;

create or replace function public.painel_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas o organizador pode acessar o painel.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'telefone', p.telefone, 'criado_em', p.criado_em) order by p.criado_em)
      from public.participantes p), '[]'::jsonb),
    'permissoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'participante_id', x.participante_id, 'pode_tirar_id', x.pode_tirar_id))
      from public.permissoes x), '[]'::jsonb),
    'sorteio', (
      select jsonb_build_object('status', s.status, 'realizado_em', s.realizado_em)
      from public.sorteio s where s.id = 1)
  );
end;
$$;

alter table public.participantes drop column is_admin;
