import { useEffect, useState } from 'react';
import {
  listMapHistory,
  getMapHistoryDetails,
  restoreDeletedPopup,
  restoreDeletedRoom,
} from '../../services/siteStateService';

function formatarData(value) {
  if (!value) return 'Data não informada';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data não informada';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}

function rotuloAcao(action) {
  if (action === 'factory_reset') return 'Restauração de fábrica';
  if (action === 'restore') return 'Restauração pelo histórico';
  return 'Alteração do mapa';
}

const ROTULOS_SECOES = {
  'ifm-admin-room-overrides': 'Dados e posições das salas',
  'ifm-admin-map-elements': 'Corredores, paredes e pop-ups',
  'ifm-admin-popup-scales': 'Tamanho das janelas dos pop-ups',
  'ifm-admin-popup-triggers': 'Botões de abertura dos pop-ups',
  'ifm-admin-popup-deleted': 'Pop-ups removidos',
  rooms: 'Salas', room: 'Sala', corridors: 'Corredores', corridor: 'Corredor',
  walls: 'Paredes', wall: 'Parede', popups: 'Pop-ups', popup: 'Pop-up',
};

const NOMES_POPUPS_LEGADOS = {
  biblioteca: 'Biblioteca',
  quadra: 'Quadra e piscina',
  cineteatro: 'Cine Teatro',
  hall: 'Hall',
  cantina: 'Cantina',
  refeitorio: 'Refeitório',
  blockoaeb: 'Bloco A e B',
  blockoced: 'Bloco C e D',
};

function limparCaminhoExibido(value) {
  const texto = String(value ?? '').trim();
  if (!texto) return '';
  if (/^(?:imagens?|images?)\//i.test(texto) || /\.(?:png|jpe?g|webp|svg)$/i.test(texto)) {
    return nomeLegivel(texto);
  }
  return texto;
}

function rotuloSecao(value) {
  const texto = limparCaminhoExibido(value);
  return ROTULOS_SECOES[texto] || texto.replace(/[_-]+/g, ' ');
}

function listarSecoes(value) {
  if (Array.isArray(value)) return value.map(rotuloSecao).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(rotuloSecao).filter(Boolean);
      if (parsed && typeof parsed === 'object') return Object.keys(parsed).map(rotuloSecao);
    } catch {
      return value.split(/[,;]+/).map(rotuloSecao).filter(Boolean);
    }
  }
  if (value && typeof value === 'object') return Object.keys(value).map(rotuloSecao);
  return [];
}

function resumirDetalhes(value) {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) return value.flatMap((item) => resumirDetalhes(item));
  if (typeof value !== 'object') {
    const texto = limparCaminhoExibido(value);
    return texto ? [texto] : [];
  }
  const ignorar = new Set(['before_state', 'after_state', 'before', 'after', 'state']);
  return Object.entries(value)
    .filter(([key, item]) => !ignorar.has(key) && item != null && item !== '')
    .flatMap(([key, item]) => {
      if (/^exclusão de corredor$/i.test(String(key).trim())) return ['Exclusão do corredor'];
      if (/^exclusão de parede$/i.test(String(key).trim())) return ['Exclusão da parede'];
      const label = rotuloSecao(key);
      if (Array.isArray(item) && item.length === 0) return [];
      if (typeof item === 'object') {
        const nested = resumirDetalhes(item);
        return nested.length ? [`${label}: ${nested.join('; ')}`] : [];
      }
      const texto = limparCaminhoExibido(item);
      return label && texto ? [`${label}: ${texto}`] : [];
    });
}

function nomeLegivel(value) {
  const texto = String(value || '').trim();
  if (!texto) return 'Pop-up sem nome';
  const arquivo = texto.replace(/\\/g, '/').split('/').pop();
  const base = arquivo.replace(/\.(?:png|jpe?g|webp|svg)$/i, '');
  const chave = base.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (NOMES_POPUPS_LEGADOS[chave]) return NOMES_POPUPS_LEGADOS[chave];
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/\b\p{L}/gu, (letra) => letra.toLocaleUpperCase('pt-BR'));
}

