-- Rode UMA vez no SQL Editor do Supabase. Usa a função public.historico já existente.
begin;

create table public.rodadas (
  dupla uuid not null references public.profiles on delete cascade,  -- menor id dos dois
  tipo text not null check (tipo in ('semana', 'mes')),
  inicio date not null,
  premio text not null default '',
  fechada boolean not null default false,
  placar jsonb,     -- { "<user_id>": pontos }
  vencedor uuid,    -- nulo em rodada fechada = empate
  primary key (dupla, tipo, inicio)
);
alter table public.rodadas enable row level security;
revoke all on public.rodadas from anon, authenticated;
grant select on public.rodadas to authenticated;  -- escrita só pelas funções abaixo
create policy ver on public.rodadas for select to authenticated
  using (dupla = auth.uid() or dupla = privado.meu_parceiro());

-- Prêmio da rodada em andamento: qualquer um dos dois define
create function public.definir_premio(p_tipo text, p_premio text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  par uuid := privado.meu_parceiro();
  -- data do Brasil, para a rodada não virar antes da meia-noite local
  d date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if eu is null or par is null then raise exception 'Sem dupla'; end if;
  insert into public.rodadas (dupla, tipo, inicio, premio)
  values (least(eu, par), p_tipo,
    date_trunc(case p_tipo when 'mes' then 'month' else 'week' end, d)::date,
    left(trim(p_premio), 120))
  on conflict (dupla, tipo, inicio) do update set premio = excluded.premio
    where not public.rodadas.fechada;
end $$;

-- Fecha as rodadas encerradas, com um dia de tolerância para marcar o último dia.
-- Depois de fechada, a rodada não muda mais.
create function public.fechar_rodadas() returns void
language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  par uuid := privado.meu_parceiro();
  d date := (now() at time zone 'America/Sao_Paulo')::date;
  h_eu jsonb; h_par jsonb; t record; ini date; fim date; a int; b int;
begin
  if eu is null or par is null then return; end if;
  h_eu := public.historico(eu, d)::jsonb;
  h_par := public.historico(par, d)::jsonb;

  for t in select * from (values ('semana', 'week', interval '1 week'),
                                 ('mes', 'month', interval '1 month')) v(tipo, unidade, passo) loop
    for ini in
      select g::date from generate_series(
        date_trunc(t.unidade, (select min(key::date) from
          (select key from jsonb_each(h_eu) union all select key from jsonb_each(h_par)) k)::timestamp),
        d::timestamp, t.passo) g
    loop
      fim := (ini + t.passo)::date - 1;
      continue when fim >= d - 1;
      select round(avg(value::numeric)) into a from jsonb_each_text(h_eu) where key::date between ini and fim;
      select round(avg(value::numeric)) into b from jsonb_each_text(h_par) where key::date between ini and fim;
      continue when a is null and b is null;
      a := coalesce(a, 0); b := coalesce(b, 0);
      insert into public.rodadas as r (dupla, tipo, inicio, fechada, placar, vencedor)
      values (least(eu, par), t.tipo, ini, true, jsonb_build_object(eu, a, par, b),
        case when a > b then eu when b > a then par end)
      on conflict (dupla, tipo, inicio) do update
        set fechada = true, placar = excluded.placar, vencedor = excluded.vencedor
        where not r.fechada;
    end loop;
  end loop;
end $$;

revoke execute on function public.definir_premio(text, text), public.fechar_rodadas() from public, anon;
grant execute on function public.definir_premio(text, text), public.fechar_rodadas() to authenticated;
commit;
