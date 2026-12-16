import './admin-legacy.css';
import RoomManager from './RoomManager';
import PopupCreator from './PopupCreator';
import PopupManager from './PopupManager';

import { useEffect, useState } from 'react';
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
  const [screen, setScreen] = useState('menu');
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

  useEffect(() => {
    if (screen === 'users' && role === 'admin') {
      loadUsers();
    }
  }, [screen, role]);

  function openUsers() {
    if (role !== 'admin') return;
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
      setRoomDirty(false);
      setRoomDetailOpen(false);
      setScreen('rooms-create');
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

    if (index === 0) {
      setPendingFeature('');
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
              onClick={() => {
                if (screen === 'popup-edit' && popupDirty && !window.confirm('Você fez alterações no pop-up que ainda não foram salvas neste dispositivo. Voltar agora descartará essas alterações. Deseja continuar?')) return;
                if (screen === 'rooms-create') {
                  if (roomDirty && !window.confirm('Você preencheu dados da nova sala que ainda não foram salvos neste dispositivo. Voltar agora descartará essas informações. Deseja continuar?')) return;
                  setRoomDirty(false);
                  setRoomDetailOpen(false);
                  setScreen('menu');
                  return;
                }
                if (screen === 'rooms' && roomDetailOpen) {
                  setRoomBackSignal((valor) => valor + 1);
                  return;
                }

                setRoomDetailOpen(false);
                setScreen('menu');
                setPendingFeature('');
              }}
            >
              <span className="ifm-voltar-glyph">‹</span>
            </button>
          )}

          <div className="ifm-topo-texto">
            <h2 id="ifm-admin-title">
              {screen === 'rooms' ? 'Editar Salas Existentes' : screen === 'rooms-create' ? 'Criar nova sala' : screen === 'popup-create' ? 'Criar pop-up' : screen === 'popup-edit' ? 'Editar pop-up' : 'Área administrativa'}
            </h2>
            {screen !== 'users' && screen !== 'popup-create' && (
              <div id="ifm-admin-sub">
                {screen === 'rooms' || screen === 'rooms-create'
                  ? (screen === 'rooms-create' ? 'Preencha os dados e as posições da nova sala.' : 'Altere os dados de qualquer sala para manter o site fiel à realidade do campus.')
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
              if ((screen === 'rooms' || screen === 'rooms-create') && roomDirty && !window.confirm(screen === 'rooms-create' ? 'Você preencheu dados da nova sala que ainda não foram salvos neste dispositivo. Fechar agora descartará essas informações. Deseja continuar?' : 'Você fez alterações na sala que ainda não foram salvas neste dispositivo. Fechar agora descartará essas alterações. Deseja continuar?')) return;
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
                  const unavailable = ![0, 1, 2, 3, 9, 11].includes(index);

                  return (
                    <button
                      key={title}
                      type="button"
                      className={`ifm-escolha ${
                        restricted || unavailable ? 'ifm-escolha-secundaria' : ''
                      }`}
                      disabled={
                        (restricted && role !== 'admin') || unavailable
                      }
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
            <PopupManager role={role} onDirtyChange={setPopupDirty} />
          )}

          {(screen === 'rooms' || screen === 'rooms-create') && (
            <RoomManager
              backSignal={roomBackSignal}
              createNew={screen === 'rooms-create'}
              onDetailChange={(aberto) => {
                setRoomDetailOpen(aberto);
                if (!aberto) setRoomDirty(false);
              }}
              onDirtyChange={setRoomDirty}
            />
          )}

          {screen === 'users' && role === 'admin' && (
            <section id="ifm-users-screen">
              <p className="ifm-dica">
                Autorize servidores a entrar na área administrativa usando
                seus respectivos e-mails acadêmicos.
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

                          {user.email.toLowerCase() ===
                          currentEmail ? (
                            <span className="ifm-dica">Sua conta</span>
                          ) : (
                            <button
                              type="button"
                              className="ifm-btn ifm-neutro ifm-mini"
                              onClick={() => handleRemoveUser(user.email)}
                            >
                              Revogar
                            </button>
                          )}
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