function formatarDescricaoHistorico(value, item = {}) {
  let descricao = String(value || '');
  Object.entries(item.recoverable_popups || {}).forEach(([id, registro]) => {
    const nome = registro?.popup?.nome || nomeLegivel(id);
    if (id) descricao = descricao.split(id).join(nome);
  });
  descricao = descricao.replace(/(?:imagens?|images?)\/[^\s,;)]*\.(?:png|jpe?g|webp|svg)/gi, (arquivo) => nomeLegivel(arquivo));
  descricao = descricao.replace(/^\s*Exclusão de parede\s*:\s*/i, 'Exclusão da parede ');
  descricao = descricao.replace(/^\s*Exclusão de corredor\s*:\s*/i, 'Exclusão do corredor ');
  return descricao.trim();
}

const ROTULOS_CAMPOS = {
  'ifm-admin-room-overrides': 'Cadastro e posições das salas',
  'ifm-admin-map-elements': 'Elementos dos mapas',
  'ifm-admin-popup-scales': 'Tamanho das janelas',
  'ifm-admin-popup-triggers': 'Botões de abertura',
  'ifm-admin-popup-deleted': 'Pop-ups desativados',
  nome: 'nome', name: 'nome', titulo: 'título', title: 'título',
  x: 'posição horizontal (X)', y: 'posição vertical (Y)',
  width: 'largura', height: 'altura', rotation: 'rotação',
  popup: 'pop-up', andar: 'andar', floor: 'andar',
  posicoes: 'posições', corredor: 'corredor', parede: 'parede',
  rooms: 'salas', popupId: 'identificador do pop-up',
  color: 'cor', texto: 'texto', label: 'rótulo',
};

function valorLegivel(value) {
  if (value === null) return 'vazio';
  if (typeof value === 'boolean') return value ? 'sim' : 'não';
  if (typeof value === 'string') return limparCaminhoExibido(value) || value;
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value, (_key, nestedValue) => {
        if (typeof nestedValue !== 'string') return nestedValue;
        return limparCaminhoExibido(nestedValue) || nestedValue;
      });
    } catch { return '[dados]'; }
  }
  return String(value);
}

function rotuloCaminho(path) {
  return path.map((part) => {
    const raw = String(part);
    return ROTULOS_CAMPOS[raw] || raw.replace(/[_-]+/g, ' ');
  }).join(' › ');
}

