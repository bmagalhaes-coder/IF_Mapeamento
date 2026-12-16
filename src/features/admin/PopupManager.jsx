import { useEffect, useMemo, useState } from 'react';

const ELEMENTS_KEY = 'ifm-admin-map-elements';
const ROOM_KEY = 'ifm-admin-room-overrides';
const SCALE_KEY = 'ifm-admin-popup-scales';
const TRIGGER_KEY = 'ifm-admin-popup-triggers';
const DELETED_KEY = 'ifm-admin-popup-deleted';

function read(key, fallback = {}) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' ? value : fallback;
  } catch {
    return fallback;
  }
}

function labelFor(id) {
  const names = {
    biblioteca: 'Biblioteca',
    quadra: 'Quadra e piscina',
    cineteatro: 'Cine Teatro',
    hall: 'Hall',
    cantina: 'Cantina',
    refeitorio: 'Refeitório',
    blocoAeB: 'Bloco A e B',
    blocoCeD: 'Bloco C e D',
  };
  const key = String(id || '').replace(/^.*\//, '').replace(/\.png$/i, '');
  return names[key] || key.replace(/[-_]/g, ' ');
}

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function validNumber(value, min, max) {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max;
}

function PopupManager({ role, onDirtyChange }) {
  const [options, setOptions] = useState([]);
  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('');
  const [model, setModel] = useState(null);
  const [initial, setInitial] = useState(null);
  const [message, setMessage] = useState('');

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
    const list = [
      ...[...originals].filter((id) => !deleted[id]).map((id) => ({
        id,
        nome: triggers[id]?.nome || labelFor(id),
        andar: triggers[id]?.andar || 'terreo',
        original: true,
      })),
      ...custom.map((item) => ({
        id: item.id,
        nome: item.nome || 'Pop-up',
        andar: item.andar || 'terreo',
        original: false,
      })),
    ];
    setOptions(list.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
  }, []);

  const dirty = Boolean(model && initial && JSON.stringify(model) !== JSON.stringify(initial));

  const filteredOptions = useMemo(() => {
    const term = normalize(search);
    return options.filter((item) => {
      const matchesSearch = !term || normalize(item.nome).includes(term);
      const matchesFloor = floorFilter === 'all' || item.andar === floorFilter;
      return matchesSearch && matchesFloor;
    });
  }, [options, search, floorFilter]);

  const floorCounts = useMemo(() => ({
    all: options.length,
    terreo: options.filter((item) => item.andar === 'terreo').length,
    primeiro: options.filter((item) => item.andar === 'primeiro').length,
  }), [options]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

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
    const base = (source.botoesPopup || []).find((item) => item?.imagem === id) || {};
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

  function update(field, value) {
    setModel((current) => ({ ...current, [field]: value }));
  }

  function save() {
    if (!['admin', 'editor'].includes(role) || !model) return;
    if (!model.nome.trim() ||
      !validNumber(model.x, 0, 100) ||
      !validNumber(model.y, 0, 100) ||
      !validNumber(model.botaoLargura, 0.1, 100) ||
      !validNumber(model.botaoAltura, 0.1, 100) ||
      !validNumber(model.largura, 160, 1200) ||
      !validNumber(model.altura, 140, 1200) ||
      !validNumber(model.scaleX, 0.2, 3) ||
      !validNumber(model.scaleY, 0.2, 3)) {
      window.alert('Confira os campos: X/Y (0–100%), botão (0,1–100%), janela (160–1200 × 140–1200 px) e escalas (20–300%).');
      return;
    }
    if (!window.confirm('Salvar aplicará as alterações da janela e do botão invisível somente neste dispositivo. Nenhuma informação será enviada ao Supabase. Deseja continuar?')) return;

    try {
      if (model.original) {
        const triggers = read(TRIGGER_KEY);
        triggers[model.id] = {
          ...(triggers[model.id] || {}),
          nome: model.nome.trim(),
          andar: model.andar,
          x: Number(model.x),
          y: Number(model.y),
          botaoLargura: Number(model.botaoLargura),
          botaoAltura: Number(model.botaoAltura),
        };
        localStorage.setItem(TRIGGER_KEY, JSON.stringify(triggers));
      } else {
        const elements = read(ELEMENTS_KEY);
        const index = (elements.popup || []).findIndex((item) => item?.id === model.id && !item._deleted);
        if (index < 0) throw new Error('Este pop-up não existe mais nos dados deste dispositivo.');
        elements.popup[index] = {
          ...elements.popup[index],
          nome: model.nome.trim(),
          andar: model.andar,
          x: Number(model.x),
          y: Number(model.y),
          botaoLargura: Number(model.botaoLargura),
          botaoAltura: Number(model.botaoAltura),
          largura: Number(model.largura),
          altura: Number(model.altura),
        };
        localStorage.setItem(ELEMENTS_KEY, JSON.stringify(elements));
      }

      const scales = read(SCALE_KEY);
      scales[model.id] = {
        ...(scales[model.id] || {}),
        scaleX: Number(model.scaleX),
        scaleY: Number(model.scaleY),
        anchor: model.anchor,
        widthPx: Number(model.largura),
        heightPx: Number(model.altura),
      };
      localStorage.setItem(SCALE_KEY, JSON.stringify(scales));
      const iframe = document.getElementById('legacy-site-frame');
      if (iframe?.contentWindow) iframe.contentWindow.location.reload();
      setInitial(structuredClone(model));
      setOptions((current) => current.map((item) => item.id === model.id ? { ...item, nome: model.nome.trim(), andar: model.andar } : item));
      setMessage('Alterações salvas neste dispositivo e aplicadas ao mapa. Nenhum dado foi enviado ao Supabase.');
      window.alert('Pop-up atualizado neste dispositivo. Nenhum dado foi enviado ao Supabase.');
    } catch (error) {
      window.alert(`Não foi possível salvar o pop-up: ${error.message || String(error)}`);
    }
  }

  function reset() {
    if (!initial) return;
    if (!window.confirm('Redefinir descartará as alterações feitas no formulário desde a última abertura ou salvamento. Deseja continuar?')) return;
    setModel(structuredClone(initial));
    window.alert('Os campos do pop-up foram redefinidos para os últimos dados carregados.');
  }

  function remove() {
    if (!model) return;
    const nome = model.nome || labelFor(model.id);
    if (!window.confirm(`Excluir o pop-up “${nome}” removerá seu botão, a janela e os elementos internos associados do mapa neste dispositivo. Essa ação não altera o Supabase. Deseja continuar?`)) return;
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
      Object.values(rooms).forEach((room) => {
        Object.keys(room?.posicoes || {}).forEach((category) => {
          if (Array.isArray(room.posicoes[category])) {
            room.posicoes[category] = room.posicoes[category].filter((item) => item?.popup !== model.id);
          }
        });
      });
      localStorage.setItem(ROOM_KEY, JSON.stringify(rooms));

      const scales = read(SCALE_KEY);
      const triggers = read(TRIGGER_KEY);
      delete scales[model.id];
      delete triggers[model.id];
      localStorage.setItem(SCALE_KEY, JSON.stringify(scales));
      localStorage.setItem(TRIGGER_KEY, JSON.stringify(triggers));

      const iframe = document.getElementById('legacy-site-frame');
      if (iframe?.contentWindow) iframe.contentWindow.location.reload();
      setOptions((current) => current.filter((item) => item.id !== model.id));
      setSelectedId('');
      setModel(null);
      setInitial(null);
      onDirtyChange?.(false);
      setMessage(`O pop-up “${nome}” foi excluído do mapa deste dispositivo. O Supabase não foi alterado.`);
      window.alert(`O pop-up “${nome}” e seus elementos internos foram removidos do mapa neste dispositivo. Nenhum dado foi enviado ao Supabase.`);
    } catch (error) {
      window.alert(`Não foi possível excluir o pop-up: ${error.message || String(error)}`);
    }
  }

  const selected = useMemo(() => options.find((item) => item.id === selectedId), [options, selectedId]);

  return (
    <section aria-label="Editar pop-ups">
      {!model ? (
        <>
          <div className="ifm-busca-linha">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Pesquisar pop-up..."
              aria-label="Pesquisar pop-up"
            />
            <div className="ifm-filtros">
              {[
                ['all', `Todos (${floorCounts.all})`],
                ['terreo', `Térreo (${floorCounts.terreo})`],
                ['primeiro', `1º andar (${floorCounts.primeiro})`],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  className={`ifm-chip ${value === 'terreo' ? 'ifm-chip-terreo' : ''} ${value === 'primeiro' ? 'ifm-chip-primeiro' : ''}`}
                  aria-pressed={floorFilter === value}
                  onClick={() => setFloorFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {filteredOptions.length ? (
            <ul className="ifm-lista">
              {filteredOptions.map((item) => (
                <li key={item.id}>
                  <button type="button" className="ifm-sala" onClick={() => abrir(item.id)}>
                    <span className="ifm-sala-nome">{item.nome}</span>
                    <span className={`ifm-tag ${item.andar === 'primeiro' ? 'ifm-tag-primeiro' : 'ifm-tag-terreo'}`}>
                      {item.andar === 'primeiro' ? '1º andar' : 'Térreo'}
                    </span>
                    <span className="ifm-tag ifm-tag-popup">{item.original ? 'Original' : 'Personalizado'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="ifm-vazio">Nenhum pop-up corresponde à pesquisa ou ao andar selecionado.</p>}
          {message && <div className="ifm-tela-aviso" role="status">{message}</div>}
        </>
      ) : (
        <>
          <h3>{selected?.nome || model.nome}</h3>
          <p className="ifm-dica">Edite as dimensões da janela e a posição do botão invisível. O salvamento é local, sem sincronização com o Supabase.</p>
          <fieldset className="ifm-bloco">
            <legend>Identificação e posição</legend>
            <div className="ifm-grade largo">
              <label className="ifm-campo"><span>Nome do pop-up</span><input value={model.nome} maxLength={70} disabled={model.original} onChange={(e) => update('nome', e.target.value)} /></label>
              <label className="ifm-campo"><span>Andar</span><select value={model.andar} onChange={(e) => update('andar', e.target.value)}><option value="terreo">Térreo</option><option value="primeiro">1º andar</option></select></label>
              <label className="ifm-campo"><span>X (%)</span><input type="number" min="0" max="100" step="any" value={model.x} onChange={(e) => update('x', e.target.value)} /></label>
              <label className="ifm-campo"><span>Y (%)</span><input type="number" min="0" max="100" step="any" value={model.y} onChange={(e) => update('y', e.target.value)} /></label>
              <label className="ifm-campo"><span>Largura do botão (%)</span><input type="number" min="0.1" max="100" step="any" value={model.botaoLargura} onChange={(e) => update('botaoLargura', e.target.value)} /></label>
              <label className="ifm-campo"><span>Altura do botão (%)</span><input type="number" min="0.1" max="100" step="any" value={model.botaoAltura} onChange={(e) => update('botaoAltura', e.target.value)} /></label>
            </div>
          </fieldset>
          <fieldset className="ifm-bloco">
            <legend>Dimensões da janela e escala dos elementos</legend>
            <div className="ifm-grade largo">
              <label className="ifm-campo"><span>Largura da janela (px)</span><input type="number" min="160" max="1200" value={model.largura} onChange={(e) => update('largura', e.target.value)} /></label>
              <label className="ifm-campo"><span>Altura da janela (px)</span><input type="number" min="140" max="1200" value={model.altura} onChange={(e) => update('altura', e.target.value)} /></label>
              <label className="ifm-campo"><span>Escala horizontal (%)</span><input type="number" min="20" max="300" value={Number(model.scaleX) * 100} onChange={(e) => update('scaleX', String(Number(e.target.value) / 100))} /></label>
              <label className="ifm-campo"><span>Escala vertical (%)</span><input type="number" min="20" max="300" value={Number(model.scaleY) * 100} onChange={(e) => update('scaleY', String(Number(e.target.value) / 100))} /></label>
              <label className="ifm-campo"><span>Ancoragem</span><select value={model.anchor} onChange={(e) => update('anchor', e.target.value)}><option value="center center">Centro</option><option value="left top">Superior esquerda</option><option value="right top">Superior direita</option><option value="left bottom">Inferior esquerda</option><option value="right bottom">Inferior direita</option></select></label>
            </div>
          </fieldset>
          {message && <div className="ifm-tela-aviso" role="status">{message}</div>}
          <div className="ifm-rodape-botoes">
            <button type="button" className="ifm-btn ifm-verde" onClick={save}>Salvar alterações</button>
            <button type="button" className="ifm-btn ifm-neutro" onClick={reset}>Redefinir</button>
            <button type="button" className="ifm-btn ifm-perigo" onClick={remove}>Deletar pop-up</button>
            <button type="button" className="ifm-btn ifm-neutro" onClick={() => {
              if (dirty && !window.confirm('Há alterações não salvas. Sair agora descartará essas alterações. Deseja continuar?')) return;
              setModel(null); setInitial(null); setSelectedId(''); onDirtyChange?.(false);
            }}>Voltar à lista</button>
          </div>
        </>
      )}
    </section>
  );
}

export default PopupManager;
