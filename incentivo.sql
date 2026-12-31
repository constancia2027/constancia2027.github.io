-- Rode UMA vez no SQL Editor do Supabase.
begin;
-- Limpa a versão com notificação, caso tenha sido rodada
drop function if exists public.salvar_push(jsonb);
drop table if exists public.push_subs, public.incentivos;

-- Guarda só o último incentivo de cada um
create table public.recados (
  de uuid primary key default auth.uid() references public.profiles on delete cascade,
  texto text not null check (char_length(texto) <= 120),
  em timestamptz not null default now()
);
alter table public.recados enable row level security;
revoke all on public.recados from anon, authenticated;
grant select, insert, update on public.recados to authenticated;
create policy ver on public.recados for select to authenticated
  using (de = auth.uid() or de = privado.meu_parceiro());
create policy criar on public.recados for insert to authenticated
  with check (de = auth.uid());
create policy editar on public.recados for update to authenticated
  using (de = auth.uid()) with check (de = auth.uid());
commit;