function coletarDiferencas(before, after) {
  const changes = [];
  const walk = (oldValue, newValue, path) => {
    if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return;
    if (oldValue && newValue && typeof oldValue === 'object' && typeof newValue === 'object' &&
        !Array.isArray(oldValue) && !Array.isArray(newValue)) {
      const keys = new Set([...Object.keys(oldValue), ...Object.keys(newValue)]);
      keys.forEach((key) => {
        if (key === '_deleted') return;
        const nextPath = [...path, key];
        if (!(key in oldValue)) {
          changes.push('Adicionado: ' + rotuloCaminho(nextPath) + ' — ' + valorLegivel(newValue[key]) + '.');
        } else if (!(key in newValue)) {
          changes.push('Removido: ' + rotuloCaminho(nextPath) + ' — ' + valorLegivel(oldValue[key]) + '.');
        } else {
          walk(oldValue[key], newValue[key], nextPath);
        }
      });
      return;
    }
    if (Array.isArray(oldValue) && Array.isArray(newValue)) {
      const identity = (entry, index) => entry && typeof entry === 'object'
        ? (entry.id ?? entry.key ?? entry.nome ?? entry.name ?? `item ${index + 1}`)
        : `item ${index + 1}`;
      const oldMap = new Map(oldValue.map((entry, index) => [String(identity(entry, index)), entry]));
      const newMap = new Map(newValue.map((entry, index) => [String(identity(entry, index)), entry]));
      const sameIdentity = oldValue.every((entry, index) => identity(entry, index) !== `item ${index + 1}`) &&
        newValue.every((entry, index) => identity(entry, index) !== `item ${index + 1}`);
      if (!sameIdentity) {
        const length = Math.max(oldValue.length, newValue.length);
        for (let index = 0; index < length; index += 1) {
          if (index >= oldValue.length) changes.push('Adicionado: ' + rotuloCaminho([...path, `item ${index + 1}`]) + ' — ' + valorLegivel(newValue[index]) + '.');
          else if (index >= newValue.length) changes.push('Removido: ' + rotuloCaminho([...path, `item ${index + 1}`]) + ' — ' + valorLegivel(oldValue[index]) + '.');
          else walk(oldValue[index], newValue[index], [...path, identity(newValue[index], index)]);
        }
        return;
      }
      const categoriaElemento = String(path[path.length - 1] || '').toLowerCase();
      const rotuloElemento = categoriaElemento === 'parede' ? 'parede'
        : categoriaElemento === 'corredor' ? 'corredor' : '';
      const descreverExclusao = (entry) => {
        const nome = entry?.nome || entry?.name || entry?.titulo || entry?.label || entry?.id || 'sem nome';
        return rotuloElemento
          ? 'Exclusão ' + (rotuloElemento === 'parede' ? 'da parede ' : 'do corredor ') + nome + '.'
          : 'Removido: ' + rotuloCaminho([...path, nome]) + '.';
      };
      newMap.forEach((value, key) => {
        const nextPath = [...path, key];
        const anterior = oldMap.get(key);
        if (value?._deleted && !anterior?._deleted) changes.push(descreverExclusao(value));
        else if (!oldMap.has(key)) changes.push('Adicionado: ' + rotuloCaminho(nextPath) + '.');
        else walk(anterior, value, nextPath);
      });
      oldMap.forEach((value, key) => {
        if (!newMap.has(key)) changes.push(descreverExclusao(value));
      });
      return;
    }
    changes.push('Alterado: ' + rotuloCaminho(path) + ' — antes: ' + valorLegivel(oldValue) + '; depois: ' + valorLegivel(newValue) + '.');
  };
  walk(before || {}, after || {}, []);
  return changes;
}

