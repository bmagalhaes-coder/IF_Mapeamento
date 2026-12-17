import { useState } from 'react';
import { restoreFactoryState } from '../../services/siteStateService';

const PHRASE = 'eu estou ciente dos riscos e falei com os outros administradores, por fim concordamos em restaurar o site às configurações de fábrica, o que significa fazer ele voltar a ser o que era em 2026';
const KEYS = [
  'ifm-admin-room-overrides',
  'ifm-admin-map-elements',
  'ifm-admin-popup-scales',
  'ifm-admin-popup-triggers',
  'ifm-admin-popup-deleted',
];

function FactoryReset({ role }) {
  const [phrase, setPhrase] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function restore() {
    if (role !== 'admin') {
      setMessage('Somente administradores podem restaurar as configurações de fábrica.');
      return;
    }
    if (phrase.trim() !== PHRASE) {
      setMessage('Digite a frase completa, exatamente como foi solicitada, para confirmar.');
      return;
    }
    const confirmed = window.confirm(
      'Última confirmação: todas as alterações administrativas salvas neste dispositivo serão descartadas. O mapa voltará à configuração-base do IFMA 2026. As contas autorizadas e os arquivos originais serão preservados. Deseja continuar?',
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      await restoreFactoryState();
      setMessage('Configuração-base do IFMA 2026 restaurada no Supabase. O mapa será atualizado em todos os dispositivos. O histórico e as contas autorizadas foram preservados.');
      setPhrase('');
    } catch (error) {
      setMessage(`Não foi possível restaurar no Supabase: ${error.message || String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Restaurar configurações de fábrica">
      <div className="ifm-tela-aviso erro">
        <strong>Atenção: esta ação não pode ser desfeita.</strong>
        <p>Serão removidas as alterações administrativas compartilhadas de salas, posições, corredores, paredes e pop-ups em todos os dispositivos. O mapa voltará à configuração-base do IFMA 2026.</p>
        <p>As contas autorizadas, os e-mails cadastrados e os arquivos originais do repositório não serão apagados.</p>
        <p>A restauração será aplicada a todos os dispositivos. O histórico de alterações e a configuração original de fábrica são mantidos separadamente.</p>
      </div>
      <fieldset className="ifm-bloco" style={{ marginTop: 16 }}>
        <legend>Confirmação obrigatória</legend>
        <p className="ifm-dica">Para continuar, confirme que está ciente dos riscos e que conversou com os outros administradores. Digite a frase abaixo exatamente como aparece:</p>
        <blockquote className="ifm-reset-phrase">{PHRASE}</blockquote>
        <label className="ifm-campo">
          <span>Frase de confirmação</span>
          <textarea rows="4" value={phrase} onChange={(event) => setPhrase(event.target.value)} />
        </label>
      </fieldset>
      {message && <div className="ifm-tela-aviso" role="status">{message}</div>}
      <div className="ifm-rodape-botoes">
        <button type="button" className="ifm-btn ifm-perigo" disabled={busy} onClick={restore}>{busy ? 'Restaurando…' : 'Confirmar restauração'}</button>
      </div>
    </section>
  );
}

export default FactoryReset;
