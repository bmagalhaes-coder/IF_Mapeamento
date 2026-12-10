import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

function AdminAccess() {
  const [isOpen, setIsOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [authStatus, setAuthStatus] = useState('loading');
  const [role, setRole] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthStatus('unconfigured');
      return undefined;
    }

    let active = true;

    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) {
        setError(sessionError.message);
        setAuthStatus('error');
        return;
      }
      setSession(data.session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;

    if (!session) {
      setRole(null);
      setError('');
      setAuthStatus(isSupabaseConfigured ? 'signed-out' : 'unconfigured');
      return () => {
        active = false;
      };
    }

    setAuthStatus('checking-role');
    supabase.rpc('get_my_authorized_role').then(({ data, error: roleError }) => {
      if (!active) return;

      if (roleError) {
        setError('Não foi possível verificar sua autorização. A configuração de acesso ainda precisa ser concluída.');
        setAuthStatus('error');
        return;
      }

      if (data !== 'admin' && data !== 'editor') {
        setRole(null);
        setAuthStatus('unauthorized');
        return;
      }

      setRole(data);
      setAuthStatus('authorized');
    });

    return () => {
      active = false;
    };
  }, [session]);

  async function handleGoogleSignIn() {
    setError('');
    const { error: signInError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });

    if (signInError) setError(signInError.message);
  }

  async function handleSignOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
    else {
      setRole(null);
      setAuthStatus('signed-out');
    }
  }

  return (
    <section className="admin-entry">
      <button
        className="admin-entry__trigger"
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls="admin-access-panel"
      >
        Acesso administrativo
      </button>

      {isOpen && (
        <div className="admin-panel" id="admin-access-panel">
          <div className="admin-panel__heading">
            <h2>Acesso administrativo</h2>
            <button
              className="admin-panel__close"
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Fechar acesso administrativo"
            >
              ×
            </button>
          </div>

          {!isSupabaseConfigured && (
            <p className="admin-panel__message">
              A conexão com o Supabase precisa ser configurada antes do acesso administrativo.
            </p>
          )}

          {authStatus === 'loading' && (
            <p className="admin-panel__message">Verificando sessão…</p>
          )}

          {authStatus === 'signed-out' && (
            <>
              <p className="admin-panel__message">
                Entre com sua conta Google. Somente e-mails previamente autorizados poderão acessar a administração.
              </p>
              <button className="admin-panel__google" type="button" onClick={handleGoogleSignIn}>
                Entrar com Google
              </button>
            </>
          )}

          {authStatus === 'checking-role' && (
            <p className="admin-panel__message">Verificando sua autorização…</p>
          )}

          {authStatus === 'authorized' && (
            <div className="admin-panel__authorized">
              <strong>Acesso autorizado</strong>
              <p>
                Conta: {session?.user?.email}
                <br />
                Perfil: {role === 'admin' ? 'Administrador' : 'Editor'}
              </p>
              <p className="admin-panel__message">
                A autenticação foi validada. As ferramentas administrativas serão disponibilizadas nas próximas etapas.
              </p>
              <button className="admin-panel__secondary" type="button" onClick={handleSignOut}>
                Sair da conta
              </button>
            </div>
          )}

          {authStatus === 'unauthorized' && (
            <div className="admin-panel__denied">
              <strong>Conta sem autorização</strong>
              <p>Esta conta Google não está cadastrada na lista de e-mails autorizados do IF Mapeamento.</p>
              <button className="admin-panel__secondary" type="button" onClick={handleSignOut}>
                Sair da conta
              </button>
            </div>
          )}

          {authStatus === 'error' && <p className="admin-panel__error">{error}</p>}
          {error && authStatus !== 'error' && <p className="admin-panel__error">{error}</p>}
        </div>
      )}
    </section>
  );
}

export default AdminAccess;
