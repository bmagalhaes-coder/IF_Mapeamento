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
    <section aria-label="Histórico de atualizações">
      <p className="ifm-dica">
        O histórico mantém as 100 alterações mais recentes. Exclusões de salas e pop-ups podem ser restauradas enquanto seus registros permanecerem nessa lista. Ao ultrapassar o limite, os registros mais antigos deixam de ser recuperáveis.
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
        <ol className="ifm-historico-lista">
          {items.map((item) => {
            const popups = Object.keys(item.recoverable_popups || {});
            const salas = popups.length ? [] : Object.keys(item.recoverable_rooms || {});
            return (
              <li key={item.id} className="ifm-bloco" style={{ marginBottom: 12 }}>
                <div className="ifm-historico-cabecalho">
                  <strong>{item.description || rotuloAcao(item.action)}</strong>
                  <span>{formatarData(item.created_at)}</span>
                </div>
                <p className="ifm-dica">
                  {rotuloAcao(item.action)} · revisão {item.revision}
                  {item.actor_email ? ` · ${item.actor_email}` : ''}
                </p>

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
