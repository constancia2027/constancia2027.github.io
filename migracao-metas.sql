-- Rode UMA vez no SQL Editor do Supabase, depois do schema.sql.
begin;

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,  -- quem criou
  dupla boolean not null default false,
  nome text not null,
  alvo numeric not null check (alvo > 0),
  atual numeric not null default 0 check (atual >= 0),
  unidade text not null,
  prazo date not null,
  criado_em timestamptz not null default now()
);
create index on public.goals (user_id);

alter table public.goals enable row level security;
revoke all on public.goals from anon, authenticated;
grant select, delete on public.goals to authenticated;
grant insert (dupla, nome, alvo, unidade, prazo) on public.goals to authenticated;
grant update (nome, alvo, unidade, prazo, atual) on public.goals to authenticated;  -- dono e tipo não mudam

create policy ver on public.goals for select to authenticated
  using (user_id = auth.uid() or user_id = privado.meu_parceiro());
create policy criar on public.goals for insert to authenticated
  with check (user_id = auth.uid());
create policy editar on public.goals for update to authenticated
  using (user_id = auth.uid() or (dupla and user_id = privado.meu_parceiro()))
  with check (user_id = auth.uid() or (dupla and user_id = privado.meu_parceiro()));
create policy apagar on public.goals for delete to authenticated
  using (user_id = auth.uid() or (dupla and user_id = privado.meu_parceiro()));

-- Soma no banco: se os dois registrarem ao mesmo tempo, nada se perde
create function public.somar_meta(p_id uuid, p_qtd numeric) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.goals set atual = greatest(0, atual + p_qtd) where id = p_id;
  if not found then raise exception 'Meta não encontrada'; end if;
end $$;
revoke execute on function public.somar_meta(uuid, numeric) from public, anon;
grant execute on function public.somar_meta(uuid, numeric) to authenticated;

commit;
