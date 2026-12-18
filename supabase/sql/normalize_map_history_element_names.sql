-- Padroniza os nomes exibidos no histórico sem alterar os identificadores
-- internos antigos usados pelas rotinas de restauração dos pop-ups.
create or replace function private.normalize_map_history_description()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_popup record;
  v_match text[];
  v_identifier text;
  v_key text;
  v_name text;
begin
  new.description := coalesce(new.description, '');

  new.description := regexp_replace(
    new.description,
    '^\s*Exclusão de parede\s*:\s*',
    'Exclusão da parede ',
    'i'
  );

  new.description := regexp_replace(
    new.description,
    '^\s*Exclusão de corredor\s*:\s*',
    'Exclusão do corredor ',
    'i'
  );

  for v_popup in
    select key, value
    from jsonb_each(
      case
        when jsonb_typeof(new.recoverable_popups) = 'object' then new.recoverable_popups
        else '{}'::jsonb
      end
    )
  loop
    v_name := nullif(btrim(v_popup.value #>> '{popup,nome}'), '');

    if v_name is null then
      v_identifier := regexp_replace(v_popup.key, '^.*/', '');
      v_identifier := regexp_replace(v_identifier, '\.(png|jpe?g|webp|svg)$', '', 'i');
      v_key := regexp_replace(lower(v_identifier), '[^a-z0-9]', '', 'g');

      v_name := case v_key
        when 'biblioteca' then 'Biblioteca'
        when 'quadra' then 'Quadra e piscina'
        when 'cineteatro' then 'Cine Teatro'
        when 'hall' then 'Hall'
        when 'cantina' then 'Cantina'
        when 'refeitorio' then 'Refeitório'
        when 'blockoaeb' then 'Bloco A e B'
        when 'blockoced' then 'Bloco C e D'
        else initcap(replace(replace(v_identifier, '_', ' '), '-', ' '))
      end;
    end if;

    new.description := replace(new.description, v_popup.key, v_name);
  end loop;

  for v_match in
    select regexp_matches(
      new.description,
      '(?:imagens?|images?)/[^[:space:],;)]*\.(?:png|jpe?g|webp|svg)',
      'gi'
    )
  loop
    v_identifier := regexp_replace(v_match[1], '^.*/', '');
    v_identifier := regexp_replace(v_identifier, '\.(png|jpe?g|webp|svg)$', '', 'i');
    v_key := regexp_replace(lower(v_identifier), '[^a-z0-9]', '', 'g');

    v_name := case v_key
      when 'biblioteca' then 'Biblioteca'
      when 'quadra' then 'Quadra e piscina'
      when 'cineteatro' then 'Cine Teatro'
      when 'hall' then 'Hall'
      when 'cantina' then 'Cantina'
      when 'refeitorio' then 'Refeitório'
      when 'blockoaeb' then 'Bloco A e B'
      when 'blockoced' then 'Bloco C e D'
      else initcap(replace(replace(v_identifier, '_', ' '), '-', ' '))
    end;

    new.description := replace(new.description, v_match[1], v_name);
  end loop;

  return new;
end;
$$;

revoke all on function private.normalize_map_history_description() from public, anon, authenticated;

drop trigger if exists normalize_map_history_description on public.map_state_history;
create trigger normalize_map_history_description
before insert or update of description, recoverable_popups
on public.map_state_history
for each row
execute function private.normalize_map_history_description();

-- Reprocessa os registros existentes usando a mesma regra aplicada aos novos.
update public.map_state_history
set description = description
where description is not null;
