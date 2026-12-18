import './admin-legacy.css';
import RoomManager from './RoomManager';
import PopupCreator from './PopupCreator';
import PopupManager from './PopupManager';
import ElementManager from './ElementManager';
import FactoryReset from './FactoryReset';
import HistoryManager from './HistoryManager';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  getAuthorizedUsers,
  addAuthorizedUser,
  removeAuthorizedUser,
} from '../../services/authorizedUsersService';

const menuItems = [
  ['Editar sala existente', 'Altere textos, horários e posição.'],
  ['Criar uma nova sala', 'Cadastre uma sala que ainda não existe.'],
  ['Criar pop-up', 'Crie a área de abertura e configure a janela ampliada do mapa.'],
  ['Editar pop-up', 'Edite botões, janelas e escalas.'],
  ['Editar corredores', 'Altere corredores cadastrados.'],
  ['Criar corredor', 'Adicione um corredor ao mapa.'],
  ['Editar paredes', 'Altere paredes cadastradas.'],
  ['Criar parede', 'Adicione uma parede ao mapa.'],
  ['Histórico de atualizações', 'Consulte alterações e responsáveis.'],
  ['E-mails autorizados', 'Controle quem pode acessar a administração.'],
  ['Restaurar configurações de fábrica', 'Restaure a configuração-base do IFMA.'],
  ['Sair da conta Google', 'Encerre sua sessão administrativa.'],
];

