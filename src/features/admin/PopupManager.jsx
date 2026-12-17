import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PopupCreator from './PopupCreator';
import { saveCurrentMapState } from '../../services/siteStateService';

const ELEMENTS_KEY = 'ifm-admin-map-elements';
const ROOM_KEY = 'ifm-admin-room-overrides';
const SCALE_KEY = 'ifm-admin-popup-scales';
const TRIGGER_KEY = 'ifm-admin-popup-triggers';
const DELETED_KEY = 'ifm-admin-popup-deleted';
const SESSION_KEY = 'ifm-popup-editor-session';
const ROOM_POSITION_CATEGORIES = [
  'terreoSq', 'popupSq', 'popupBtn', 'primSq', 'primBtn',
  'popupPrimeiroSq', 'popupPrimeiroBtn',
];

function normalizarSala(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\blab\.\s*/gi, 'laboratorio ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function nomeDoItem(item) {
  return normalizarSala(item?.pesquisa || item?.nome);
}

function read(key, fallback = {}) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' ? value : fallback;
  } catch {
    return fallback;
  }
}

function readEditorSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!saved || typeof saved !== 'object' || !saved.model || !saved.initial) return null;
    return saved;
  } catch {
    return null;
  }
}

function clearEditorSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* Sessão indisponível. */ }
}

