import { useEffect, useState } from 'react';
import {
  listMapHistory,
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
  // Referências antigas a arquivos de imagem não são identificadores de pop-ups.
  // Só exibimos nomes reconhecidos; referências de arquivos desconhecidos são omitidas.
  const arquivo = texto.match(/(?:^|\/)\s*([^/]+)\.(?:png|jpe?g|webp|svg)$/i);
  if (arquivo) {
    const chave = arquivo[1].replace(/[-_]/g, '').toLowerCase();
    return NOMES_POPUPS_LEGADOS[chave] || '';
  }
  if (/^(?:imagens?\/)/i.test(texto)) return '';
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

function HistoryManager() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function carregar() {
    setLoading(true);
    setMessage('');
    setError(false);
    try {
      setItems(await listMapHistory(100));
    } catch (err) {
      setMessage(`Não foi possível carregar o histórico: ${err.message || String(err)}`);
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { carregar(); }, []);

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
        O histórico mantém as 100 alterações mais recentes. Exclusões de salas e pop-ups podem ser restauradas enquanto seus registros permanecerem nessa lista.
      </p>

      {message && (
        <div className={`ifm-tela-aviso ${error ? 'erro' : ''}`} role={error ? 'alert' : 'status'}>
          {message}
        </div>
      )}

      {loading ? (
        <p className="ifm-vazio">Carregando histórico…</p>
      ) : items.length === 0 ? (
        <p className="ifm-vazio">Nenhuma atualização registrada ainda.</p>
      ) : (
        <ul id="ifm-history-list" className="ifm-acesso-lista">
          {items.map((item) => {
            const popups = Object.keys(item.recoverable_popups || {});
            const salas = popups.length ? [] : Object.keys(item.recoverable_rooms || {});
            const secoes = listarSecoes(item.changed_sections);
            const detalhes = resumirDetalhes(item.details);
            return (
              <li key={item.id} className="ifm-historico-item">
                <div className="ifm-historico-topo">
                  <span className="ifm-historico-acao">
                    {limparCaminhoExibido(item.description || rotuloAcao(item.action))}
                  </span>
                  <time className="ifm-historico-data" dateTime={item.created_at || undefined}>
                    {formatarData(item.created_at)}
                  </time>
                </div>
                <div className="ifm-historico-meta">
                  <span className="ifm-historico-email">
                    {item.actor_email || 'E-mail não registrado neste histórico'}
                    {item.revision != null ? ` · Revisão ${item.revision}` : ''}
                  </span>
                  {salas.length > 0 && (
                    <div className="ifm-popup-acoes ifm-history-recovery-actions">
                      {salas.map((nome) => (
                        <button key={nome} type="button" className="ifm-btn ifm-neutro ifm-mini"
                          disabled={Boolean(busy)} onClick={() => recuperarSala(item, nome)}>
                          {busy === `${item.id}:sala:${nome}` ? 'Revertendo…' : 'Reverter exclusão'}
                        </button>
                      ))}
                    </div>
                  )}
                  {popups.length > 0 && (
                    <div className="ifm-popup-acoes ifm-history-recovery-actions">
                      {popups.map((id) => (
                        <button key={id} type="button" className="ifm-btn ifm-neutro ifm-mini"
                          disabled={Boolean(busy)}
                          onClick={() => recuperarPopup(item, id, item.recoverable_popups?.[id]?.popup?.nome || id)}>
                          {busy === `${item.id}:popup:${id}` ? 'Revertendo…' : 'Reverter exclusão'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {(secoes.length > 0 || detalhes.length > 0) && (
                  <details className="ifm-history-details">
                    <summary>Ver detalhes ({secoes.length + detalhes.length})</summary>
                    <ul className="ifm-historico-detalhes">
                      {secoes.map((secao, index) => <li key={`secao-${index}`}>{secao}</li>)}
                      {detalhes.map((detalhe, index) => <li key={`detalhe-${index}`}>{detalhe}</li>)}
                    </ul>
                  </details>
                )}

              </li>
            );
          })}
        </ul>
      )}

      <div className="ifm-popup-acoes ifm-history-actions">
        <button type="button" className="ifm-btn ifm-neutro" onClick={carregar} disabled={loading || Boolean(busy)}>
          Atualizar histórico
        </button>
      </div>
    </section>
  );
}

export default HistoryManager;
