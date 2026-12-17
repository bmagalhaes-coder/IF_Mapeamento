import { useEffect, useMemo, useRef, useState } from 'react';
import { saveCurrentMapState } from '../../services/siteStateService';

const KEY = 'ifm-admin-map-elements';
const EMPTY = { corredor: [], parede: [], popup: [] };
const PHRASE = 'eu estou ciente dos riscos e falei com os outros administradores, por fim concordamos em restaurar o site às configurações de fábrica, o que significa fazer ele voltar a ser o que era em 2026';

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    return { ...EMPTY, ...value };
  } catch {
    return { ...EMPTY };
  }
}

function normal(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function popupLabel(id) {
  return String(id || '').split('/').pop().replace(/\.png$/i, '').replace(/[-_]/g, ' ');
}

function sourceElements(type, source) {
  const result = [];
  if (type === 'corredor') {
    const add = (items, floor, prefix) => (items || []).forEach((item, index) => {
      if (!item || item.cor !== 'escura') return;
      const horizontal = Number(item.w) >= Number(item.h);
      result.push({
        id: `corredor-original-${prefix}-${index}`,
        nome: item.nome || `Corredor ${index + 1}`,
        andar: floor, x: Number(item.x) || 0, y: Number(item.y) || 0,
        comprimento: Number(horizontal ? item.w : item.h) || 1,
        espessura: Number(horizontal ? item.h : item.w) || 1.2,
        direcao: horizontal ? 'h' : 'v', origem: 'original',
        indiceOriginal: index, fonte: prefix,
      });
    });
    add(source.salasTerreo, 'terreo', 'terreo');
    add(source.salasPrimeiroAndar, 'primeiro', 'primeiro');
    Object.entries(source.quadradinhosDosPopups || {}).forEach(([popup, items]) => {
      (items || []).forEach((item, index) => {
        if (!item || item.cor !== 'escura') return;
        const horizontal = Number(item.w) >= Number(item.h);
        result.push({
          id: `corredor-original-popup-${popup}-${index}`,
          nome: item.nome || `Corredor — ${popupLabel(popup)}`,
          andar: 'terreo', popup, x: Number(item.x) || 0, y: Number(item.y) || 0,
          comprimento: Number(horizontal ? item.w : item.h) || 1,
          espessura: Number(horizontal ? item.h : item.w) || 1.2,
          direcao: horizontal ? 'h' : 'v', origem: 'original',
          indiceOriginal: index, fonte: 'popup',
        });
      });
    });
  } else {
    const add = (items, floor, prefix) => (items || []).forEach((item, index) => result.push({
      ...item, id: `parede-original-${prefix}-${index}`,
      nome: `Parede do ${floor === 'terreo' ? 'térreo' : '1º andar'} ${index + 1}`,
      andar: floor, origem: 'original', indiceOriginal: index, fonte: prefix,
    }));
    add(source.paredesTerreo, 'terreo', 'terreo');
    add(source.paredesPrimeiroAndar, 'primeiro', 'primeiro');
    Object.entries(source.paredesDosPopups || {}).forEach(([popup, items]) =>
      (items || []).forEach((item, index) => result.push({
        ...item, id: `parede-original-popup-${popup}-${index}`,
        nome: `Parede ${index + 1} — ${popupLabel(popup)}`,
        andar: 'terreo', popup, origem: 'original', indiceOriginal: index, fonte: 'popup',
      })),
    );
  }
  const saved = readSaved()[type] || [];
  const byId = new Map(result.map((item) => [item.id, item]));
  saved.forEach((item) => {
    if (!item?.id) return;
    const merged = { ...(byId.get(item.id) || {}), ...item };
    // A segunda parede original da cantina coincide com a borda inferior.
    // Mantém registros antigos do dispositivo dentro da área visível.
    if (type === 'parede' && item.id === 'parede-original-popup-imagens/cantina.png-1' && Number(merged.y) >= 98.8) merged.y = 98.8;
    byId.set(item.id, merged);
  });
  return [...byId.values()].filter((item) => !item._deleted);
}


function prepararMiniMapa(iframe, tipoElemento = '', elementoSelecionado = null, modeloAtual = null) {
  try {
    const doc = iframe.contentDocument;
    if (!doc?.head) return;
    const mapaPrimeiroAndarDeitado = iframe.src.includes('primeiro_andar') && window.matchMedia('(min-width: 780px)').matches;
    doc.body?.classList.remove('modo-escuro');
    let style = doc.getElementById('ifm-element-mini-map-style');
    if (!style) { style = doc.createElement('style'); style.id = 'ifm-element-mini-map-style'; doc.head.appendChild(style); }
    style.textContent = `
      html, body { width:100%!important; height:100%!important; min-width:0!important; min-height:0!important; margin:0!important; padding:0!important; overflow:hidden!important; background:transparent!important; }
      :root { --altura-barra-pesquisa:0px!important; }
      body > :not(.mapa-container):not(.ifm-dynamic-popup-overlay):not(.popup-mapa) { display:none!important; }
      .popup-mapa.ativo, .ifm-dynamic-popup-overlay.aberto { position:fixed!important; z-index:99999!important; display:flex!important; opacity:1!important; visibility:visible!important; }
      .mapa-container { position:absolute!important; inset:0!important; display:flex!important; align-items:center!important; justify-content:center!important; width:100%!important; height:100%!important; min-width:0!important; min-height:0!important; margin:0!important; padding:0!important; overflow:hidden!important; background:transparent!important; }
      .ifm-dynamic-popup-overlay { position:fixed!important; z-index:99999!important; display:flex!important; opacity:1!important; visibility:visible!important; }
      .mapa-wrapper.rotacionar { transform:${mapaPrimeiroAndarDeitado ? 'rotate(-90deg)' : 'none'}!important; transform-origin:center!important; }
      ${mapaPrimeiroAndarDeitado ? '.mapa-wrapper.rotacionar, .mapa-wrapper.rotacionar .mapa { --largura-max:100vh!important; --altura-max:100vw!important; }' : ''}
      .ponto-mapa { pointer-events:none!important; }
      .tela-logo, .pesquisa, .andar-botoes, #modo-escuro-slot { display:none!important; }
      .ifm-corredor-em-edicao { background:rgba(50,205,50,.34)!important; outline:0!important; border:0!important; z-index:20!important; }\n      .ifm-parede-em-edicao { border-top-color:#16a34a!important; border-left-color:#16a34a!important; }
    `;
    if (!elementoSelecionado || elementoSelecionado.popup || !tipoElemento) return;
    const n = (v) => Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0;
    const xb=n(elementoSelecionado.x), yb=n(elementoSelecionado.y), cb=n(elementoSelecionado.comprimento);
    const db=elementoSelecionado.direcao||'h', eb=n(elementoSelecionado.espessura)||1.2;
    const wb=db==='h'?cb:(tipoElemento==='corredor'?eb:0), hb=db==='v'?cb:(tipoElemento==='corredor'?eb:0);
    const perto=(v, esperado)=>Math.abs(n(v)-esperado)<0.08;
    let alvo=null;
    if (tipoElemento==='parede') {
      alvo=[...doc.querySelectorAll('.camada-paredes .parede-mapa')].find(el=>perto(el.style.left,xb)&&perto(el.style.top,yb)&&perto(el.style.width,wb)&&perto(el.style.height,hb))||null;
      if(alvo){
        alvo.classList.add('ifm-parede-em-edicao');
        const x=modeloAtual?n(modeloAtual.x):xb, y=modeloAtual?n(modeloAtual.y):yb, comp=modeloAtual?n(modeloAtual.comprimento):cb, dir=modeloAtual?.direcao||db;
        alvo.style.left=x+'%'; alvo.style.top=y+'%'; alvo.style.width=dir==='h'?comp+'%':'0%'; alvo.style.height=dir==='v'?comp+'%':'0%';
      }
    } else {
      alvo=[...doc.querySelectorAll('.camada-salas .sala-mapa.sala-escura')].find(el=>perto(el.style.left,xb)&&perto(el.style.top,yb)&&perto(el.style.width,wb)&&perto(el.style.height,hb))||null;
      if(alvo){
        alvo.classList.add('ifm-corredor-em-edicao');
        const x=modeloAtual?n(modeloAtual.x):xb, y=modeloAtual?n(modeloAtual.y):yb, comp=modeloAtual?n(modeloAtual.comprimento):cb, esp=modeloAtual?(n(modeloAtual.espessura)||1.2):eb, dir=modeloAtual?.direcao||db;
        alvo.style.left=x+'%'; alvo.style.top=y+'%'; alvo.style.width=(dir==='h'?comp:esp)+'%'; alvo.style.height=(dir==='h'?esp:comp)+'%';
      }
    }
  } catch (error) { console.warn('Não foi possível preparar o mini mapa:', error); }
}

function lerSessaoEdicaoElemento(type, mode) {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(`ifm-element-editor-${type}-${mode}`) || 'null');
    return salvo && typeof salvo === 'object' ? salvo : null;
  } catch {
    return null;
  }
}