function normalizarIdPopup(value) {
  return String(value || '')
    .replace(/^.*\\//, '')
    .replace(/\\.(?:png|jpe?g|webp|svg)$/i, '')
    .replace(/[-_]/g, '')
    .toLocaleLowerCase('pt-BR');
}

function labelFor(id) {
  const names = {
    biblioteca: 'Biblioteca',
    quadra: 'Quadra e piscina',
    cineteatro: 'Cine Teatro',
    hall: 'Hall',
    cantina: 'Cantina',
    refeitorio: 'Refeitório',
    blockoaeb: 'Bloco A e B',
    blockoced: 'Bloco C e D',
  };
  const key = normalizarIdPopup(id);
  return names[key] || String(id || '').replace(/^.*\\//, '').replace(/\\.(?:png|jpe?g|webp|svg)$/i, '').replace(/[-_]/g, ' ');
}

function validNumber(value, min, max) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max;
}

function PopupManager({ role, onDirtyChange, onDetailChange, backSignal = 0 }) {
  const [options, setOptions] = useState([]);
  const [restoredSession] = useState(() => readEditorSession());
  const [selectedId, setSelectedId] = useState(() => restoredSession?.selectedId || '');
  const [busca, setBusca] = useState(() => restoredSession?.busca || '');
  const [filtro, setFiltro] = useState(() => restoredSession?.filtro || 'todas');
  const [model, setModel] = useState(() => restoredSession?.model || null);
  const [initial, setInitial] = useState(() => restoredSession?.initial || null);
  const [message, setMessage] = useState(() => restoredSession?.message || '');
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    const iframe = document.getElementById('legacy-site-frame');
    const source = iframe?.contentWindow?.IFMAdminSource || {};
    const saved = read(ELEMENTS_KEY);
    const deleted = read(DELETED_KEY);
    const originals = new Set([
      ...Object.keys(source.quadradinhosDosPopups || {}),
      ...Object.keys(source.botoesDosPopups || {}),
      ...Object.keys(source.proporcaoRecortes || {}),
    ]);
    const triggers = read(TRIGGER_KEY);
    const custom = (Array.isArray(saved.popup) ? saved.popup : [])
      .filter((item) => item?.id && !item._deleted);
    const customById = new Map(custom.map((item) => [item.id, item]));
    const list = [
      ...[...originals].filter((id) => !deleted[id]).map((id) => ({
        id,
        nome: triggers[id]?.nome || labelFor(id),
        andar: triggers[id]?.andar || customById.get(id)?.andar || 'terreo',
        original: true,
      })),
      ...custom.map((item) => ({ id: item.id, nome: item.nome || 'Pop-up', andar: item.andar || 'terreo', original: false })),
    ];
    setOptions(list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
  }, []);

  const popupsFiltrados = useMemo(() => {
    const termo = String(busca || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    return options.filter((item) => {
      const nome = String(item.nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return (!termo || nome.includes(termo)) && (filtro === 'todas' || item.andar === filtro);
    });
  }, [options, busca, filtro]);

  const quantidadesFiltros = useMemo(() => ({
    todas: options.length,
    terreo: options.filter((item) => item.andar === 'terreo').length,
    primeiro: options.filter((item) => item.andar === 'primeiro').length,
  }), [options]);
  const updateDraft = useCallback((draft) => setModel(draft), []);

  const dirty = Boolean(model && initial && JSON.stringify(model) !== JSON.stringify(initial));

  // Mantém o formulário e os campos da edição se o navegador descartar
  // a página ao alternar entre abas e depois recriá-la.
  useEffect(() => {
    try {
      if (!model || !initial) {
        sessionStorage.removeItem(SESSION_KEY);
        return;
      }
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({
        selectedId,
        model,
        initial,
        busca,
        filtro,
        message,
      }));
    } catch { /* O editor continua funcionando se o armazenamento estiver indisponível. */ }
  }, [selectedId, model, initial, busca, filtro, message]);

  // Escape dentro do formulário de um pop-up retorna à lista de pop-ups.
  // Se houver alterações pendentes, pede confirmação antes de descartá-las.
  useEffect(() => {
    if (!model) return undefined;
    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (dirty && !window.confirm('Você fez alterações no pop-up que ainda não foram salvas. Voltar para a lista descartará essas alterações. Deseja continuar?')) return;
      setModel(null);
      setInitial(null);
      setSelectedId('');
      clearEditorSession();
      onDirtyChange?.(false);
    }
    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [model, dirty, onDirtyChange]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const previousBackSignal = useRef(backSignal);
  useEffect(() => { onDetailChange?.(Boolean(model)); }, [model, onDetailChange]);
  useEffect(() => {
    if (previousBackSignal.current === backSignal) return;
    previousBackSignal.current = backSignal;
    if (!model) return;
    if (dirty && !window.confirm('Você fez alterações no pop-up que ainda não foram salvas. Voltar para a listagem descartará essas alterações. Deseja continuar?')) return;
    setModel(null); setInitial(null); setSelectedId(''); clearEditorSession(); onDirtyChange?.(false);
  }, [backSignal, model, dirty, onDirtyChange]);

  function abrir(id) {
    const option = options.find((item) => item.id === id);
    if (!option) return;
    const elements = read(ELEMENTS_KEY);
    const custom = (elements.popup || []).find((item) => item?.id === id && !item._deleted);
    const triggers = read(TRIGGER_KEY);
    const scales = read(SCALE_KEY);
    const trigger = triggers[id] || {};
    const scale = scales[id] || {};
    const iframe = document.getElementById('legacy-site-frame');
    const source = iframe?.contentWindow?.IFMAdminSource || {};
    // Os botões originais que abrem os recortes ficam em botoesparaverpopup.
    // botoesDosPopups contém os botões internos, não o botão de abertura.
    const base = (source.botoesparaverpopup || []).find((item) => [item?.popup, item?.id, item?.imagem].some((value) => value != null && normalizarIdPopup(value) === normalizarIdPopup(id))) || {};
    const proporcao = String(source.proporcaoRecortes?.[id] || '1 / 1').split('/').map((part) => Number(part.trim()));
    const larguraPadrao = Number(scale.widthPx) || Number(custom?.largura) || 420;
    const alturaPadrao = Number(scale.heightPx) || Number(custom?.altura) || Math.round(larguraPadrao * ((proporcao[1] || 1) / (proporcao[0] || 1)));
    const value = {
      id,
      original: option.original,
      nome: custom?.nome || trigger.nome || option.nome,
      andar: custom?.andar || trigger.andar || 'terreo',
      x: String(custom?.x ?? trigger.x ?? base.x ?? 50),
      y: String(custom?.y ?? trigger.y ?? base.y ?? 50),
      botaoLargura: String(custom?.botaoLargura ?? trigger.botaoLargura ?? base.w ?? 8),
      botaoAltura: String(custom?.botaoAltura ?? trigger.botaoAltura ?? base.h ?? 6),
      largura: String(larguraPadrao),
      altura: String(alturaPadrao),
      scaleX: String(scale.scaleX ?? 1),
      scaleY: String(scale.scaleY ?? 1),
      anchor: scale.anchor || 'center center',
    };
    setSelectedId(id);
    setModel(value);
    setInitial(structuredClone(value));
    setMessage('');
  }

  async function save(formValues = model) {
    if (!['admin', 'editor'].includes(role) || !formValues) return;
    if (!formValues.nome.trim() ||
      !validNumber(formValues.x, 0, 100) ||
      !validNumber(formValues.y, 0, 100) ||
      !validNumber(formValues.botaoLargura, 0.1, 100) ||
      !validNumber(formValues.botaoAltura, 0.1, 100) ||
      !validNumber(formValues.largura, 160, 1200) ||
      !validNumber(formValues.altura, 140, 1200) ||
      !validNumber(formValues.scaleX, 0.2, 3) ||
      !validNumber(formValues.scaleY, 0.2, 3)) {
      window.alert('Confira os campos do pop-up antes de salvar.');
      return;
    }
    if (!window.confirm('Salvar aplicará as alterações da janela e do botão invisível para todos os visitantes. A mudança será registrada no Supabase. Deseja continuar?')) return;

    try {
      if (formValues.original) {
        const triggers = read(TRIGGER_KEY);
        triggers[formValues.id] = {
          ...(triggers[formValues.id] || {}),
          nome: formValues.nome.trim(),
          andar: formValues.andar,
          x: Number(formValues.x),
          y: Number(formValues.y),
          botaoLargura: Number(formValues.botaoLargura),
          botaoAltura: Number(formValues.botaoAltura),
        };
        localStorage.setItem(TRIGGER_KEY, JSON.stringify(triggers));
      } else {
        const elements = read(ELEMENTS_KEY);
        const index = (elements.popup || []).findIndex((item) => item?.id === formValues.id && !item._deleted);
        if (index < 0) throw new Error('Este pop-up não existe mais nos dados deste dispositivo.');
        elements.popup[index] = {
          ...elements.popup[index],
          nome: formValues.nome.trim(),
          andar: formValues.andar,
          formato: formValues.formato,
          x: Number(formValues.x),
          y: Number(formValues.y),
          botaoLargura: Number(formValues.botaoLargura),
          botaoAltura: Number(formValues.botaoAltura),
          largura: Number(formValues.largura),
          altura: Number(formValues.altura),
        };
        localStorage.setItem(ELEMENTS_KEY, JSON.stringify(elements));
      }

      const scales = read(SCALE_KEY);
      scales[formValues.id] = {
        ...(scales[formValues.id] || {}),
        scaleX: Number(formValues.scaleX),
        scaleY: Number(formValues.scaleY),
        anchor: formValues.anchor,
        widthPx: Number(formValues.largura),
        heightPx: Number(formValues.altura),
      };
      localStorage.setItem(SCALE_KEY, JSON.stringify(scales));
      await saveCurrentMapState(`Edição do pop-up ${formValues.nome.trim()}`);
      const updated = { ...formValues, nome: formValues.nome.trim() };
      setModel(updated);
      setInitial(structuredClone(updated));
      setOptions((current) => current.map((item) => item.id === formValues.id ? { ...item, nome: updated.nome, andar: updated.andar } : item));
      const iframe = document.getElementById('legacy-site-frame');
      if (iframe?.contentWindow) iframe.contentWindow.location.reload();
      setMessage('Alterações salvas no Supabase e aplicadas ao mapa para todos os visitantes.');
      window.alert('Pop-up atualizado e salvo no Supabase.');
    } catch (error) {
      window.alert(`Não foi possível salvar o pop-up: ${error.message || String(error)}`);
    }
  }

  function reset() {
    if (!initial) return;
    if (!window.confirm('Redefinir descartará as alterações feitas no formulário desde a última abertura ou salvamento. Deseja continuar?')) return;
    setModel(structuredClone(initial));
    setResetSignal((value) => value + 1);
    window.alert('Os campos do pop-up foram redefinidos para os últimos dados carregados.');
  }

  async function remove() {
    if (!model) return;
    const nome = model.nome || labelFor(model.id);
    if (!window.confirm(`Excluir o pop-up “${nome}” removerá seu botão invisível, a janela e todas as salinhas, paredes, corredores e botões verdes internos em todos os mapas. A exclusão será registrada no histórico e poderá ser restaurada enquanto estiver entre os 100 registros mais recentes. Deseja continuar?`)) return;
    try {
      if (model.original) {
        const deleted = read(DELETED_KEY);
        deleted[model.id] = true;
        localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
      } else {
        const elements = read(ELEMENTS_KEY);
        elements.popup = (elements.popup || []).filter((item) => item?.id !== model.id);
        localStorage.setItem(ELEMENTS_KEY, JSON.stringify(elements));
      }

      const elements = read(ELEMENTS_KEY);
      ['parede', 'corredor'].forEach((type) => {
        elements[type] = (elements[type] || []).filter((item) => item?.popup !== model.id);
      });
      localStorage.setItem(ELEMENTS_KEY, JSON.stringify(elements));

      const rooms = read(ROOM_KEY);
      const source = document.getElementById('legacy-site-frame')?.contentWindow?.IFMAdminSource || {};
      const popupsExcluidos = read(DELETED_KEY);
      const nomesForaDoPopup = new Set();
      const adicionarNomes = (lista) => {
        (lista || []).forEach((item) => {
          if (item && item.cor !== 'escura') {
            const nome = nomeDoItem(item);
            if (nome) nomesForaDoPopup.add(nome);
          }
        });
      };

      adicionarNomes(source.salasTerreo);
      adicionarNomes(source.salasPrimeiroAndar);
      adicionarNomes(source.botoesPrimeiroAndar);
      Object.entries(source.quadradinhosDosPopups || {}).forEach(([id, lista]) => {
        if (id !== model.id && !popupsExcluidos[id]) adicionarNomes(lista);
      });
      Object.entries(source.botoesDosPopups || {}).forEach(([id, lista]) => {
        if (id !== model.id && !popupsExcluidos[id]) adicionarNomes(lista);
      });

      const posicoesVazias = Object.fromEntries(
        ROOM_POSITION_CATEGORIES.map((category) => [category, []]),
      );

      Object.entries(rooms).forEach(([roomKey, room]) => {
        if (!room || room._deleted) return;
        const posicoes = { ...(room.posicoes || {}) };
        let tinhaPosicaoNestePopup = false;

        ROOM_POSITION_CATEGORIES.forEach((category) => {
          const lista = Array.isArray(posicoes[category]) ? posicoes[category] : [];
          const restantes = lista.filter((item) => item?.popup !== model.id);
          if (restantes.length !== lista.length) tinhaPosicaoNestePopup = true;
          posicoes[category] = restantes;
        });

        if (!tinhaPosicaoNestePopup) return;
        const temOutraPosicao = Object.values(posicoes).some(
          (lista) => Array.isArray(lista) && lista.length > 0,
        );
        const apareceEmOutroMapaOuPopup = nomesForaDoPopup.has(
          normalizarSala(room.nome || roomKey),
        );

        if (!temOutraPosicao && !apareceEmOutroMapaOuPopup) {
          rooms[roomKey] = {
            nome: room.nome || roomKey,
            _deleted: true,
            ...(room._renamedFrom ? { _renamedFrom: room._renamedFrom } : {}),
            posicoes: structuredClone(posicoesVazias),
          };
        } else {
          rooms[roomKey] = { ...room, posicoes };
        }
      });

      // Salinhas originais que existiam exclusivamente dentro deste pop-up
      // também recebem um marcador mínimo, para saírem da pesquisa e de todos
      // os mapas. O histórico mantém os dados completos para restauração.
      const itensDestePopup = [
        ...(source.quadradinhosDosPopups?.[model.id] || []),
        ...(source.botoesDosPopups?.[model.id] || []),
      ];
      const nomesDestePopup = new Map();
      itensDestePopup.forEach((item) => {
        const nome = item?.pesquisa || item?.nome;
        const chave = normalizarSala(nome);
        if (chave && !nomesDestePopup.has(chave)) nomesDestePopup.set(chave, nome);
      });

      nomesDestePopup.forEach((nomeOriginal, chave) => {
        if (nomesForaDoPopup.has(chave)) return;
        const chaveExistente = Object.keys(rooms).find(
          (key) => normalizarSala(key) === chave,
        );
        const nomeOficial = (source.listaPesquisa || []).find(
          (nome) => normalizarSala(nome) === chave,
        ) || Object.keys(source.dadosSalas || {}).find(
          (nome) => normalizarSala(nome) === chave,
        ) || nomeOriginal;
        const roomKey = chaveExistente || nomeOficial;
        const room = rooms[roomKey] || {};
        if (room._deleted) return;
        const temOutraPosicao = Object.values(room.posicoes || {}).some(
          (lista) => Array.isArray(lista) && lista.length > 0,
        );
        if (temOutraPosicao) return;
        rooms[roomKey] = {
          nome: room.nome || roomKey,
          _deleted: true,
          ...(room._renamedFrom ? { _renamedFrom: room._renamedFrom } : {}),
          posicoes: structuredClone(posicoesVazias),
        };
      });

      localStorage.setItem(ROOM_KEY, JSON.stringify(rooms));

      const scales = read(SCALE_KEY);
      const triggers = read(TRIGGER_KEY);
      delete scales[model.id];
      delete triggers[model.id];
      localStorage.setItem(SCALE_KEY, JSON.stringify(scales));
      localStorage.setItem(TRIGGER_KEY, JSON.stringify(triggers));
      await saveCurrentMapState(`Exclusão do pop-up ${nome}`);

      const iframe = document.getElementById('legacy-site-frame');
      if (iframe?.contentWindow) iframe.contentWindow.location.reload();
      setOptions((current) => current.filter((item) => item.id !== model.id));
      setSelectedId('');
      setModel(null);
      setInitial(null);
      clearEditorSession();
      onDirtyChange?.(false);
      setMessage(`O pop-up “${nome}” e todos os seus elementos internos foram excluídos e a alteração foi salva no Supabase.`);
      window.alert(`O pop-up “${nome}”, seu botão invisível e todos os elementos internos foram removidos e a exclusão foi salva no Supabase.`);
    } catch (error) {
      window.alert(`Não foi possível excluir o pop-up: ${error.message || String(error)}`);
    }
  }

  return (
    <section aria-label="Editar pop-ups">
      {!model ? (
        <>
          <div className="ifm-busca-linha">
            <input type="search" value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Pesquisar pop-up..." aria-label="Pesquisar pop-up" />
            <div className="ifm-filtros">
              {[
                ['todas', 'Todas'],
                ['terreo', 'Térreo'],
                ['primeiro', '1º andar'],
              ].map(([valor, titulo]) => (
                <button type="button" key={valor} className={`ifm-chip ${valor === 'terreo' ? 'ifm-chip-terreo' : ''} ${valor === 'primeiro' ? 'ifm-chip-primeiro' : ''}`} aria-pressed={filtro === valor} onClick={() => setFiltro(valor)}>{titulo}</button>
              ))}
            </div>
          </div>
          {popupsFiltrados.length ? (
            <ul className="ifm-lista">
              {popupsFiltrados.map((item) => (
                <li key={item.id}>
                  <button type="button" className="ifm-sala" onClick={() => abrir(item.id)}>
                    <span className="ifm-sala-nome">{item.nome}</span>
                    <span className={`ifm-tag ${item.andar === 'primeiro' ? 'ifm-tag-primeiro' : 'ifm-tag-terreo'}`}>{item.andar === 'primeiro' ? '1º andar' : 'Térreo'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="ifm-vazio">{options.length ? 'Nenhum pop-up corresponde à pesquisa ou ao andar selecionado.' : 'Nenhum pop-up disponível neste dispositivo.'}</p>}
          {message && <div className="ifm-tela-aviso" role="status">{message}</div>}
        </>
      ) : (
        <>
          <PopupCreator
            role={role}
            initialData={model}
            onSave={save}
            onDraftChange={updateDraft}
            onReset={reset}
            onDelete={remove}
            resetSignal={resetSignal}
          />
          {message && <div className="ifm-tela-aviso ifm-popup-manager-status" role="status">{message}</div>}
        </>
      )}
    </section>
  );
}

export default PopupManager;
