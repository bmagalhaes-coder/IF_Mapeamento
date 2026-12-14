import { supabase } from '../lib/supabase';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase não está configurado.');
  }

  return supabase;
}

function throwIfError({ data, error }) {
  if (error) throw error;
  return data;
}

function normalizeEmail(email) {
  const normalized = String(email ?? '').trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Informe um endereço de e-mail válido.');
  }

  return normalized;
}

function validateRole(role) {
  if (!['admin', 'editor'].includes(role)) {
    throw new Error('Perfil inválido.');
  }

  return role;
}

async function getCurrentEmail() {
  const { data, error } = await requireSupabase().auth.getUser();

  if (error) throw error;

  return normalizeEmail(data.user?.email);
}

async function preventSelfManagement(email) {
  const currentEmail = await getCurrentEmail();

  if (normalizeEmail(email) === currentEmail) {
    throw new Error('Você não pode alterar ou revogar sua própria conta.');
  }
}

export async function getAuthorizedUsers() {
  return throwIfError(
    await requireSupabase()
      .from('authorized_users')
      .select('email, role, added_by, created_at')
      .order('email'),
  );
}

export async function addAuthorizedUser(email, role = 'editor') {
  const client = requireSupabase();
  const normalizedEmail = normalizeEmail(email);
  const { data: userData, error: userError } = await client.auth.getUser();

  if (userError) throw userError;

  return throwIfError(
    await client
      .from('authorized_users')
      .insert({
        email: normalizedEmail,
        role: validateRole(role),
        added_by: userData.user.id,
      })
      .select('email, role, added_by, created_at')
      .single(),
  );
}

export async function updateAuthorizedUserRole(email, role) {
  await preventSelfManagement(email);

  return throwIfError(
    await requireSupabase()
      .from('authorized_users')
      .update({ role: validateRole(role) })
      .eq('email', normalizeEmail(email))
      .select('email, role, added_by, created_at')
      .single(),
  );
}

export async function removeAuthorizedUser(email) {
  await preventSelfManagement(email);

  return throwIfError(
    await requireSupabase()
      .from('authorized_users')
      .delete()
      .eq('email', normalizeEmail(email))
      .select('email')
      .single(),
  );
}