function ElementManager({ type, mode, backSignal = 0, onDetailChange }) {
  const sessaoInicial = useRef(lerSessaoEdicaoElemento(type, mode)).current;
  const isCorridor = type === 'corredor';
  const noun = isCorridor ? 'corredor' : 'parede';
  const plural = isCorridor ? 'corredores' : 'paredes';
  const [items, setItems] = useState([]);
  const [source, setSource] = useState({});
  const [selected, setSelected] = useState(() => sessaoInicial?.selected ?? null);
  const [query, setQuery] = useState(() => sessaoInicial?.query || '');
  const [filter, setFilter] = useState(() => sessaoInicial?.filter || 'todos');
  const [popupFilter, setPopupFilter] = useState(() => sessaoInicial?.popupFilter || '');
  const [message, setMessage] = useState(() => sessaoInicial?.message || '');
  const [previewLoaded, setPreviewLoaded] = useState(false);
  const [model, setModel] = useState(() => sessaoInicial?.model ?? (mode === 'create' ? {
    nome: '', andar: 'terreo', popup: '', x: '10', y: '10',
    comprimento: '5', espessura: '1.2', direcao: 'h',
  } : null));

  function refresh() {
    const frame = document.getElementById('legacy-site-frame');
    const firstFloorFrame = document.getElementById('ifm-admin-source-first-floor');
    const data = {
      ...(firstFloorFrame?.contentWindow?.IFMAdminSource || {}),
      ...(frame?.contentWindow?.IFMAdminSource || {}),
    };
    setSource(data);
    setItems(sourceElements(type, data));
  }

  useEffect(() => { refresh(); }, [type]);
  const previousBackSignal = useRef(backSignal);
  useEffect(() => {
    try {
      const key = `ifm-element-editor-${type}-${mode}`;
      if (!model) {
        sessionStorage.removeItem(key);
        return;
      }
      sessionStorage.setItem(key, JSON.stringify({ selected, model, query, filter, popupFilter, message }));
    } catch { /* O formulário continua disponível sem sessionStorage. */ }
  }, [type, mode, selected, model, query, filter, popupFilter, message]);

  useEffect(() => { onDetailChange?.(mode === 'edit' && Boolean(model)); }, [model, mode, onDetailChange]);
  useEffect(() => {
    if (previousBackSignal.current === backSignal) return;
    previousBackSignal.current = backSignal;
    if (!model || mode !== 'edit') return;
    if (!window.confirm(`Descartar as alterações deste ${noun} e voltar à listagem?`)) return;
    setModel(null); setSelected(null); setMessage(''); setPreviewLoaded(false);
    try { sessionStorage.removeItem(`ifm-element-editor-${type}-${mode}`); } catch { /* ignora */ }
  }, [backSignal, model, mode, noun]);
  useEffect(() => {
    if (!model || !previewLoaded) return;
    const iframe = document.querySelector('.ifm-element-map-preview iframe');
    if (iframe?.contentDocument?.readyState === 'complete') {
      prepararMiniMapa(iframe, type, selected, model);
    }
  }, [model, previewLoaded, selected, type]);


  const popups = useMemo(() => {
    const ids = new Set([
      ...Object.keys(source.quadradinhosDosPopups || {}),
      ...Object.keys(source.paredesDosPopups || {}),
    ]);
    const savedPopups = (readSaved().popup || []).filter((item) => item?.id && !item._deleted);
    const savedById = new Map(savedPopups.map((item) => [item.id, item]));
    let triggers = {};
    try { triggers = JSON.parse(localStorage.getItem('ifm-admin-popup-triggers') || '{}') || {}; } catch { /* usa o andar padrão */ }
    savedPopups.forEach((item) => ids.add(item.id));
    return [...ids].filter((id) => {
      const floor = triggers[id]?.andar || savedById.get(id)?.andar || 'terreo';
      return floor === (model?.andar || 'terreo');
    }).sort((a, b) => popupLabel(a).localeCompare(popupLabel(b), 'pt-BR'));
  }, [source, model?.andar]);

  const filtered = useMemo(() => items.filter((item) => {
    const place = item.popup ? 'popup' : item.andar;
    const text = normal(`${item.nome} ${item.popup ? popupLabel(item.popup) : item.andar}`);
    return (filter === 'todos' || filter === place) &&
      (!popupFilter || item.popup === popupFilter) &&
      (!normal(query) || text.includes(normal(query)));
  }), [items, filter, popupFilter, query]);

  function startNew() {
    setPreviewLoaded(false);
    setSelected(null);
    setModel({
      nome: '', andar: 'terreo', popup: '', x: '10', y: '10',
      comprimento: '5', espessura: '1.2', direcao: 'h',
    });
    setMessage('');
  }

  function open(item) {
    setPreviewLoaded(false);
    setSelected(item);
    setModel({
      ...item,
      popup: item.popup || '',
      x: String(item.x ?? 0), y: String(item.y ?? 0),
      comprimento: String(item.comprimento ?? 1),
      espessura: String(item.espessura ?? 1.2),
    });
    setMessage('');
  }

  async function save(event) {
    event.preventDefault();
    if (!model.nome.trim()) { setMessage('Informe um nome para o elemento.'); return; }
    const numbers = ['x', 'y', 'comprimento', ...(isCorridor ? ['espessura'] : [])];
    if (numbers.some((key) => !Number.isFinite(Number(model[key])) ||
      ((key === 'comprimento' || key === 'espessura') && Number(model[key]) <= 0))) {
      setMessage('Confira as medidas. Comprimento e espessura precisam ser maiores que zero.');
      return;
    }
    if (model.popup && !popups.includes(model.popup)) { setMessage('Selecione um pop-up válido.'); return; }
    const all = readSaved();
    const next = {
      ...model, x: Number(model.x), y: Number(model.y),
      comprimento: Number(model.comprimento), espessura: Number(model.espessura),
      id: selected?.id || `ifm-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      origem: selected?.origem || 'local',
    };
    if (selected?.origem === 'original') {
      next._editedLocal = true;
      next.indiceOriginal = selected.indiceOriginal;
      next.fonte = selected.fonte;
      if (selected._movedLocal || selected.andar !== next.andar || (selected.popup || '') !== (next.popup || '')) {
        next._movedLocal = true;
      }
    }
    const index = all[type].findIndex((item) => item.id === next.id);
    if (index >= 0) all[type][index] = next;
    else all[type].push(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
      await saveCurrentMapState(`Salvamento de ${noun}: ${next.nome}`);
      const frame = document.getElementById('legacy-site-frame');
      frame?.contentWindow?.location.reload();
      setMessage(`O ${noun} foi salvo no Supabase e já pode ser visto em todos os dispositivos.`);
      setModel(null);
      setSelected(null);
      try { sessionStorage.removeItem(`ifm-element-editor-${type}-${mode}`); } catch { /* ignora */ }
      refresh();
    } catch (error) {
      setMessage(`Não foi possível salvar: ${error.message || String(error)}`);
    }
  }

  async function remove() {
    if (!selected || !window.confirm(`Deseja realmente deletar este ${noun}?`)) return;
    const all = readSaved();
    all[type] = all[type].filter((item) => item.id !== selected.id);
    if (selected.origem === 'original') all[type].push({ ...selected, _deleted: true });
    localStorage.setItem(KEY, JSON.stringify(all));
    try {
      await saveCurrentMapState(`Exclusão de ${noun}: ${selected.nome}`);
    } catch (error) {
      setMessage(`Não foi possível salvar a exclusão no Supabase: ${error.message}`);
      return;
    }
    document.getElementById('legacy-site-frame')?.contentWindow?.location.reload();
    setModel(null);
    setSelected(null);
    try { sessionStorage.removeItem(`ifm-element-editor-${type}-${mode}`); } catch { /* ignora */ }
    setMessage(`O ${noun} foi removido e a alteração foi salva no Supabase.`);
    refresh();
  }

  useEffect(() => {
    if (!model) return undefined;
    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!window.confirm(`Descartar as alterações deste ${noun} e voltar à tela anterior?`)) return;
      setModel(null);
      setSelected(null);
      setMessage('');
    }
    window.addEventListener('keydown', handleEscape, true);
    return () => {
      window.removeEventListener('keydown', handleEscape, true);
    };
  }, [model, noun]);

  if (model) {
    return (
      <section aria-label={`Formulário de ${noun}`}>
        <p className="ifm-dica ifm-element-editor-note">
          {selected ? 'As alterações só valem depois de salvar.' : `Preencha os dados do novo ${noun}.`}
          {' '}X e Y indicam o canto superior esquerdo; comprimento{isCorridor ? ' e espessura' : ''} são porcentagens do mapa.
        </p>
        <form onSubmit={save}>
          <div className="ifm-geo-corpo">
            <div className="ifm-prev-caixa">
              <div className={`ifm-element-map-preview ${model.andar === 'terreo' && !model.popup ? 'ifm-element-map-preview--terreo' : ''}`} style={{ aspectRatio: model.popup ? '1 / 1' : model.andar === 'primeiro' ? (window.matchMedia('(min-width: 780px)').matches ? '6000 / 3375' : '3375 / 6000') : '2047 / 2400' }}>
                <iframe key={`${model.andar}-${model.popup || 'mapa'}`}
                  title={model.popup ? `Janela do pop-up ${popupLabel(model.popup)}` : `Mini mapa do ${model.andar === 'primeiro' ? 'primeiro andar' : 'térreo'}`}
                  src={model.andar === 'primeiro' ? '/legacy/primeiro_andar.html' : '/legacy/index.html'}
                  onLoad={(event) => {
                    prepararMiniMapa(event.currentTarget, type, selected, model);
                    if (model.popup) {
                      try {
                        const documento = event.currentTarget.contentDocument;
                        const gatilhoOriginal = [...documento.querySelectorAll('[data-popup-image]')]
                          .find((item) => item.dataset.popupImage === model.popup);
                        if (gatilhoOriginal) {
                          gatilhoOriginal.click();
                        } else {
                          const state = readSaved();
                          const popup = (state.popup || []).find((item) => item?.id === model.popup && !item._deleted);
                          const nomePopup = popup?.nome || '';
                          const gatilhoDinamico = [...documento.querySelectorAll('.ifm-dynamic-popup-trigger')]
                            .find((item) => item.textContent.trim() === nomePopup);
                          gatilhoDinamico?.click();
                        }
                      } catch (error) {
                        console.warn('Não foi possível abrir a prévia do pop-up selecionado:', error);
                      }
                    }
                    setPreviewLoaded(true);
                  }}
                  style={{ visibility: previewLoaded ? 'visible' : 'hidden' }}
                  tabIndex={-1} aria-hidden="true" />
                {(!selected || selected.popup) && <i className={isCorridor ? 'ifm-element-highlight-corredor' : 'ifm-element-highlight-parede'} style={{
                  left: `${Number(model.x) || 0}%`, top: `${Number(model.y) || 0}%`,
                  width: model.direcao === 'h'
                    ? `${Math.max(.25, Number(model.comprimento) || 1)}%`
                    : (isCorridor ? `${Math.max(.25, Number(model.espessura) || 1)}%` : '0'),
                  height: model.direcao === 'h'
                    ? (isCorridor ? `${Math.max(.25, Number(model.espessura) || 1)}%` : '0')
                    : `${Math.max(.25, Number(model.comprimento) || 1)}%`,
                  ...(isCorridor ? {} : {
                    background: 'transparent',
                    border: 0,
                    borderTop: model.direcao === 'h' ? '1px solid #1f7a3a' : 0,
                    borderLeft: model.direcao === 'v' ? '1px solid #1f7a3a' : 0,
                    minWidth: 0,
                    minHeight: 0,
                    transform: 'none',
                  }),
                }} />}
                {(model.popup || model.andar === 'primeiro') && <span className="ifm-element-preview-label">{model.popup ? `Pop-up: ${popupLabel(model.popup)}` : '1º andar'}</span>}
              </div>
            </div>
            <div className="ifm-geo-campos">
              <fieldset className="ifm-bloco">
                <legend>Identificação e posição</legend>
                <label className="ifm-campo" style={{ gridColumn: "1 / -1" }}><span>Nome</span><input value={model.nome} onChange={(e) => setModel({ ...model, nome: e.target.value })} required /></label>
                <div className="ifm-element-fields-grid">
                  <label className="ifm-campo ifm-element-field-floor"><span>Andar</span><select value={model.andar} onChange={(e) => { setPreviewLoaded(false); setModel({ ...model, andar: e.target.value, popup: '' }); }}><option value="terreo">Térreo</option><option value="primeiro">1º andar</option></select></label>
                  <label className="ifm-campo"><span>X — posição horizontal (%)</span><input type="number" step="any" value={model.x} onChange={(e) => setModel({ ...model, x: e.target.value })} required /></label>
                  <label className="ifm-campo"><span>Y — posição vertical (%)</span><input type="number" step="any" value={model.y} onChange={(e) => setModel({ ...model, y: e.target.value })} required /></label>
                  <label className="ifm-campo"><span>Comprimento (%)</span><input type="number" min="0.1" step="any" value={model.comprimento} onChange={(e) => setModel({ ...model, comprimento: e.target.value })} required /></label>
                  {isCorridor && <label className="ifm-campo"><span>Espessura (%)</span><input type="number" min="0.1" step="any" value={model.espessura} onChange={(e) => setModel({ ...model, espessura: e.target.value })} required /></label>}
                  <label className="ifm-campo"><span>Direção do comprimento</span><select value={model.direcao} onChange={(e) => setModel({ ...model, direcao: e.target.value })}><option value="h">Horizontal</option><option value="v">Vertical</option></select></label>
                  <label className="ifm-campo ifm-element-field-popup"><span>Pop-up (opcional)</span><select value={model.popup} onChange={(e) => setModel({ ...model, popup: e.target.value })}><option value="">Mapa geral / andar</option>{popups.map((id) => <option key={id} value={id}>{popupLabel(id)}</option>)}</select></label>
                </div>
              </fieldset>
            </div>
          </div>
          {message && <div className="ifm-tela-aviso" role="status">{message}</div>}
          <div className="ifm-rodape-botoes" style={{ marginTop: 14 }}>
            <button className="ifm-btn ifm-verde" type="submit">Salvar</button>
            {selected && <button className="ifm-btn ifm-perigo" type="button" onClick={remove}>Deletar {noun}</button>}
            <button className="ifm-btn ifm-neutro" type="button" onClick={() => { setModel(selected ? { ...selected, popup: selected.popup || '', x: String(selected.x ?? 0), y: String(selected.y ?? 0), comprimento: String(selected.comprimento ?? 1), espessura: String(selected.espessura ?? 1.2) } : { nome: '', andar: 'terreo', popup: '', x: '10', y: '10', comprimento: '5', espessura: '1.2', direcao: 'h' }); setMessage(''); }}>Redefinir</button>
          </div>
        </form>
      </section>
    );
  }

  return (
    <section aria-label={`Lista de ${plural}`}>
      <iframe
        id="ifm-admin-source-first-floor"
        title="Fonte de dados do primeiro andar"
        src="/legacy/primeiro_andar.html"
        onLoad={refresh}
        aria-hidden="true"
        tabIndex={-1}
        style={{ display: 'none' }}
      />
      {mode === 'create' ? (
        <button className="ifm-btn ifm-verde" type="button" onClick={startNew}>+ Criar {noun}</button>
      ) : (
        <>
          <div className="ifm-busca-linha">
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Pesquisar ${noun} ou local...`} />
            <div className="ifm-filtros">
            {[
              ['todos', `Todos (${items.length})`],
              ['terreo', `Térreo (${items.filter((x) => !x.popup && x.andar === 'terreo').length})`],
              ['primeiro', `1º andar (${items.filter((x) => !x.popup && x.andar === 'primeiro').length})`],
              ['popup', `Pop-ups (${items.filter((x) => x.popup).length})`],
            ].map(([value, label]) => <button key={value} type="button" className="ifm-chip" aria-pressed={filter === value} onClick={() => { setFilter(value); if (value !== 'popup') setPopupFilter(''); }}>{label}</button>)}
            </div>
          </div>
          {filter === 'popup' && <label className="ifm-campo" style={{ marginTop: 12 }}><span>Pop-up específico</span><select value={popupFilter} onChange={(e) => setPopupFilter(e.target.value)}><option value="">Todos os pop-ups</option>{popups.map((id) => <option key={id} value={id}>{popupLabel(id)}</option>)}</select></label>}
          {filtered.length ? <ul className="ifm-lista">{filtered.map((item) => <li key={item.id}><button className="ifm-sala" type="button" onClick={() => open(item)}><span className="ifm-sala-nome">{item.nome}</span><span className={`ifm-tag ifm-element-floor-tag ${item.popup ? 'ifm-element-floor-tag--popup' : item.andar === 'primeiro' ? 'ifm-element-floor-tag--primeiro' : 'ifm-element-floor-tag--terreo'}`}>{item.popup ? `Pop-up · ${popupLabel(item.popup)}` : item.andar === 'primeiro' ? '1º andar' : 'Térreo'}</span></button></li>)}</ul> : <p className="ifm-vazio">Nenhum {noun} encontrado.</p>}
        </>
      )}
      {message && <div className="ifm-tela-aviso" role="status">{message}</div>}
    </section>
  );
}

export default ElementManager;