function montarResumoExclusao(item, snapshots) {
  const before = snapshots?.before_state || {};
  const after = snapshots?.after_state || {};
  const beforeElements = before['ifm-admin-map-elements'] || {};
  const afterElements = after['ifm-admin-map-elements'] || {};
  const beforeRooms = before['ifm-admin-room-overrides'] || {};
  const afterRooms = after['ifm-admin-room-overrides'] || {};
  const linhas = [];
  const popupIds = Object.keys(item.recoverable_popups || {});
  const roomIds = Object.keys(item.recoverable_rooms || {});

  const nomeElemento = (entry, fallback) =>
    entry?.nome || entry?.name || entry?.titulo || entry?.label || entry?.id || fallback;

  const valorCampo = (objeto, ...chaves) => {
    for (const chave of chaves) {
      const valor = objeto?.[chave];
      if (valor !== undefined && valor !== null && valor !== '') return valor;
    }
    return null;
  };
  const descreverPosicao = (position, categoria, indice) => {
    const popup = position?.popup ? nomeLegivel(position.popup) : 'mapa sem pop-up identificado';
    const identificador = position?.id || position?.elementId || position?.quadradinho || position?.botao;
    const campos = [
      ['X', valorCampo(position, 'x', 'left')],
      ['Y', valorCampo(position, 'y', 'top')],
      ['largura', valorCampo(position, 'w', 'width', 'largura')],
      ['altura', valorCampo(position, 'h', 'height', 'altura')],
      ['andar', valorCampo(position, 'andar', 'floor', 'piso')],
    ].filter(([, valor]) => valor !== null)
      .map(([rotulo, valor]) => `${rotulo}: ${rotulo === 'andar' ? nomeLegivel(valor) : valor}`);
    return `${nomeLegivel(categoria)} — ${popup}${identificador ? ` — elemento: ${identificador}` : ''} — ${campos.length ? campos.join(', ') : 'coordenadas e dimensões não registradas'} (posição ${indice + 1})`;
  };

  popupIds.forEach((popupId) => {
    const registro = item.recoverable_popups?.[popupId] || {};
    const popup = registro.popup || (beforeElements.popup || []).find((entry) => entry?.id === popupId);
    const nome = nomeLegivel(popup?.nome || popup?.name || popupId);
    linhas.push('Pop-up excluído: ' + nome + '.');

    // Registra a geometria do botão invisível e da janela usando o snapshot
    // anterior à exclusão, inclusive para pop-ups originais sem cadastro próprio.
    const trigger = before['ifm-admin-popup-triggers']?.[popupId] || {};
    const escala = before['ifm-admin-popup-scales']?.[popupId] || {};
    const dadosBotao = { ...trigger, ...(popup || {}) };
    const botaoCampos = [
      ['X', valorCampo(dadosBotao, 'x')],
      ['Y', valorCampo(dadosBotao, 'y')],
      ['largura', valorCampo(dadosBotao, 'botaoLargura', 'w')],
      ['altura', valorCampo(dadosBotao, 'botaoAltura', 'h')],
      ['andar', valorCampo(dadosBotao, 'andar', 'floor', 'piso')],
    ].filter(([, valor]) => valor !== null)
      .map(([rotulo, valor]) => `${rotulo}: ${rotulo === 'andar' ? nomeLegivel(valor) : valor}`);
    linhas.push('Botão invisível: ' + (botaoCampos.length ? botaoCampos.join(', ') : 'coordenadas e dimensões não registradas no histórico') + '.');

    const larguraJanela = valorCampo(escala, 'widthPx', 'width', 'largura') ?? valorCampo(popup, 'largura', 'width');
    const alturaJanela = valorCampo(escala, 'heightPx', 'height', 'altura') ?? valorCampo(popup, 'altura', 'height');
    linhas.push(`Janela do pop-up: largura: ${larguraJanela ?? 'não registrada'} px; altura: ${alturaJanela ?? 'não registrada'} px.`);

    const removidos = (tipo) => (beforeElements[tipo] || []).filter((entry) =>
      entry?.popup === popupId &&
      !(afterElements[tipo] || []).some((candidate) => candidate?.id === entry?.id)
    );
    const descreverElementoRemovido = (entry) => {
      const campos = [];
      const origem = entry?.posicao && typeof entry.posicao === 'object'
        ? { ...entry, ...entry.posicao }
        : entry || {};
      const andar = origem.andar ?? origem.floor ?? origem.piso;
      const popupNome = origem.popup ?? origem.popupId ?? origem.popUp ?? popupId;
      const coordenadas = [
        ['X', origem.x ?? origem.left],
        ['Y', origem.y ?? origem.top],
        ['largura', origem.w ?? origem.width ?? origem.largura],
        ['altura', origem.h ?? origem.height ?? origem.altura],
        ['x inicial', origem.x1 ?? origem.startX],
        ['y inicial', origem.y1 ?? origem.startY],
        ['x final', origem.x2 ?? origem.endX],
        ['y final', origem.y2 ?? origem.endY],
      ].filter(([, value]) => value !== undefined && value !== null && value !== '')
        .map(([label, value]) => `${label}: ${value}`);
      if (coordenadas.length) campos.push('coordenadas: ' + coordenadas.join(', '));
      if (andar) campos.push('andar: ' + nomeLegivel(andar));
      if (popupNome) campos.push('pop-up: ' + nomeLegivel(popupNome));
      const vertices = origem.points ?? origem.pontos ?? origem.vertices;
      if (Array.isArray(vertices) && vertices.length) {
        campos.push('pontos: ' + vertices.map((point) => {
          if (Array.isArray(point)) return `(${point.join(', ')})`;
          if (point && typeof point === 'object') {
            const x = point.x ?? point.left ?? '?';
            const y = point.y ?? point.top ?? '?';
            return `(x: ${x}, y: ${y})`;
          }
          return String(point);
        }).join('; '));
      }
      return campos.length ? ' — ' + campos.join(' — ') : ' — coordenadas e localização não registradas neste histórico';
    };
    const corredores = removidos('corredor');
    const paredes = removidos('parede');
    corredores.forEach((entry) => {
      linhas.push('Exclusão do corredor' + descreverElementoRemovido(entry) + '.');
    });
    paredes.forEach((entry) => {
      linhas.push('Exclusão da parede' + descreverElementoRemovido(entry) + '.');
    });

    const posicoesSalas = [];
    Object.entries(beforeRooms).forEach(([roomKey, room]) => {
      if (!room || room._deleted) return;
      Object.entries(room.posicoes || {}).forEach(([categoria, positions]) => {
        (positions || []).forEach((position, index) => {
          if (position?.popup !== popupId) return;
          const aindaExiste = (afterRooms[roomKey]?.posicoes?.[categoria] || [])
            .some((candidate) => JSON.stringify(candidate) === JSON.stringify(position));
          if (!aindaExiste) {
            posicoesSalas.push(`${room.nome || room.name || room.titulo || roomKey}: ${descreverPosicao(position, categoria, index)}`);
          }
        });
      });
    });
    if (posicoesSalas.length) {
      linhas.push('Posições de salas removidas (' + posicoesSalas.length + '): ' + posicoesSalas.join('; ') + '.');
    }

    if (before['ifm-admin-popup-triggers']?.[popupId]) linhas.push('Também foi excluído o botão de abertura do pop-up.');
    if (before['ifm-admin-popup-scales']?.[popupId]) linhas.push('Também foi removida a configuração de tamanho da janela.');
  });

  roomIds.forEach((roomKey) => {
    const room = beforeRooms[roomKey] || item.recoverable_rooms?.[roomKey]?.before || {};
    const nome = room.nome || room.name || room.titulo || roomKey;
    linhas.push('Sala excluída: ' + nome + '.');
    const posicoes = Object.entries(room.posicoes || {}).flatMap(([categoria, positions]) =>
      (positions || []).map((position, index) => descreverPosicao(position, categoria, index))
    );
    if (posicoes.length) {
      linhas.push('Todos os elementos/posicionamentos da sala removidos dos mapas (' + posicoes.length + '): ' + posicoes.join('; ') + '.');
    } else {
      linhas.push('O registro anterior não contém posições de mapa detalhadas para esta sala.');
    }
  });

  const diferencas = coletarDiferencas(before, after);
  if (linhas.length || diferencas.length) {
    const especificos = linhas.length ? linhas : [];
    return [...especificos, ...(diferencas.length ? ['Todas as alterações registradas nesta revisão:', ...diferencas] : [])];
  }
  const secoes = listarSecoes(item.changed_sections);
  const detalhes = resumirDetalhes(item.details);
  if (secoes.length || detalhes.length) return ['Partes do mapa alteradas nesta revisão:', ...secoes, ...detalhes];
  return ['Não há descrição detalhada disponível para esta alteração.'];
}

