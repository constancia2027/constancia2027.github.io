-- Rode uma vez no SQL Editor do Supabase.
begin;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nome text not null default '',
  foto_path text,
  partner_id uuid unique references public.profiles on delete set null,
  check (partner_id <> id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  nome text not null,
  ordem int not null default 0,
  unique (id, user_id)
);

-- Histórico: o hábito vale de "inicio" até "fim". Para remover a partir de um dia, grave fim = dia - 1.
-- Para mudar nome ou dias sem alterar o passado, encerre este e crie outro.
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  category_id uuid,
  nome text not null,
  tipo text not null default 'diario' check (tipo in ('diario', 'semanal')),
  dias_semana smallint[] not null default '{1,2,3,4,5,6,7}'  -- 1 = segunda, 7 = domingo
    check (dias_semana <@ '{1,2,3,4,5,6,7}'::smallint[]),
  inicio date not null default current_date,  -- o app deve enviar a data local
  fim date check (fim >= inicio - 1),
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id)
);

create table public.habit_logs (
  habit_id uuid not null,
  user_id uuid not null default auth.uid(),
  data date not null,
  concluido boolean not null default false,
  removido boolean not null default false,  -- tira o hábito somente deste dia
  primary key (habit_id, data),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);

create table public.daily_entries (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  data date not null,
  anotacao text,
  foto_path text,  -- caminho no bucket "fotos": <user_id>/<arquivo>
  primary key (user_id, data)
);

create index on public.categories (user_id);
create index on public.habits (user_id);
create index on public.habit_logs (user_id, data);

-- Perfil criado junto com o usuário (e para quem já existe)
create function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();
insert into public.profiles (id) select id from auth.users;

-- Fora do schema public para não virar endpoint da API
create schema if not exists privado;
grant usage on schema privado to authenticated;
create function privado.meu_parceiro() returns uuid
language sql stable security definer set search_path = '' as $$
  select partner_id from public.profiles where id = auth.uid()
$$;

-- RLS: os dois leem, só o dono escreve
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select, update (nome, foto_path) on public.profiles to authenticated;  -- partner_id só pelo painel
create policy ver on public.profiles for select to authenticated
  using (id = auth.uid() or id = privado.meu_parceiro());
create policy editar on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['categories', 'habits', 'habit_logs', 'daily_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy ver on public.%I for select to authenticated
      using (user_id = auth.uid() or user_id = privado.meu_parceiro())', t);
    execute format('create policy criar on public.%I for insert to authenticated
      with check (user_id = auth.uid())', t);
    execute format('create policy editar on public.%I for update to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('create policy apagar on public.%I for delete to authenticated
      using (user_id = auth.uid())', t);
  end loop;
end $$;

-- Apagar um hábito apagaria o histórico: use "fim"
revoke delete on public.habits from authenticated;

-- Fotos em bucket privado. A subconsulta respeita o RLS de profiles (eu e minha dupla).
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', false);
create policy fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] in (select id::text from public.profiles));
create policy fotos_criar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fotos_editar on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

commit;

-- Depois de criar os dois usuários, ligue a dupla (troque os e-mails):
-- update public.profiles p set partner_id = o.id
-- from auth.users eu, auth.users o
-- where p.id = eu.id and (eu.email, o.email) in (('a@email.com','b@email.com'), ('b@email.com','a@email.com'));
