/* Sincronização do mapa legado com o projeto Supabase do IF Mapeamento React.
 * O estado público fica em public.map_state; o histórico guarda no máximo
 * 100 revisões em public.map_state_history.
 */
(function () {
  'use strict';

  const cfg = window.IFM_SUPABASE_CONFIG || {};
  const pronto = Boolean(cfg.url && cfg.anonKey);
  const KEYS = [
    'ifm-admin-room-overrides',
    'ifm-admin-map-elements',
    'ifm-admin-popup-scales',
    'ifm-admin-popup-triggers',
    'ifm-admin-popup-deleted'
  ];
  const PADRAO = {
    'ifm-admin-room-overrides': {},
    'ifm-admin-map-elements': { corredor: [], parede: [], popup: [] },
    'ifm-admin-popup-scales': {},
    'ifm-admin-popup-triggers': {},
    'ifm-admin-popup-deleted': {}
  };

  window.IFM_SUPABASE_READY = false;
  window.IFM_SUPABASE_CLIENT = null;
  window.IFM_AUTH_USER = null;
  window.IFM_AUTH_ROLE = null;
  window.IFM_SYNC_STATUS = pronto ? 'connecting' : 'not-configured';

  let carregandoEstado = false;
  let realtimeIniciado = false;
  let gravacaoPendente = null;

  function aviso(msg) {
    window.dispatchEvent(new CustomEvent('ifm:notice', { detail: msg }));
  }

  // Os identificadores dos pop-ups são IDs sem relação com arquivos.
  // Converte caminhos antigos usados como IDs nos primeiros dados do mapa.
  const POPUP_IDS_LEGADOS = {
    'imagens/biblioteca.png': 'biblioteca',
    'imagens/quadra.png': 'quadra',
    'imagens/cineteatro.png': 'cineteatro',
    'imagens/hall.png': 'hall',
    'imagens/cantina.png': 'cantina',
    'imagens/refeitorio.png': 'refeitorio',
    'imagens/blocoAeB.png': 'blocoAeB',
    'imagens/blocoCeD.png': 'blocoCeD'
  };
  const idPopupCanonico = (id) => POPUP_IDS_LEGADOS[String(id || '')] || String(id || '');
  function normalizarIdsPopups(estado) {
    const state = JSON.parse(JSON.stringify(estado || {}));
    const elementsKey = 'ifm-admin-map-elements';
    const elements = state[elementsKey] || {};
    ['corredor', 'parede'].forEach((tipo) => {
      (Array.isArray(elements[tipo]) ? elements[tipo] : []).forEach((item) => {
        if (item && item.popup) item.popup = idPopupCanonico(item.popup);
      });
    });
    (Array.isArray(elements.popup) ? elements.popup : []).forEach((item) => {
      if (item && item.id) item.id = idPopupCanonico(item.id);
    });
    state[elementsKey] = elements;

    const rooms = state['ifm-admin-room-overrides'] || {};
    Object.values(rooms).forEach((room) => {
      Object.values(room && room.posicoes || {}).forEach((positions) => {
        (Array.isArray(positions) ? positions : []).forEach((position) => {
          if (position && position.popup) position.popup = idPopupCanonico(position.popup);
        });
      });
    });
    state['ifm-admin-room-overrides'] = rooms;

    ['ifm-admin-popup-scales', 'ifm-admin-popup-triggers', 'ifm-admin-popup-deleted'].forEach((key) => {
      const source = state[key] || {};
      const normalized = {};
      Object.entries(source).forEach(([id, value]) => {
        normalized[idPopupCanonico(id)] = value;
      });
      state[key] = normalized;
    });
    return state;
  }

  function lerEstadoLocal() {
    const state = {};
    KEYS.forEach((key) => {
      try {
        state[key] = JSON.parse(localStorage.getItem(key) || 'null') ?? PADRAO[key];
      } catch (_) {
        state[key] = PADRAO[key];
      }
    });
    return normalizarIdsPopups(state);
  }

  function aplicarEstado(state) {
    state = normalizarIdsPopups(state);
    carregandoEstado = true;
    try {
      KEYS.forEach((key) => {
        const value = Object.prototype.hasOwnProperty.call(state || {}, key)
          ? state[key]
          : PADRAO[key];
        localStorage.setItem(key, JSON.stringify(value));
      });
    } finally {
      carregandoEstado = false;
    }
  }

  async function obterEstadoRemoto() {
    const { data, error } = await window.IFM_SUPABASE_CLIENT
      .from('map_state')
      .select('state,revision')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function existemAlteracoesLocais(state) {
    const rooms = state['ifm-admin-room-overrides'] || {};
    const elements = state['ifm-admin-map-elements'] || {};
    const scales = state['ifm-admin-popup-scales'] || {};
    const triggers = state['ifm-admin-popup-triggers'] || {};
    const deleted = state['ifm-admin-popup-deleted'] || {};
    return Object.keys(rooms).length > 0
      || ['corredor', 'parede', 'popup'].some((key) => Array.isArray(elements[key]) && elements[key].length > 0)
      || Object.keys(scales).length > 0
      || Object.keys(triggers).length > 0
      || Object.keys(deleted).length > 0;
  }

  async function carregarEstadoInicial() {
    try {
      const data = await obterEstadoRemoto();
      let mudou = false;
      if (data && data.state) {
        const estadoLocal = lerEstadoLocal();
        const haDadosLocais = existemAlteracoesLocais(estadoLocal);
        const primeiraSincronizacao = Number(data.revision || 0) === 0;

        // O banco novo começa com a configuração-base vazia. Se o navegador
        // já tinha alterações anteriores, preserva-as e deixa o administrador
        // fazer a primeira importação em vez de apagá-las silenciosamente.
        if (primeiraSincronizacao && haDadosLocais) {
          window.IFM_PENDING_LOCAL_STATE = estadoLocal;
          if (window.IFM_AUTH_ROLE === 'admin' && window.IFM_AUTH_USER) {
            await gravarEstado(
              estadoLocal,
              'Importação inicial das alterações locais para o Supabase',
              'update'
            );
            const importado = await obterEstadoRemoto();
            KEYS.forEach((key) => {
              const remoto = JSON.stringify(importado.state[key] ?? PADRAO[key]);
              if (localStorage.getItem(key) !== remoto) mudou = true;
            });
            aplicarEstado(importado.state);
            window.IFM_PENDING_LOCAL_STATE = null;
          } else {
            window.IFM_SYNC_STATUS = 'pending-initial-import';
            window.dispatchEvent(new CustomEvent('ifm:state-loaded'));
            aviso('Há alterações antigas salvas neste navegador. Elas foram preservadas; entre com uma conta administradora para fazer a primeira importação ao Supabase.');
            iniciarRealtime();
            return;
          }
        } else {
          KEYS.forEach((key) => {
            const remoto = JSON.stringify(data.state[key] ?? PADRAO[key]);
            if (localStorage.getItem(key) !== remoto) mudou = true;
          });
          aplicarEstado(data.state);
          window.IFM_PENDING_LOCAL_STATE = null;
        }
      }
      window.IFM_SYNC_STATUS = 'online';
      window.dispatchEvent(new CustomEvent('ifm:state-loaded'));
      iniciarRealtime();
      if (mudou) location.reload();
    } catch (error) {
      console.error('[IFM] Não foi possível carregar o estado compartilhado:', error);
      window.IFM_SYNC_STATUS = 'error';
      aviso('Não foi possível carregar os dados compartilhados do Supabase. O mapa está usando os dados locais; evite editar até restabelecer a conexão.');
    }
  }

  async function gravarEstado(state, description, action) {
    state = normalizarIdsPopups(state);
    const client = window.IFM_SUPABASE_CLIENT;
    if (!client || !window.IFM_AUTH_USER || !['admin', 'editor'].includes(window.IFM_AUTH_ROLE)) {
      throw new Error('Entre com uma conta autorizada antes de sincronizar.');
    }
    const { data, error } = await client.rpc('ifm_save_site_state', {
      p_state: state,
      p_description: description || 'Atualização do mapa',
      p_action: action || 'update'
    });
    if (error) {
      window.IFM_SYNC_STATUS = 'error';
      throw error;
    }
    window.IFM_SYNC_STATUS = 'online';
    return data;
  }

  window.IFM_syncNow = async function () {
    clearTimeout(gravacaoPendente);
    await gravarEstado(lerEstadoLocal(), 'Atualização administrativa do mapa', 'update');
    aviso('Alterações sincronizadas com o Supabase.');
    return true;
  };

  function agendarGravacao() {
    if (!window.IFM_AUTH_USER || !['admin', 'editor'].includes(window.IFM_AUTH_ROLE)) return;
    clearTimeout(gravacaoPendente);
    gravacaoPendente = setTimeout(async () => {
      try {
        await window.IFM_syncNow();
      } catch (error) {
        console.error('[IFM] Falha ao sincronizar:', error);
        aviso('A alteração não foi confirmada no Supabase. Verifique a conexão antes de continuar.');
      }
    }, 450);
  }

  const originalSetItem = Storage.prototype.setItem;
  const originalRemoveItem = Storage.prototype.removeItem;
  Storage.prototype.setItem = function (key, value) {
    originalSetItem.call(this, key, value);
    if (this === localStorage && KEYS.includes(key) && !carregandoEstado) agendarGravacao();
  };
  Storage.prototype.removeItem = function (key) {
    originalRemoveItem.call(this, key);
    if (this === localStorage && KEYS.includes(key) && !carregandoEstado) agendarGravacao();
  };

  function iniciarRealtime() {
    if (realtimeIniciado) return;
    realtimeIniciado = true;
    window.IFM_SUPABASE_CLIENT
      .channel('ifm-map-state')
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'map_state',
        filter: 'id=eq.1'
      }, (payload) => {
        if (!payload.new || !payload.new.state) return;
        aplicarEstado(payload.new.state);
        window.dispatchEvent(new CustomEvent('ifm:remote-update'));
        if (document.visibilityState === 'visible') location.reload();
      })
      .subscribe();
  }

  window.IFM_restoreFactoryState = async function () {
    const client = window.IFM_SUPABASE_CLIENT;
    if (!client || window.IFM_AUTH_ROLE !== 'admin') {
      throw new Error('Somente administradores podem restaurar as configurações de fábrica.');
    }
    const { error } = await client.rpc('ifm_restore_factory_state');
    if (error) throw error;
    const data = await obterEstadoRemoto();
    if (data && data.state) aplicarEstado(data.state);
    return true;
  };

  window.IFM_listSiteHistory = async function (limit) {
    const client = window.IFM_SUPABASE_CLIENT;
    if (!client || !['admin', 'editor'].includes(window.IFM_AUTH_ROLE)) {
      throw new Error('Apenas contas autorizadas podem consultar o histórico.');
    }
    const quantidade = Math.max(1, Math.min(100, Number(limit) || 100));
    const { data, error } = await client
      .from('map_state_history')
      .select('id,revision,action,description,changed_sections,details,recoverable_rooms,recoverable_popups,actor_email,created_at')
      .order('id', { ascending: false })
      .limit(quantidade);
    if (error) throw error;
    return (data || []).map((item) => ({
      ...item,
      changed_at: item.created_at,
      changed_by_email: item.actor_email
    }));
  };

  async function obterHistorico(id) {
    const { data, error } = await window.IFM_SUPABASE_CLIENT
      .from('map_state_history')
      .select('before_state,after_state,recoverable_rooms,recoverable_popups')
      .eq('id', Number(id))
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Este registro já não está no histórico. Apenas as 100 alterações mais recentes podem ser recuperadas.');
    return data;
  }

  async function salvarRestauracao(state, description) {
    await gravarEstado(state, description, 'restore');
    aplicarEstado(state);
    location.reload();
  }

  window.IFM_restoreDeletedRoom = async function (historyId, roomKey) {
    if (!['admin', 'editor'].includes(window.IFM_AUTH_ROLE)) {
      throw new Error('Apenas contas autorizadas podem recuperar salas.');
    }
    const history = await obterHistorico(historyId);
    if (!Object.prototype.hasOwnProperty.call(history.recoverable_rooms || {}, roomKey)) {
      throw new Error('Esta sala não está mais recuperável neste registro.');
    }
    const data = await obterEstadoRemoto();
    const state = Object.assign({}, PADRAO, data?.state || {});
    const rooms = Object.assign({}, state['ifm-admin-room-overrides'] || {});
    const previous = history.before_state?.['ifm-admin-room-overrides']?.[roomKey];
    if (previous && !previous._deleted) rooms[roomKey] = previous;
    else delete rooms[roomKey];
    state['ifm-admin-room-overrides'] = rooms;
    await salvarRestauracao(state, 'Restauração da sala ' + roomKey);
    return true;
  };

  window.IFM_restoreDeletedPopup = async function (historyId, popupId) {
    const popupIdOriginal = String(popupId || '');
    popupId = idPopupCanonico(popupIdOriginal);
    if (!['admin', 'editor'].includes(window.IFM_AUTH_ROLE)) {
      throw new Error('Apenas contas autorizadas podem recuperar pop-ups.');
    }
    const history = await obterHistorico(historyId);
    const popupIdHistorico = Object.keys(history.recoverable_popups || {}).find((id) => idPopupCanonico(id) === popupId);
    if (!popupIdHistorico) {
      throw new Error('Este pop-up não está mais recuperável neste registro.');
    }
    const data = await obterEstadoRemoto();
    const state = normalizarIdsPopups(Object.assign({}, PADRAO, data?.state || {}));
    const before = normalizarIdsPopups(Object.assign({}, PADRAO, history.before_state || {}));
    const after = normalizarIdsPopups(Object.assign({}, PADRAO, history.after_state || {}));
    const elements = JSON.parse(JSON.stringify(state['ifm-admin-map-elements'] || PADRAO['ifm-admin-map-elements']));
    const beforeElements = before['ifm-admin-map-elements'];
    const afterElements = after['ifm-admin-map-elements'];

    ['corredor', 'parede'].forEach((type) => {
      const existing = Array.isArray(elements[type]) ? elements[type] : [];
      const prior = (beforeElements[type] || []).filter((item) => item?.popup === popupId);
      const removed = prior.filter((item) => !(afterElements[type] || []).some((candidate) => candidate?.id === item.id));
      const ids = new Set(existing.map((item) => item?.id).filter(Boolean));
      elements[type] = existing.concat(removed.filter((item) => !item.id || !ids.has(item.id)));
    });

    const popup = (beforeElements.popup || []).find((item) => item?.id === popupId);
    if (popup && !(elements.popup || []).some((item) => item?.id === popupId)) {
      elements.popup = (elements.popup || []).concat([popup]);
    }
    state['ifm-admin-map-elements'] = elements;

    const deleted = Object.assign({}, state['ifm-admin-popup-deleted'] || {});
    delete deleted[popupId];
    state['ifm-admin-popup-deleted'] = deleted;

    ['ifm-admin-popup-scales', 'ifm-admin-popup-triggers'].forEach((key) => {
      const values = Object.assign({}, state[key] || {});
      const previous = before[key] || {};
      if (Object.prototype.hasOwnProperty.call(previous, popupId)) values[popupId] = previous[popupId];
      else delete values[popupId];
      state[key] = values;
    });

    const beforeRooms = before['ifm-admin-room-overrides'] || {};
    const afterRooms = after['ifm-admin-room-overrides'] || {};
    const rooms = Object.assign({}, state['ifm-admin-room-overrides'] || {});
    Object.keys(history.recoverable_rooms || {}).forEach((roomKey) => {
      const previousRoom = beforeRooms[roomKey];
      if (previousRoom && !previousRoom._deleted) rooms[roomKey] = previousRoom;
      else delete rooms[roomKey];
    });
    Object.entries(beforeRooms).forEach(([key, previousRoom]) => {
      if (!previousRoom || previousRoom._deleted || !rooms[key] || rooms[key]._deleted) return;
      const room = JSON.parse(JSON.stringify(rooms[key]));
      room.posicoes = Object.assign({}, room.posicoes || {});
      Object.entries(previousRoom.posicoes || {}).forEach(([category, positions]) => {
        const prior = (positions || []).filter((item) => item?.popup === popupId);
        const removed = prior.filter((item) => !(afterRooms[key]?.posicoes?.[category] || []).some((candidate) => JSON.stringify(candidate) === JSON.stringify(item)));
        const existing = Array.isArray(room.posicoes[category]) ? room.posicoes[category] : [];
        removed.forEach((item) => {
          if (!existing.some((candidate) => JSON.stringify(candidate) === JSON.stringify(item))) existing.push(item);
        });
        room.posicoes[category] = existing;
      });
      rooms[key] = room;
    });
    state['ifm-admin-room-overrides'] = rooms;

    await salvarRestauracao(state, 'Restauração do pop-up ' + popupId + ' e de seus elementos internos');
    return true;
  };

  window.IFM_addAuthorizedEmail = async function (email, role) {
    const client = window.IFM_SUPABASE_CLIENT;
    if (!client || window.IFM_AUTH_ROLE !== 'admin') throw new Error('Apenas administradores podem autorizar e-mails.');
    const normalized = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new Error('Informe um e-mail válido.');
    const { error } = await client.from('authorized_users').insert({
      email: normalized,
      role: role || 'editor',
      added_by: window.IFM_AUTH_USER.id
    });
    if (error) throw error;
  };

  window.IFM_listAuthorizedEmails = async function () {
    if (!window.IFM_SUPABASE_CLIENT || window.IFM_AUTH_ROLE !== 'admin') {
      throw new Error('Acesso restrito aos administradores.');
    }
    const { data, error } = await window.IFM_SUPABASE_CLIENT
      .from('authorized_users')
      .select('email,role,created_at')
      .order('created_at');
    if (error) throw error;
    return data || [];
  };

  window.IFM_removeAuthorizedEmail = async function (email) {
    if (!window.IFM_SUPABASE_CLIENT || window.IFM_AUTH_ROLE !== 'admin') {
      throw new Error('Acesso restrito aos administradores.');
    }
    const { error } = await window.IFM_SUPABASE_CLIENT
      .from('authorized_users')
      .delete()
      .eq('email', String(email).trim().toLowerCase());
    if (error) throw error;
  };

  function configurarCliente() {
    if (!pronto || !window.supabase || !window.supabase.createClient) {
      window.IFM_SYNC_STATUS = 'not-configured';
      return;
    }

    const client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    window.IFM_SUPABASE_CLIENT = client;
    window.IFM_SUPABASE_READY = true;
    window.IFM_SYNC_STATUS = 'ready';

    function atualizarSessao(session) {
      window.IFM_AUTH_USER = session?.user || null;
      if (!window.IFM_AUTH_USER) {
        window.IFM_AUTH_ROLE = null;
        window.dispatchEvent(new CustomEvent('ifm:auth-change'));
        return;
      }
      window.dispatchEvent(new CustomEvent('ifm:auth-change'));
    }

    client.auth.onAuthStateChange((_event, session) => atualizarSessao(session));
    client.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      atualizarSessao(data?.session || null);
    }).catch((error) => {
      console.error('[IFM] Não foi possível recuperar a sessão:', error);
      atualizarSessao(null);
    });

    carregarEstadoInicial();
  }

  let verificacaoAutorizacao = 0;
  window.addEventListener('ifm:auth-change', async () => {
    const user = window.IFM_AUTH_USER;
    const tentativa = ++verificacaoAutorizacao;
    window.IFM_AUTH_ROLE = null;
    if (!user || !window.IFM_SUPABASE_CLIENT) return;

    const { data, error } = await window.IFM_SUPABASE_CLIENT.rpc('get_my_authorized_role');
    if (tentativa !== verificacaoAutorizacao || !window.IFM_AUTH_USER || window.IFM_AUTH_USER.id !== user.id) return;
    if (error) {
      console.error('[IFM] Erro ao verificar autorização:', error);
      aviso('Não foi possível verificar sua autorização no Supabase.');
      return;
    }
    if (!['admin', 'editor'].includes(data)) {
      await window.IFM_SUPABASE_CLIENT.auth.signOut();
      window.IFM_AUTH_USER = null;
      window.IFM_AUTH_ROLE = null;
      aviso('Este e-mail não está autorizado a acessar a área administrativa.');
      return;
    }
    window.IFM_AUTH_ROLE = data;
    await carregarEstadoInicial();
    if (tentativa !== verificacaoAutorizacao) return;
    window.dispatchEvent(new CustomEvent('ifm:authorized'));
  });

  window.addEventListener('DOMContentLoaded', configurarCliente);
})();
