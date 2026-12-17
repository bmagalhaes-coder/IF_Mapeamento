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
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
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
  rooms: 'Salas',
  room: 'Sala',
  corridors: 'Corredores',
  corridor: 'Corredor',
  walls: 'Paredes',
  wall: 'Parede',
  popups: 'Pop-ups',
  popup: 'Pop-up',
};

function limparCaminhoExibido(value) {
  return String(value ?? '').replace(/(?:^|\\/)imagens\\//gi, '').trim();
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
  if (Array.isArray(value)) {
    return value.flatMap((item) => resumirDetalhes(item));
  }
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
      return [`${label}: ${String(item)}`];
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

  useEffect(() => {
    carregar();
  }, []);

  async function recuperarSala(item, nome) {
    const chave = `${item.id}:sala:${nome}`;
    if (!window.confirm(`Restaurar a sala “${nome}” e suas posições nos mapas e pop-ups?`)) return;
    setBusy(chave);
    setMessage('');
    try {
      await restoreDeletedRoom(item.id, nome);
      setMessage(`Sala “${nome}” restaurada com seus elementos vinculados.`);
      await carregar();
    } catch (err) {
      setMessage(`Não foi possível restaurar a sala: ${err.message || String(err)}`);
      setError(true);
    } finally {
      setBusy('');
    }
  }

  async function recuperarPopup(item, id, nomePopup = id) {
    const chave = `${item.id}:popup:${id}`;
    if (!window.confirm(`Restaurar o pop-up “${nomePopup}” e todas as salinhas, paredes, corredores e botões internos?`)) return;
    setBusy(chave);
    setMessage('');
    try {
      await restoreDeletedPopup(item.id, id);
      setMessage(`Pop-up “${nomePopup}” e seus elementos internos restaurados.`);
      await carregar();
    } catch (err) {
      setMessage(`Não foi possível restaurar o pop-up: ${err.message || String(err)}`);
      setError(true);
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="ifm-historico-tela" aria-label="Histórico de atualizações">
      <header className="ifm-historico-intro">
        <div>
          <h3>Histórico de edições</h3>
          <p>Consulte quem alterou o mapa, quando a edição aconteceu e quais áreas foram afetadas.</p>
        </div>
        <span className="ifm-historico-contagem">{items.length} de 100 registros</span>
      </header>
      <p className="ifm-historico-aviso">
        As 100 alterações mais recentes ficam disponíveis. Exclusões de salas e pop-ups podem ser restauradas enquanto seus registros permanecerem nesta lista.
      </p>

      {message && (
        <div className={`ifm-tela-aviso ${error ? 'erro' : ''}`} role={error ? 'alert' : 'status'}>
          {message}
        </div>
      )}

      <div className="ifm-rodape-botoes" style={{ marginBottom: 12 }}>
        <button type="button" className="ifm-btn ifm-neutro" onClick={carregar} disabled={loading || Boolean(busy)}>
          Atualizar histórico
        </button>
      </div>

      {loading ? (
        <p className="ifm-dica">Carregando histórico do Supabase…</p>
      ) : items.length === 0 ? (
        <p className="ifm-dica">Nenhuma alteração registrada ainda.</p>
      ) : (
        <ol className="ifm-acesso-lista ifm-historico-lista">
          {items.map((item) => {
            const popups = Object.keys(item.recoverable_popups || {});
            const salas = popups.length ? [] : Object.keys(item.recoverable_rooms || {});
            const secoes = listarSecoes(item.changed_sections);
            const detalhes = resumirDetalhes(item.details);
            return (
              <li key={item.id} className="ifm-historico-item">
                <div className="ifm-historico-topo">
                  <strong className="ifm-historico-acao">
                    {item.description || rotuloAcao(item.action)}
                  </strong>
                  <time className="ifm-historico-data" dateTime={item.created_at || undefined}>
                    {formatarData(item.created_at)}
                  </time>
                </div>

                <div className="ifm-historico-identificacao">
                  <span className="ifm-historico-responsavel">
                    <span className="ifm-historico-icone" aria-hidden="true">●</span>
                    <span><strong>Responsável</strong>{item.actor_email || 'E-mail não registrado neste histórico'}</span>
                  </span>
                  <span className="ifm-historico-tipo">{rotuloAcao(item.action)}</span>
                  <span className="ifm-historico-revisao">Revisão {item.revision ?? '—'} · #{item.id}</span>
                </div>

                {(secoes.length > 0 || detalhes.length > 0) && (
                  <details className="ifm-historico-expansivel">
                    <summary>
                      Ver áreas modificadas e detalhes
                    </summary>
                    <div className="ifm-historico-detalhes">
                      {secoes.length > 0 && (
                        <div>
                          <strong>Áreas modificadas</strong>
                          <ul>
                            {secoes.map((secao, index) => <li key={`${secao}-${index}`}>{secao}</li>)}
                          </ul>
                        </div>
                      )}
                      {detalhes.length > 0 && (
                        <div>
                          <strong>Detalhes da edição</strong>
                          <ul>
                            {detalhes.map((detalhe, index) => <li key={`${detalhe}-${index}`}>{detalhe}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>
                  </details>
                )}

                {salas.length > 0 && (
                  <div className="ifm-historico-recuperacao">
                    <strong>Salas removidas</strong>
                    {salas.map((nome) => (
                      <button
                        key={nome}
                        type="button"
                        className="ifm-btn ifm-neutro"
                        disabled={Boolean(busy)}
                        onClick={() => recuperarSala(item, nome)}
                      >
                        {busy === `${item.id}:sala:${nome}` ? 'Restaurando…' : `Restaurar sala: ${nome}`}
                      </button>
                    ))}
                  </div>
                )}

                {popups.length > 0 && (
                  <div className="ifm-historico-recuperacao">
                    <strong>Pop-ups removidos</strong>
                    {popups.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className="ifm-btn ifm-neutro"
                        disabled={Boolean(busy)}
                        onClick={() => recuperarPopup(item, id, item.recoverable_popups?.[id]?.popup?.nome || id)}
                      >
                        {busy === `${item.id}:popup:${id}` ? 'Restaurando…' : `Restaurar pop-up: ${item.recoverable_popups?.[id]?.popup?.nome || id}`}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default HistoryManager;
