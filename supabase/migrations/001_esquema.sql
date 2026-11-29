-- ============ Tabelas ============
create table public.participantes (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null check (char_length(trim(nome)) between 1 and 40),
  telefone   text not null unique check (telefone ~ '^55[1-9]{2}9[0-9]{8}$'),
  is_admin   boolean not null default false,
  criado_em  timestamptz not null default now()
);

create table public.permissoes (
  participante_id uuid not null references public.participantes(id) on delete cascade,
  pode_tirar_id   uuid not null references public.participantes(id) on delete cascade,
  primary key (participante_id, pode_tirar_id),
  check (participante_id <> pode_tirar_id)
);
create index permissoes_pode_tirar_idx on public.permissoes (pode_tirar_id);

create table public.sorteio (
  id           int primary key default 1 check (id = 1),
  status       text not null default 'aberto' check (status in ('aberto', 'realizado')),
  realizado_em timestamptz
);
insert into public.sorteio (id) values (1);

create table public.resultados (
  participante_id uuid primary key references public.participantes(id) on delete cascade,
  amigo_id        uuid not null unique references public.participantes(id) on delete cascade,
  check (participante_id <> amigo_id)
);

alter table public.participantes enable row level security;
alter table public.permissoes    enable row level security;
alter table public.sorteio       enable row level security;
alter table public.resultados    enable row level security;

-- ============ Funções auxiliares ============
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin from public.participantes p where p.id = auth.uid()), false);
$$;

create or replace function public.sorteio_aberto() returns boolean
language sql stable security definer set search_path = '' as $$
  select s.status = 'aberto' from public.sorteio s where s.id = 1;
$$;

-- ============ Políticas RLS ============
create policy participantes_select on public.participantes
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy permissoes_select on public.permissoes
  for select to authenticated
  using ((select public.is_admin()));

create policy permissoes_insert on public.permissoes
  for insert to authenticated
  with check ((select public.is_admin()) and (select public.sorteio_aberto()));

create policy permissoes_delete on public.permissoes
  for delete to authenticated
  using ((select public.is_admin()) and (select public.sorteio_aberto()));

create policy sorteio_select on public.sorteio
  for select to authenticated
  using (true);

create policy resultados_select on public.resultados
  for select to authenticated
  using (participante_id = (select auth.uid()));

-- ============ Permissões padrão: todos podem tirar todos ============
create or replace function public.criar_permissoes_padrao() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.permissoes (participante_id, pode_tirar_id)
    select new.id, p.id from public.participantes p where p.id <> new.id
    union all
    select p.id, new.id from public.participantes p where p.id <> new.id
  on conflict do nothing;
  return new;
end;
$$;

create trigger participantes_permissoes_padrao
  after insert on public.participantes
  for each row execute function public.criar_permissoes_padrao();

-- ============ RPCs ============
create or replace function public.meu_amigo() returns text
language sql stable security definer set search_path = '' as $$
  select p.nome
  from public.resultados r
  join public.participantes p on p.id = r.amigo_id
  where r.participante_id = auth.uid();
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
        'id', p.id, 'nome', p.nome, 'telefone', p.telefone,
        'is_admin', p.is_admin, 'criado_em', p.criado_em) order by p.criado_em)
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

create or replace function public.desfazer_sorteio() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Apenas o organizador pode desfazer o sorteio.' using errcode = '42501';
  end if;
  delete from public.resultados where true;
  update public.sorteio set status = 'aberto', realizado_em = null where id = 1;
end;
$$;

create or replace function public.gravar_sorteio(pares jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.sorteio where id = 1 and status = 'aberto' for update;
  if not found then
    raise exception 'O sorteio já foi realizado.';
  end if;
  insert into public.resultados (participante_id, amigo_id)
    select (x->>'participante_id')::uuid, (x->>'amigo_id')::uuid
    from jsonb_array_elements(pares) x;
  if (select count(*) from public.resultados) <> (select count(*) from public.participantes) then
    raise exception 'O sorteio não cobre todos os participantes.';
  end if;
  update public.sorteio set status = 'realizado', realizado_em = now() where id = 1;
end;
$$;

-- ============ Quem pode executar o quê ============
revoke execute on function public.is_admin()                from public, anon;
revoke execute on function public.sorteio_aberto()          from public, anon;
revoke execute on function public.meu_amigo()               from public, anon;
revoke execute on function public.painel_admin()            from public, anon;
revoke execute on function public.desfazer_sorteio()        from public, anon;
revoke execute on function public.gravar_sorteio(jsonb)     from public, anon, authenticated;
revoke execute on function public.criar_permissoes_padrao() from public, anon, authenticated;
grant execute on function public.is_admin(), public.sorteio_aberto(), public.meu_amigo(),
  public.painel_admin(), public.desfazer_sorteio() to authenticated;
grant execute on function public.gravar_sorteio(jsonb) to service_role;

-- ============ Realtime para o painel ============
alter publication supabase_realtime add table public.participantes;
