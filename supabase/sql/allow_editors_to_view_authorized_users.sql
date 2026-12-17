-- Permite que editores consultem a lista de contas autorizadas.
-- A inclusão, alteração e revogação continuam restritas a administradores.
drop policy if exists "Only admins can view authorized users" on public.authorized_users;
create policy "Admins and editors can view authorized users"
on public.authorized_users
for select
to authenticated
using ((select private.current_user_role()) in ('admin', 'editor'));