function HistoryManager() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [detailData, setDetailData] = useState({});
  const [detailLoading, setDetailLoading] = useState({});
  const [termoPesquisa, setTermoPesquisa] = useState('');

  async function carregar() {
    setLoading(true);
    setMessage('');
    setError(false);
    try {
      setItems(await listMapHistory(100));
    } catch (err) {
      setMessage(`Não foi possível carregar o histórico.`);
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { carregar(); }, []);

  async function carregarDetalhes(id) {
    if (detailData[id] || detailLoading[id]) return;
    setDetailLoading((current) => ({ ...current, [id]: true }));
    try {
      const data = await getMapHistoryDetails(id);
      setDetailData((current) => ({ ...current, [id]: data }));
    } catch (err) {
      setDetailData((current) => ({ ...current, [id]: { error: err.message || String(err) } }));
    } finally {
      setDetailLoading((current) => ({ ...current, [id]: false }));
    }
  }


  async function recuperarSala(item, nome) {
    const chave = `${item.id}:sala:${nome}`;
    if (!window.confirm(`REVERTER EXCLUSÃO DA SALA “${nome}”?\n\nA sala será recuperada a partir dos dados registrados imediatamente antes da exclusão, incluindo suas posições nos mapas e pop-ups. Se a sala tiver sido modificada depois, os dados atuais dela serão substituídos pelos dados recuperados.\n\nA reversão será salva como uma nova revisão no histórico. Deseja continuar?`)) return;
    setBusy(chave);
    setMessage('');
    try {
      await restoreDeletedRoom(item.id, nome);
      setMessage(`Sala “${nome}” restaurada com seus elementos vinculados.`);
      await carregar();
    } catch (err) {
      setMessage(`Não foi possível restaurar a sala: ${err.message || String(err)}`);
      setError(true);
    } finally { setBusy(''); }
  }

  async function recuperarPopup(item, id, nomePopup = id) {
    const chave = `${item.id}:popup:${id}`;
    if (!window.confirm(`REVERTER EXCLUSÃO DO POP-UP “${nomePopup}”?\n\nO pop-up será recuperado com as salinhas, paredes, corredores, botões internos e posições vinculadas que foram removidos junto com ele. As demais alterações atuais do mapa serão preservadas.\n\nA reversão será salva como uma nova revisão no histórico. Deseja continuar?`)) return;
    setBusy(chave);
    setMessage('');
    try {
      await restoreDeletedPopup(item.id, id);
      setMessage(`Pop-up “${nomePopup}” e seus elementos internos restaurados.`);
      await carregar();
    } catch (err) {
      setMessage(`Não foi possível restaurar o pop-up: ${err.message || String(err)}`);
      setError(true);
    } finally { setBusy(''); }
  }

  return (
    <section id="ifm-history-screen" aria-label="Histórico de atualizações">
      <p className="ifm-dica">
        Veja quem alterou algo no site, quando e o que mudou. Salas e pop-ups excluídos podem ser recuperados enquanto o registro estiver entre as 100 últimas atualizações.
      </p>

      {message && (
        <div className={`ifm-tela-aviso ${error ? 'erro' : ''}`} role={error ? 'alert' : 'status'}>
          {message}
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="ifm-history-search">
          <input
            type="search"
            value={termoPesquisa}
            onChange={(event) => setTermoPesquisa(event.target.value)}
            placeholder="Pesquisar por alteração, e-mail ou data..."
            aria-label="Pesquisar no histórico de alterações"
          />
        </div>
      )}

      {loading ? (
        <p className="ifm-vazio">Carregando histórico…</p>
      ) : items.length === 0 ? (
        <p className="ifm-vazio">Nenhuma atualização registrada ainda. As próximas alterações sincronizadas aparecerão aqui.</p>
      ) : (
        <ul id="ifm-history-list" className="ifm-acesso-lista">
          {items.filter((item) => {
            const termo = termoPesquisa.trim().toLocaleLowerCase('pt-BR');
            if (!termo) return true;
            const texto = [
              formatarDescricaoHistorico(item.description, item), item.actor_email, item.created_at, formatarData(item.created_at),
              item.revision, item.action, item.event_type,
              ...Object.keys(item.recoverable_popups || {}).map((id) => item.recoverable_popups?.[id]?.popup?.nome || id),
              ...Object.keys(item.recoverable_rooms || {}),
            ].join(' ').toLocaleLowerCase('pt-BR');
            return texto.includes(termo);
          }).map((item) => {
            const popups = Object.keys(item.recoverable_popups || {});
            const salas = popups.length ? [] : Object.keys(item.recoverable_rooms || {});
            const descricao = formatarDescricaoHistorico(item.description, item);
            const isFactoryReset = item.action === 'factory_reset' || /restauração das configurações de fábrica|restauração de fábrica/i.test(descricao);
            const isPopupDeletion = popups.length > 0 || /pop-up.*excluíd|exclusão.*pop-up/i.test(descricao);
            const isRoomDeletion = salas.length > 0 || /sala.*excluíd|exclusão.*sala/i.test(descricao);
            const descricaoBase = isRoomDeletion
              ? descricao.replace(/ e de seus elementos (?:nos mapas|do site)/i, '')
              : isPopupDeletion
                ? descricao.replace(/ e de seus elementos internos(?: do site)?/i, '')
                : descricao;
            const sufixoExclusao = isRoomDeletion
              ? ' e de seus elementos do site'
              : isPopupDeletion ? ' e de seus elementos internos do site' : '';
            const descricaoExibida = sufixoExclusao
              ? `${descricaoBase}${sufixoExclusao}`
              : descricao;
            return (
              <li key={item.id} className="ifm-historico-item">
                <div className="ifm-historico-topo">
                  <span className={`ifm-historico-acao ${isFactoryReset ? 'is-factory-reset' : ''} ${isPopupDeletion ? 'is-popup-deletion' : ''} ${isRoomDeletion ? 'is-room-deletion' : ''}`}>
                    {limparCaminhoExibido(descricaoExibida || 'Dados do mapa atualizados')}
                  </span>
                  <time className="ifm-historico-data" dateTime={item.created_at || undefined}>
                    {formatarData(item.created_at)}
                  </time>
                </div>
                <div className="ifm-historico-email-linha">
                  <span className="ifm-historico-email">
                    {item.actor_email || 'Conta não identificada'}
                  </span>
                  {(salas.length > 0 || popups.length > 0) && (
                    <div className="ifm-historico-reverter">
                      {salas.map((nome) => (
                        <button key={nome} type="button" className="ifm-btn ifm-neutro ifm-mini"
                          disabled={Boolean(busy)} onClick={() => recuperarSala(item, nome)}>
                          {busy === `${item.id}:sala:${nome}` ? 'Restaurando…' : 'Restaurar'}
                        </button>
                      ))}
                      {popups.map((id) => (
                        <button key={id} type="button" className="ifm-btn ifm-neutro ifm-mini"
                          disabled={Boolean(busy)}
                          onClick={() => recuperarPopup(item, id, item.recoverable_popups?.[id]?.popup?.nome || id)}>
                          {busy === `${item.id}:popup:${id}` ? 'Restaurando…' : 'Restaurar'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <details className="ifm-history-details" onToggle={(event) => {
                  if (event.currentTarget.open) carregarDetalhes(item.id);
                }}>
                  <summary>Ver detalhes{Array.isArray(item.details) && item.details.length ? ` (${item.details.length})` : ''}</summary>
                  {detailLoading[item.id] ? (
                    <p className="ifm-vazio">Carregando detalhes da exclusão…</p>
                  ) : detailData[item.id]?.error ? (
                    <p className="ifm-vazio">{detailData[item.id].error}</p>
                  ) : detailData[item.id] ? (
                    <ul className="ifm-historico-detalhes">
                      {montarResumoExclusao(item, detailData[item.id]).map((linha, index) => <li key={index}>{linha}</li>)}
                    </ul>
                  ) : (
                    <p className="ifm-vazio">Abra para consultar os itens afetados por esta alteração.</p>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {!loading && items.length > 0 && termoPesquisa.trim() && !items.some((item) => {
        const termo = termoPesquisa.trim().toLocaleLowerCase('pt-BR');
        const texto = [formatarDescricaoHistorico(item.description, item), item.actor_email, item.created_at, formatarData(item.created_at), item.revision, item.action, item.event_type,
          ...Object.keys(item.recoverable_popups || {}).map((id) => item.recoverable_popups?.[id]?.popup?.nome || id),
          ...Object.keys(item.recoverable_rooms || {})].join(' ').toLocaleLowerCase('pt-BR');
        return texto.includes(termo);
      }) && <p className="ifm-vazio">Nenhuma alteração encontrada para essa pesquisa.</p>}

    </section>
  );
}

export default HistoryManager;
