import { supabase } from '../lib/supabase';

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase não está configurado. Confira o arquivo .env.');
  }
  return supabase;
}

function throwIfError({ data, error }) {
  if (error) throw error;
  return data;
}

export async function getFloors() {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_floors').select('*').order('sort_order').order('name'),
  );
}

export async function getMapElements({ floorId, parentId } = {}) {
  const client = requireSupabase();
  let query = client.from('map_elements').select('*');

  if (floorId) query = query.eq('floor_id', floorId);
  if (parentId === null) query = query.is('parent_id', null);
  else if (parentId) query = query.eq('parent_id', parentId);

  return throwIfError(
    await query.order('z_index').order('sort_order').order('name'),
  );
}

export async function getEditHistory({ limit = 50, entityType, entityId } = {}) {
  const client = requireSupabase();
  let query = client
    .from('map_history')
    .select('*')
    .order('revision', { ascending: false })
    .limit(Math.min(Math.max(Number(limit) || 50, 1), 100));

  if (entityType) query = query.eq('entity_type', entityType);
  if (entityId) query = query.eq('entity_id', entityId);

  return throwIfError(await query);
}

export async function createFloor(floor) {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_floors').insert(floor).select().single(),
  );
}

export async function updateFloor(id, changes) {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_floors').update(changes).eq('id', id).select().single(),
  );
}

export async function deleteFloor(id) {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_floors').delete().eq('id', id).select('id').single(),
  );
}

export async function createMapElement(element) {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_elements').insert(element).select().single(),
  );
}

export async function updateMapElement(id, changes) {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_elements').update(changes).eq('id', id).select().single(),
  );
}

export async function deleteMapElement(id) {
  const client = requireSupabase();
  return throwIfError(
    await client.from('map_elements').delete().eq('id', id).select('id').single(),
  );
}
