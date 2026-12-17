-- Protege a configuração-base de fábrica e limita o histórico a 100 registros.
-- O descarte é feito por trigger privado, sem conceder DELETE direto aos editores.

drop policy if exists "Authorized staff can trim map state history" on public.map_state_history;
revoke delete on public.map_state_history from authenticated;

create or replace function private.trim_map_state_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.map_state_history
   where id in (
     select id from public.map_state_history
      order by id desc offset 100
   );
  return null;
end;
$$;

revoke all on function private.trim_map_state_history() from public, anon, authenticated;
drop trigger if exists trim_map_state_history_to_100 on public.map_state_history;
create trigger trim_map_state_history_to_100
after insert on public.map_state_history
for each statement
execute function private.trim_map_state_history();

create or replace function private.protect_map_factory_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.factory_state is distinct from old.factory_state
     and coalesce((select private.current_user_role()), '') <> 'admin' then
    raise exception 'Somente administradores podem alterar a configuração-base de fábrica.';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_map_factory_state() from public, anon, authenticated;
drop trigger if exists protect_map_factory_state on public.map_state;
create trigger protect_map_factory_state
before update of factory_state on public.map_state
for each row
execute function private.protect_map_factory_state();

-- A função de gravação é redefinida sem DELETE direto no histórico.
-- A trigger privada acima faz o corte após cada inserção.
create or replace function public.ifm_save_site_state(
  p_state jsonb,
  p_description text default null,
  p_action text default 'update'
)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  v_before jsonb;
  v_revision bigint;
  v_changed_sections text[];
  v_rooms jsonb := '{}'::jsonb;
  v_popups jsonb := '{}'::jsonb;
  v_old_rooms jsonb;
  v_new_rooms jsonb;
  v_old_deleted jsonb;
  v_new_deleted jsonb;
  v_old_elements jsonb;
  v_new_elements jsonb;
  v_item record;
  v_room_before jsonb;
  v_description text;
begin
  if (select auth.uid()) is null
     or coalesce((select private.current_user_role()), '') not in ('admin','editor') then
    raise exception 'Apenas contas autorizadas podem salvar alterações no mapa.';
  end if;
  if jsonb_typeof(p_state) <> 'object' then
    raise exception 'O estado do mapa precisa ser um objeto JSON.';
  end if;
  if p_action not in ('update','restore','factory_reset') then
    raise exception 'Ação de histórico inválida.';
  end if;

  select state, revision into v_before, v_revision
    from public.map_state where id = 1 for update;
  if not found then
    raise exception 'O registro principal do mapa não foi inicializado.';
  end if;

  select array_agg(k order by k) into v_changed_sections
    from (
      select key as k from jsonb_each(coalesce(v_before, '{}'::jsonb))
      union select key as k from jsonb_each(p_state)
    ) as keys
   where (v_before -> k) is distinct from (p_state -> k);
  if coalesce(array_length(v_changed_sections, 1), 0) = 0 then
    return v_revision;
  end if;

  v_old_rooms := coalesce(v_before -> 'ifm-admin-room-overrides', '{}'::jsonb);
  v_new_rooms := coalesce(p_state -> 'ifm-admin-room-overrides', '{}'::jsonb);
  for v_item in select key, value from jsonb_each(v_new_rooms) loop
    if coalesce((v_item.value ->> '_deleted')::boolean, false)
       and not coalesce((v_old_rooms -> v_item.key ->> '_deleted')::boolean, false) then
      v_room_before := v_old_rooms -> v_item.key;
      v_rooms := v_rooms || jsonb_build_object(v_item.key, jsonb_build_object('before', v_room_before));
    end if;
  end loop;

  v_old_deleted := coalesce(v_before -> 'ifm-admin-popup-deleted', '{}'::jsonb);
  v_new_deleted := coalesce(p_state -> 'ifm-admin-popup-deleted', '{}'::jsonb);
  for v_item in select key, value from jsonb_each(v_new_deleted) where value = 'true'::jsonb loop
    if coalesce(v_old_deleted -> v_item.key, 'false'::jsonb) <> 'true'::jsonb then
      v_popups := v_popups || jsonb_build_object(v_item.key, jsonb_build_object('kind','original'));
    end if;
  end loop;

  v_old_elements := coalesce(v_before -> 'ifm-admin-map-elements', '{}'::jsonb);
  v_new_elements := coalesce(p_state -> 'ifm-admin-map-elements', '{}'::jsonb);
  for v_item in
    select old_item.value
      from jsonb_array_elements(coalesce(v_old_elements -> 'popup', '[]'::jsonb)) as old_item(value)
     where old_item.value ? 'id'
       and not exists (
         select 1
           from jsonb_array_elements(coalesce(v_new_elements -> 'popup', '[]'::jsonb)) as new_item(value)
          where new_item.value ->> 'id' = old_item.value ->> 'id'
            and coalesce((new_item.value ->> '_deleted')::boolean, false) = false
       )
  loop
    if not (v_popups ? (v_item.value ->> 'id')) then
      v_popups := v_popups || jsonb_build_object(v_item.value ->> 'id', jsonb_build_object('kind','custom','popup',v_item.value));
    end if;
  end loop;

  v_description := coalesce(nullif(btrim(p_description), ''), case
    when v_rooms <> '{}'::jsonb and v_popups <> '{}'::jsonb then 'Exclusão de salas e pop-ups'
    when v_rooms <> '{}'::jsonb then 'Exclusão de sala'
    when v_popups <> '{}'::jsonb then 'Exclusão de pop-up'
    when p_action = 'factory_reset' then 'Restauração das configurações de fábrica'
    when p_action = 'restore' then 'Restauração pelo histórico'
    else 'Atualização do mapa'
  end);

  v_revision := v_revision + 1;
  update public.map_state
     set state = p_state, revision = v_revision, updated_at = now(), updated_by = (select auth.uid())
   where id = 1;

  insert into public.map_state_history (
    revision, action, description, changed_sections,
    before_state, after_state, recoverable_rooms, recoverable_popups,
    details, actor_id, actor_email
  ) values (
    v_revision, p_action, v_description, coalesce(v_changed_sections, '{}'),
    v_before, p_state, v_rooms, v_popups,
    jsonb_build_object('deleted_rooms',v_rooms,'deleted_popups',v_popups),
    (select auth.uid()), lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );
  return v_revision;
end;
$$;

revoke all on function public.ifm_save_site_state(jsonb,text,text) from public, anon;
grant execute on function public.ifm_save_site_state(jsonb,text,text) to authenticated;