function AdminDashboard({ role, onClose }) {
  const [screen, setScreen] = useState(() => {
    try {
      const saved = sessionStorage.getItem('ifm-admin-dashboard-screen');
      const allowed = [
        'menu', 'rooms', 'room-create', 'popup-create', 'popup-edit',
        'corridors-edit', 'corridors-create', 'walls-edit', 'walls-create',
        'factory-reset', 'users', 'history',
      ];
      return allowed.includes(saved) ? saved : 'menu';
    } catch {
      return 'menu';
    }
  });
  const [currentEmail, setCurrentEmail] = useState('');
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [savingUser, setSavingUser] = useState(false);
  const [email, setEmail] = useState('');
  const [userRole, setUserRole] = useState('editor');
  const [userMessage, setUserMessage] = useState('');
  const [userError, setUserError] = useState(false);

  const [pendingFeature, setPendingFeature] = useState('');
  const [roomDetailOpen, setRoomDetailOpen] = useState(false);
  const [roomBackSignal, setRoomBackSignal] = useState(0);
  const [roomDirty, setRoomDirty] = useState(false);
  const [popupDirty, setPopupDirty] = useState(false);
  const [popupDetailOpen, setPopupDetailOpen] = useState(false);
  const [popupBackSignal, setPopupBackSignal] = useState(0);
  const [elementDetailOpen, setElementDetailOpen] = useState(false);
  const [elementBackSignal, setElementBackSignal] = useState(0);

  // Mantém a tela administrativa atual durante uma suspensão/recriação
  // da página pelo navegador ao alternar entre abas.
  useEffect(() => {
    try {
      sessionStorage.setItem('ifm-admin-dashboard-screen', screen);
    } catch { /* O painel funciona normalmente sem armazenamento de sessão. */ }
  }, [screen]);

  async function loadUsers() {
    setLoadingUsers(true);
    setUserMessage('');
    setUserError(false);

    try {
      const data = await getAuthorizedUsers();
      setUsers(data || []);
    } catch (error) {
      setUserMessage(`Erro ao consultar os e-mails: ${error.message}`);
      setUserError(true);
    } finally {
      setLoadingUsers(false);
    }
  }

  useEffect(() => {
    supabase?.auth.getUser().then(({ data, error }) => {
      if (!error) setCurrentEmail(data.user?.email?.toLowerCase() || '');
    });
  }, []);

  function voltarTela() {
    if (screen === 'popup-edit' && popupDetailOpen) {
      setPopupBackSignal((valor) => valor + 1); return;
    }
    if (['corridors-edit', 'walls-edit'].includes(screen) && elementDetailOpen) {
      setElementBackSignal((valor) => valor + 1); return;
    }
    if (screen === 'popup-edit' && popupDirty && !window.confirm('Você fez alterações no pop-up que ainda não foram salvas neste dispositivo. Voltar agora descartará essas alterações. Deseja continuar?')) return;
    if ((screen === 'rooms' || screen === 'room-create') && roomDetailOpen) {
      setRoomBackSignal((valor) => valor + 1); return;
    }
    setRoomDetailOpen(false); setPopupDetailOpen(false); setElementDetailOpen(false);
    setScreen('menu'); setPendingFeature('');
  }

  const handleRoomDetailChange = useCallback((aberto) => {
    setRoomDetailOpen(aberto);
    if (!aberto) {
      setRoomDirty(false);
      setScreen((atual) => (atual === 'room-create' ? 'menu' : atual));
    }
  }, []);

  useEffect(() => {
    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      voltarTela();
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [screen, popupDirty, roomDetailOpen]);

  // Teclas pressionadas dentro dos mini mapas (iframes) não chegam à janela
  // React. Encaminha Escape desses documentos para o mesmo fluxo de retorno.
  useEffect(() => {
    const panel = document.getElementById('ifm-admin-panel');
    if (!panel) return undefined;
    const attached = new Map();
    const parentWindow = window;
    const attach = (iframe) => {
      if (attached.has(iframe)) return;
      const forwardEscape = (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        parentWindow.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape', bubbles: true, cancelable: true,
        }));
      };
      const onLoad = () => {
        iframe.contentWindow?.addEventListener('keydown', forwardEscape, true);
      };
      iframe.contentWindow?.addEventListener('keydown', forwardEscape, true);
      iframe.addEventListener('load', onLoad);
      attached.set(iframe, { forwardEscape, onLoad });
    };
    const scan = () => panel.querySelectorAll('iframe').forEach(attach);
    const observer = new MutationObserver(scan);
    observer.observe(panel, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      attached.forEach(({ forwardEscape, onLoad }, iframe) => {
        iframe.contentWindow?.removeEventListener('keydown', forwardEscape, true);
        iframe.removeEventListener('load', onLoad);
      });
      attached.clear();
    };
  }, [screen]);

  // O modo escuro é controlado pela página legada dentro do iframe.
  // Espelha a classe no documento React para que o painel administrativo
  // acompanhe a troca de tema sem precisar recarregar a página.
  useEffect(() => {
    const iframe = document.getElementById('legacy-site-frame');
    let observer;
    const syncTheme = () => {
      try {
        const dark = iframe?.contentDocument?.body?.classList.contains('modo-escuro')
          ?? localStorage.getItem('modoEscuro') === 'ativo';
        document.body.classList.toggle('modo-escuro', Boolean(dark));
      } catch {
        document.body.classList.toggle('modo-escuro', localStorage.getItem('modoEscuro') === 'ativo');
      }
    };
    const observeTheme = () => {
      observer?.disconnect();
      syncTheme();
      try {
        const body = iframe?.contentDocument?.body;
        if (!body) return;
        observer = new MutationObserver(syncTheme);
        observer.observe(body, { attributes: true, attributeFilter: ['class'] });
      } catch { /* O tema salvo ainda é sincronizado pelo localStorage. */ }
    };
    iframe?.addEventListener('load', observeTheme);
    observeTheme();
    window.addEventListener('storage', syncTheme);
    return () => {
      iframe?.removeEventListener('load', observeTheme);
      window.removeEventListener('storage', syncTheme);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (screen === 'users') {
      loadUsers();
    }
  }, [screen, role]);

  function openUsers() {
    setEmail('');
    setUserRole('editor');
    setUserMessage('');
    setUserError(false);
    setScreen('users');
  }

  async function handleAddUser(event) {
    event.preventDefault();

    if (role !== 'admin') return;

    setSavingUser(true);
    setUserMessage('');
    setUserError(false);

    try {
      await addAuthorizedUser(email, userRole);
      setEmail('');
      setUserRole('editor');
      setUserMessage(
        'E-mail autorizado. A pessoa deve entrar usando exatamente essa conta Google.',
      );
      await loadUsers();
    } catch (error) {
      setUserMessage(`Não foi possível autorizar: ${error.message}`);
      setUserError(true);
    } finally {
      setSavingUser(false);
    }
  }

  async function handleRemoveUser(userEmail) {
    if (role !== 'admin') return;

    const confirmed = window.confirm(
      `Revogar o acesso de ${userEmail}? A pessoa deixará de editar o mapa.`,
    );

    if (!confirmed) return;

    setUserMessage('');
    setUserError(false);

    try {
      await removeAuthorizedUser(userEmail);
      setUserMessage(`Acesso revogado para ${userEmail}.`);
      await loadUsers();
    } catch (error) {
      setUserMessage(`Não foi possível revogar o acesso: ${error.message}`);
      setUserError(true);
    }
  }

  function handleMenuItem(index) {
    if (index === 1) {
      setPendingFeature('');
      // Um sinal antigo de retorno não pode fechar a próxima criação.
      setRoomBackSignal(0);
      try { sessionStorage.removeItem('ifm-room-editor-create'); } catch { /* ignora */ }
      setRoomDetailOpen(true);
      setRoomDirty(false);
      setScreen('room-create');
      return;
    }

    if (index === 2) {
      setPendingFeature('');
      setScreen('popup-create');
      return;
    }

    if (index === 3) {
      setPendingFeature('');
      setPopupDirty(false);
      setScreen('popup-edit');
      return;
    }

    if (index === 8) { setPendingFeature(''); setScreen('history'); return; }
    if (index === 4) { setPendingFeature(''); setScreen('corridors-edit'); return; }
    if (index === 5) { setPendingFeature(''); setScreen('corridors-create'); return; }
    if (index === 6) { setPendingFeature(''); setScreen('walls-edit'); return; }
    if (index === 7) { setPendingFeature(''); setScreen('walls-create'); return; }
    if (index === 10) {
      if (role !== 'admin') {
        window.alert('Somente administradores podem restaurar as configurações de fábrica.');
        return;
      }
      setPendingFeature('');
      setScreen('factory-reset');
      return;
    }

    if (index === 0) {
      setPendingFeature('');
      setRoomBackSignal(0);
      setScreen('rooms');
      return;
    }

    if (index === 9) {
      openUsers();
      return;
    }

    if (index === 11) {
      const confirmed = window.confirm(
        'Tem certeza de que deseja sair da conta? Para acessar novamente será necessário refazer o login.',
      );

      if (confirmed) {
        supabase?.auth.signOut().then(({ error }) => {
          if (error) {
            window.alert(`Não foi possível encerrar a sessão: ${error.message}`);
          } else {
            onClose();
          }
        });
      }

      return;
    }

    setPendingFeature(menuItems[index][0]);
  }

  return (
    <div id="ifm-admin-panel" className="aberto">
      <section
        id="ifm-admin-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ifm-admin-title"
      >
        <header className="ifm-topo">
          {screen !== 'menu' && (
            <button
              type="button"
              className="ifm-x ifm-voltar"
              aria-label="Voltar"
              onClick={voltarTela}
            >
              <span className="ifm-voltar-glyph">‹</span>
            </button>
          )}

          <div className="ifm-topo-texto">
            <h2 id="ifm-admin-title">
              {screen === 'rooms' ? 'Editar Salas Existentes' : screen === 'room-create' ? 'Criar nova sala' : screen === 'popup-create' ? 'Criar pop-up' : screen === 'popup-edit' ? 'Editar pop-up' : screen === 'corridors-edit' ? 'Editar corredores' : screen === 'corridors-create' ? 'Criar corredor' : screen === 'walls-edit' ? 'Editar paredes' : screen === 'walls-create' ? 'Criar parede' : screen === 'factory-reset' ? 'Restaurar configurações de fábrica' : screen === 'history' ? 'Histórico de atualizações' : 'Área administrativa'}
            </h2>
            {screen !== 'users' && screen !== 'history' && screen !== 'popup-create' && !['corridors-edit', 'corridors-create', 'walls-edit', 'walls-create'].includes(screen) && (
              <div id="ifm-admin-sub">
                {screen === 'rooms'
                  ? 'Altere os dados de qualquer sala para manter o site fiel à realidade do campus.'
                  : screen === 'popup-edit'
                    ? 'Altere a janela e o botão invisível dos pop-ups.'
                    : 'Ferramentas de administração do mapa'}
              </div>
            )}
          </div>

          <button
            type="button"
            className="ifm-x ifm-fechar"
            aria-label="Fechar painel"
            onClick={() => {
              if ((screen === 'rooms' || screen === 'room-create') && roomDirty && !window.confirm('Você fez alterações na sala que ainda não foram salvas neste dispositivo. Fechar agora descartará essas alterações. Deseja continuar?')) return;
              if (screen === 'popup-edit' && popupDirty && !window.confirm('Você fez alterações no pop-up que ainda não foram salvas neste dispositivo. Fechar agora descartará essas alterações. Deseja continuar?')) return;
              onClose();
            }}
          >
            <span className="ifm-fechar-glyph">×</span>
          </button>
        </header>

        <main className="ifm-corpo">
          {screen === 'menu' && (
            <>
              <div className="ifm-escolhas">
                {menuItems.map(([title, description], index) => {
                  const restricted = index === 9 || index === 10;
                  const unavailable = ![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(index);

                  return (
                    <button
                      key={title}
                      type="button"
                      className={`ifm-escolha ${
                        restricted || unavailable ? 'ifm-escolha-secundaria' : ''
                      } ${index === 10 ? 'ifm-escolha--restaurar' : ''}`}
                      disabled={unavailable}
                      onClick={() => handleMenuItem(index)}
                      title={
                        unavailable
                          ? 'Esta ferramenta ainda está sendo migrada.'
                          : undefined
                      }
                    >
                      <b>{title}</b>
                      <span>
                        {description}
                        {unavailable ? ' (em migração)' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>

              {pendingFeature && (
                <div className="ifm-tela-aviso" role="status">
                  <strong>{pendingFeature}</strong>
                  <p>
                    Esta ferramenta ainda está sendo migrada do site antigo.
                    Ela não está disponível nesta versão.
                  </p>
                  <button
                    type="button"
                    className="ifm-btn ifm-neutro"
                    onClick={() => setPendingFeature('')}
                  >
                    Entendi
                  </button>
                </div>
              )}
            </>
          )}

          {screen === 'popup-create' && (
            <PopupCreator
              role={role}
              onCancel={() => setScreen('menu')}
            />
          )}

          {screen === 'popup-edit' && (
            <PopupManager role={role} onDirtyChange={setPopupDirty}
              onDetailChange={setPopupDetailOpen} backSignal={popupBackSignal} />
          )}

          {(screen === 'corridors-edit' || screen === 'corridors-create') && (
            <ElementManager type="corredor" mode={screen === 'corridors-create' ? 'create' : 'edit'}
              onDetailChange={setElementDetailOpen} backSignal={elementBackSignal} />
          )}

          {(screen === 'walls-edit' || screen === 'walls-create') && (
            <ElementManager type="parede" mode={screen === 'walls-create' ? 'create' : 'edit'}
              onDetailChange={setElementDetailOpen} backSignal={elementBackSignal} />
          )}

          {screen === 'history' && <HistoryManager />}

          {screen === 'factory-reset' && role === 'admin' && (
            <FactoryReset role={role} />
          )}

          {(screen === 'rooms' || screen === 'room-create') && (
            <RoomManager
              backSignal={roomBackSignal}
              mode={screen === 'room-create' ? 'create' : 'edit'}
              onDetailChange={handleRoomDetailChange}
              onDirtyChange={setRoomDirty}
            />
          )}

          {screen === 'users' && (
            <section id="ifm-users-screen">
              <p className="ifm-dica">
                {role === 'admin'
                  ? 'Autorize servidores a entrar na área administrativa usando seus respectivos e-mails acadêmicos.'
                  : 'Consulte os e-mails autorizados e seus respectivos perfis. Somente administradores podem adicionar ou revogar acessos.'}
              </p>

              <div className="ifm-perfis-info">
                <div className="ifm-perfil-info">
                  <p>
                    <strong>Editor:</strong> pode editar, adicionar e excluir elementos do mapa e dados das salas.
                  </p>
                </div>
                <div className="ifm-perfil-info">
                  <p>
                    <strong>Administrador:</strong> possui as permissões de editor e também pode restaurar configurações e gerenciar e-mails autorizados.
                  </p>
                </div>
              </div>

              {role === 'admin' && (
              <fieldset className="ifm-bloco">
                <legend>Adicionar acesso</legend>

                <form
                  id="ifm-user-add-form"
                  onSubmit={handleAddUser}
                >
                  <div className="ifm-grade largo">
                    <label className="ifm-campo" htmlFor="ifm-user-email">
                      <span>E-mail acadêmico</span>
                      <input
                        id="ifm-user-email"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="ex: servidor@acad.ifma.edu.br"
                        required
                      />
                    </label>

                    <label className="ifm-campo" htmlFor="ifm-user-role">
                      <span>Perfil de acesso</span>
                      <select
                        id="ifm-user-role"
                        value={userRole}
                        onChange={(event) => setUserRole(event.target.value)}
                      >
                        <option value="editor">Editor</option>
                        <option value="admin">Administrador</option>
                      </select>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="ifm-btn ifm-verde"
                    disabled={savingUser}
                  >
                    {savingUser ? 'Autorizando…' : 'Autorizar e-mail'}
                  </button>
                </form>
              </fieldset>
              )}

              {userMessage && (
                <div
                  id="ifm-admin-message"
                  className={userError ? 'erro' : 'ok'}
                  role={userError ? 'alert' : 'status'}
                >
                  {userMessage}
                </div>
              )}

              <fieldset className="ifm-bloco">
                <legend>Contas autorizadas</legend>

                {loadingUsers ? (
                  <p className="ifm-vazio">Carregando contas autorizadas…</p>
                ) : (
                  <ul id="ifm-users-list" className="ifm-acesso-lista">
                    {users.length === 0 ? (
                      <li className="ifm-vazio">
                        Nenhum e-mail autorizado cadastrado.
                      </li>
                    ) : (
                      users.map((user) => (
                        <li className="ifm-acesso-item" key={user.email}>
                          <span className="ifm-acesso-email">
                            {user.email}
                          </span>

                          <div className="ifm-acesso-meta">
                            {user.email.toLowerCase() === currentEmail && (
                              <span className="ifm-dica">Sua conta</span>
                            )}

                            <span
                              className={`ifm-tag ${
                                user.role === 'admin'
                                  ? 'ifm-tag-terreo'
                                  : 'ifm-tag-primeiro'
                              }`}
                            >
                              {user.role === 'admin'
                                ? 'Administrador'
                                : 'Editor'}
                            </span>

                            {user.email.toLowerCase() !== currentEmail && role === 'admin' && (
                              <button
                                type="button"
                                className="ifm-btn ifm-neutro ifm-mini"
                                onClick={() => handleRemoveUser(user.email)}
                              >
                                Revogar
                              </button>
                            )}
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                )}

              </fieldset>
            </section>
          )}
        </main>


      </section>
    </div>
  );
}

export default AdminDashboard;
