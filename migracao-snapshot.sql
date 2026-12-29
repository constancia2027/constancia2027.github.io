-- Rode UMA vez no SQL Editor do Supabase, depois do migracao-habitos.sql.
-- Cada linha de habits é um snapshot imutável, válido de "inicio" até "fim".
-- Versões do mesmo hábito compartilham serie_id.
begin;

alter table public.habits add column serie_id uuid not null default gen_random_uuid();
create index on public.habits (user_id, serie_id);

-- Liga as versões já existentes (mesmo dono, nome e tipo, em datas seguidas)
do $$
declare r public.habits;
begin
  for r in select * from public.habits order by inicio, id loop
    update public.habits set serie_id = coalesce((
      select a.serie_id from public.habits a
      where a.user_id = r.user_id and a.nome = r.nome and a.tipo = r.tipo
        and a.id <> r.id and a.fim = r.inicio - 1 and a.fim >= a.inicio
      limit 1), serie_id)
    where id = r.id;
  end loop;
end $$;

-- Trava no banco: o app só pode encerrar uma versão, nunca reescrever o conteúdo dela
revoke update on public.habits from authenticated;
grant update (fim) on public.habits to authenticated;

drop function public.alterar_habito(uuid, date, date, jsonb);

-- Edita (p_novo) ou apaga (p_novo nulo) de p_de em diante. Nada antes de p_de muda.
create function public.alterar_habito(p_id uuid, p_de date, p_novo jsonb default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  h public.habits;
  v_fim date;
  v_id uuid;
begin
  select * into h from public.habits where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'Hábito não encontrado'; end if;
  if p_de is null or p_de < h.inicio or p_de > coalesce(h.fim, p_de) then
    raise exception 'Este hábito não vale nesta data';
  end if;

  if p_novo is not null then
    -- Se o hábito já tinha sido apagado a partir de um dia, editar antes não o ressuscita
    select case when bool_or(fim is null) then null else max(fim) end into v_fim
      from public.habits
      where serie_id = h.serie_id and user_id = h.user_id
        and (fim is null or (fim >= p_de and fim >= inicio));

    insert into public.habits (user_id, serie_id, category_id, nome, tipo, dias_semana, meta, inicio, fim)
    values (h.user_id, h.serie_id, (p_novo->>'category_id')::uuid, p_novo->>'nome', p_novo->>'tipo',
      array(select jsonb_array_elements_text(p_novo->'dias_semana')::smallint),
      (p_novo->>'meta')::smallint, p_de, v_fim)
    returning id into v_id;

    -- Só as marcações de p_de em diante passam para a nova versão
    update public.habit_logs l set habit_id = v_id
      from public.habits v
      where l.habit_id = v.id and v.serie_id = h.serie_id and v.user_id = h.user_id and v.id <> v_id
        and l.data >= p_de and l.data >= v.inicio and (v.fim is null or l.data <= v.fim);
  end if;

  -- Encerra na véspera todas as versões que alcançam p_de ou depois
  update public.habits set fim = greatest(inicio, p_de) - 1
    where serie_id = h.serie_id and user_id = h.user_id and id is distinct from v_id
      and (fim is null or fim >= p_de);
end $$;

revoke execute on function public.alterar_habito(uuid, date, jsonb) from public, anon;
grant execute on function public.alterar_habito(uuid, date, jsonb) to authenticated;

commit;
