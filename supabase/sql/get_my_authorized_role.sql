-- Retorna somente o perfil do usuário autenticado.
-- A função não aceita e-mail como parâmetro: a identidade vem de auth.uid()
-- e o e-mail é lido diretamente de auth.users.
create or replace function public.get_my_authorized_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select au.role
  from public.authorized_users as au
  join auth.users as u on u.id = (select auth.uid())
  where au.email = lower(coalesce(u.email, ''))
    and (select auth.uid()) is not null
  limit 1;
$$;

revoke all on function public.get_my_authorized_role() from public, anon, authenticated;
grant execute on function public.get_my_authorized_role() to authenticated;
