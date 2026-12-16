import { useState } from 'react';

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

  function restore() {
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
      KEYS.forEach((key) => localStorage.removeItem(key));
      const frame = document.getElementById('legacy-site-frame');
      if (frame?.contentWindow) frame.contentWindow.location.reload();
      setMessage('Configuração-base do IFMA 2026 restaurada neste dispositivo. O painel será atualizado.');
      setPhrase('');
    } catch (error) {
      setMessage(`Não foi possível restaurar: ${error.message || String(error)}`);
      setBusy(false);
    }
  }

  return (
    <section aria-label="Restaurar configurações de fábrica">
      <div className="ifm-tela-aviso erro">
        <strong>Atenção: esta ação não pode ser desfeita.</strong>
        <p>Serão removidas as alterações administrativas locais de salas, posições, corredores, paredes e pop-ups. O mapa voltará aos arquivos e dados originais do IFMA 2026.</p>
        <p>As contas autorizadas, os e-mails cadastrados e os arquivos originais do repositório não serão apagados.</p>
        <p>Esta restauração afeta somente este dispositivo; ela não apaga alterações armazenadas em outros dispositivos.</p>
      </div>
      <fieldset className="ifm-bloco" style={{ marginTop: 16 }}>
        <legend>Confirmação obrigatória</legend>
        <p className="ifm-dica">Para continuar, confirme que está ciente dos riscos e que conversou com os outros administradores. Digite a frase abaixo exatamente como aparece:</p>
        <blockquote className="ifm-reset-agreement">&gt; eu estou ciente dos riscos e falei com os outros administradores, por fim concordamos em restaurar o site às configurações de fábrica, o que significa fazer ele voltar a ser o que era em 2026</blockquote>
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
