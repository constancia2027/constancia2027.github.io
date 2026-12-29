-- Rode uma vez no SQL Editor do Supabase, depois do schema.sql.
begin;

-- Vezes por semana (usado só nos hábitos semanais)
alter table public.habits add column meta smallint not null default 1 check (meta between 1 and 7);

-- Altera um hábito só no intervalo [p_de, p_ate] (p_ate nulo = daí em diante).
-- p_novo nulo remove; senão, cria a nova versão no intervalo. Tudo numa transação.
create function public.alterar_habito(p_id uuid, p_de date, p_ate date, p_novo jsonb default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  h public.habits;
  v_ini date;
  v_fim date;
  v_id uuid;
begin
  select * into h from public.habits where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'Hábito não encontrado'; end if;
  v_ini := greatest(h.inicio, p_de);
  v_fim := least(h.fim, p_ate);
  if v_fim < v_ini then return; end if;

  if p_novo is not null then
    insert into public.habits (user_id, category_id, nome, tipo, dias_semana, meta, inicio, fim)
    values (h.user_id, (p_novo->>'category_id')::uuid, p_novo->>'nome', p_novo->>'tipo',
      array(select jsonb_array_elements_text(p_novo->'dias_semana')::smallint),
      (p_novo->>'meta')::smallint, v_ini, v_fim)
    returning id into v_id;
    update public.habit_logs set habit_id = v_id
      where habit_id = h.id and data >= v_ini and (v_fim is null or data <= v_fim);
  end if;

  -- O que vem depois do intervalo continua como era
  if p_ate is not null and (h.fim is null or h.fim > p_ate) then
    insert into public.habits (user_id, category_id, nome, tipo, dias_semana, meta, inicio, fim)
    values (h.user_id, h.category_id, h.nome, h.tipo, h.dias_semana, h.meta, p_ate + 1, h.fim)
    returning id into v_id;
    update public.habit_logs set habit_id = v_id where habit_id = h.id and data > p_ate;
  end if;

  update public.habits set fim = v_ini - 1 where id = h.id;
end $$;

commit;
