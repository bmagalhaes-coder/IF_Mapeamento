import { supabase } from '../lib/supabase';

export const MAP_STATE_KEYS = [
  'ifm-admin-room-overrides',
  'ifm-admin-map-elements',
  'ifm-admin-popup-scales',
  'ifm-admin-popup-triggers',
  'ifm-admin-popup-deleted',
];

export const MAP_FACTORY_STATE = {
  'ifm-admin-room-overrides': {},
  'ifm-admin-map-elements': { corredor: [], parede: [], popup: [] },
  'ifm-admin-popup-scales': {},
  'ifm-admin-popup-triggers': {},
  'ifm-admin-popup-deleted': {},
};

function requireClient() {
  if (!supabase) throw new Error('A conexão com o Supabase não está configurada.');
  return supabase;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function defaults(state = {}) {
  return Object.fromEntries(MAP_STATE_KEYS.map((key) => [
    key,
    state[key] ?? clone(MAP_FACTORY_STATE[key]),
  ]));
}

export async function getMapState() {
  const client = requireClient();
  const { data, error } = await client
    .from('map_state')
    .select('state, factory_state, revision')
    .eq('id', 1)
    .single();
  if (error) throw error;
  return data;
}

export function applyMapStateToLocalStorage(state) {
  const normalized = defaults(state);
  MAP_STATE_KEYS.forEach((key) => {
    window.localStorage.setItem(key, JSON.stringify(normalized[key]));
  });

  const frame = document.getElementById('legacy-site-frame');
  if (frame?.contentWindow) {
    MAP_STATE_KEYS.forEach((key) => {
      frame.contentWindow.dispatchEvent(
        new frame.contentWindow.StorageEvent('storage', { key }),
      );
    });
    frame.contentWindow.dispatchEvent(
      new frame.contentWindow.Event('ifm:dynamic-popups-updated'),
    );
    frame.contentWindow.dispatchEvent(
      new frame.contentWindow.Event('ifm:popup-triggers-updated'),
    );
  }
  return normalized;
}

export function readMapStateFromLocalStorage() {
  const state = {};
  MAP_STATE_KEYS.forEach((key) => {
    try {
      const value = window.localStorage.getItem(key);
      state[key] = value === null
        ? clone(MAP_FACTORY_STATE[key])
        : JSON.parse(value);
    } catch {
      state[key] = clone(MAP_FACTORY_STATE[key]);
    }
  });
  return state;
}

export async function saveMapState(state, description = 'Atualização do mapa', action = 'update') {
  const client = requireClient();
  const normalized = defaults(state);
  const { data, error } = await client.rpc('ifm_save_site_state', {
    p_state: normalized,
    p_description: description,
    p_action: action,
  });

  if (error) {
    // Não deixa uma edição que falhou no banco parecer uma alteração salva.
    try {
      const remote = await getMapState();
      applyMapStateToLocalStorage(remote.state);
    } catch { /* Mantém o erro original se a própria leitura também falhar. */ }
    throw error;
  }

  return data;
}

export async function saveCurrentMapState(description = 'Atualização do mapa') {
  return saveMapState(readMapStateFromLocalStorage(), description, 'update');
}

export async function getMapHistoryDetails(historyId) {
  const client = requireClient();
  const { data, error } = await client
    .from('map_state_history')
    .select('id,before_state,after_state')
    .eq('id', historyId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Os detalhes desta revisão não estão mais disponíveis.');
  return data;
}

export async function listMapHistory(limit = 100) {
  const client = requireClient();
  const quantidade = Math.min(100, Math.max(1, Number(limit) || 100));
  const { data, error } = await client
    .from('map_state_history')
    .select('id,revision,action,description,changed_sections,recoverable_rooms,recoverable_popups,details,actor_email,created_at')
    .order('id', { ascending: false })
    .limit(quantidade);
  if (error) throw error;
  return data || [];
}

async function getHistoryItem(historyId) {
  const client = requireClient();
  const { data, error } = await client
    .from('map_state_history')
    .select('id,before_state,after_state,recoverable_rooms,recoverable_popups')
    .eq('id', historyId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Este registro não está mais disponível no histórico. Os registros antigos são descartados depois do limite de 100.');
  return data;
}

function popupPositions(state, popupId) {
  const rooms = state['ifm-admin-room-overrides'] || {};
  const result = [];
  Object.entries(rooms).forEach(([roomKey, room]) => {
    if (!room || room._deleted) return;
    Object.entries(room.posicoes || {}).forEach(([category, positions]) => {
      (positions || []).forEach((position) => {
        if (position?.popup === popupId) {
          result.push({ roomKey, category, position: clone(position) });
        }
      });
    });
  });
  return result;
}

export async function restoreDeletedRoom(historyId, roomKey) {
  const history = await getHistoryItem(historyId);
  if (!Object.prototype.hasOwnProperty.call(history.recoverable_rooms || {}, roomKey)) {
    throw new Error('Esta sala não está mais recuperável neste registro.');
  }

  const current = defaults((await getMapState()).state);
  const beforeRooms = history.before_state?.['ifm-admin-room-overrides'] || {};
  const previous = beforeRooms[roomKey];

  current['ifm-admin-room-overrides'] = { ...current['ifm-admin-room-overrides'] };
  if (previous && !previous._deleted) {
    current['ifm-admin-room-overrides'][roomKey] = clone(previous);
  } else {
    delete current['ifm-admin-room-overrides'][roomKey];
  }

  await saveMapState(current, `Restauração da sala ${roomKey}`, 'restore');
  applyMapStateToLocalStorage(current);
  document.getElementById('legacy-site-frame')?.contentWindow?.location.reload();
  return true;
}

export async function restoreDeletedPopup(historyId, popupId) {
  const history = await getHistoryItem(historyId);
  if (!Object.prototype.hasOwnProperty.call(history.recoverable_popups || {}, popupId)) {
    throw new Error('Este pop-up não está mais recuperável neste registro.');
  }

  const before = defaults(history.before_state || {});
  const after = defaults(history.after_state || {});
  const current = defaults((await getMapState()).state);

  const beforeElements = before['ifm-admin-map-elements'];
  const afterElements = after['ifm-admin-map-elements'];
  const currentElements = clone(current['ifm-admin-map-elements']);

  ['corredor', 'parede'].forEach((type) => {
    const existing = Array.isArray(currentElements[type]) ? currentElements[type] : [];
    const prior = (beforeElements[type] || []).filter((item) => item?.popup === popupId);
    const removedByThisDeletion = prior.filter((item) =>
      !(afterElements[type] || []).some((candidate) => candidate?.id === item.id),
    );
    const ids = new Set(existing.map((item) => item?.id).filter(Boolean));
    currentElements[type] = [
      ...existing,
      ...removedByThisDeletion.filter((item) => !item.id || !ids.has(item.id)),
    ];
  });

  const beforePopup = (beforeElements.popup || []).find((item) => item?.id === popupId);
  if (beforePopup) {
    const popups = Array.isArray(currentElements.popup) ? [...currentElements.popup] : [];
    if (!popups.some((item) => item?.id === popupId)) popups.push(clone(beforePopup));
    currentElements.popup = popups;
  }
  current['ifm-admin-map-elements'] = currentElements;

  const deleted = { ...(current['ifm-admin-popup-deleted'] || {}) };
  delete deleted[popupId];
  current['ifm-admin-popup-deleted'] = deleted;

  ['ifm-admin-popup-scales', 'ifm-admin-popup-triggers'].forEach((key) => {
    const currentValues = { ...(current[key] || {}) };
    const previousValues = before[key] || {};
    if (Object.prototype.hasOwnProperty.call(previousValues, popupId)) {
      currentValues[popupId] = clone(previousValues[popupId]);
    } else {
      delete currentValues[popupId];
    }
    current[key] = currentValues;
  });

  const beforeRooms = before['ifm-admin-room-overrides'] || {};
  const afterRooms = after['ifm-admin-room-overrides'] || {};
  const currentRooms = { ...(current['ifm-admin-room-overrides'] || {}) };

  // Se o pop-up foi a única localização de uma sala, a exclusão em cascata
  // também cria um marcador de sala removida. Recuperar o pop-up deve retirar
  // esses marcadores e devolver os cadastros completos do snapshot anterior.
  Object.keys(history.recoverable_rooms || {}).forEach((roomKey) => {
    const previousRoom = beforeRooms[roomKey];
    if (previousRoom && !previousRoom._deleted) currentRooms[roomKey] = clone(previousRoom);
    else delete currentRooms[roomKey];
  });

  Object.entries(beforeRooms).forEach(([key, previousRoom]) => {
    if (!previousRoom || previousRoom._deleted) return;
    const currentRoom = currentRooms[key];
    if (!currentRoom || currentRoom._deleted) return;

    const nextRoom = clone(currentRoom);
    nextRoom.posicoes = { ...(nextRoom.posicoes || {}) };
    Object.entries(previousRoom.posicoes || {}).forEach(([category, positions]) => {
      const priorPopupPositions = (positions || []).filter((item) => item?.popup === popupId);
      if (!priorPopupPositions.length) return;

      const afterPositions = (afterRooms[key]?.posicoes?.[category] || []);
      const removedByDeletion = priorPopupPositions.filter((item) =>
        !afterPositions.some((candidate) => JSON.stringify(candidate) === JSON.stringify(item)),
      );
      const existing = Array.isArray(nextRoom.posicoes[category])
        ? [...nextRoom.posicoes[category]]
        : [];
      removedByDeletion.forEach((item) => {
        if (!existing.some((candidate) => JSON.stringify(candidate) === JSON.stringify(item))) {
          existing.push(clone(item));
        }
      });
      nextRoom.posicoes[category] = existing;
    });
    currentRooms[key] = nextRoom;
  });
  current['ifm-admin-room-overrides'] = currentRooms;

  await saveMapState(current, `Restauração do pop-up ${popupId} e de seus elementos internos`, 'restore');
  applyMapStateToLocalStorage(current);
  document.getElementById('legacy-site-frame')?.contentWindow?.location.reload();
  return true;
}

export async function restoreFactoryState() {
  const client = requireClient();
  const { error } = await client.rpc('ifm_restore_factory_state');
  if (error) throw error;
  const data = await getMapState();
  const normalized = applyMapStateToLocalStorage(data.state);
  document.getElementById('legacy-site-frame')?.contentWindow?.location.reload();
  return normalized;
}
