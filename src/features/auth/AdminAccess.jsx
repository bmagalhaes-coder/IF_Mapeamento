
import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import AdminDashboard from '../admin/AdminDashboard';

function AdminAccess() {
  const [isOpen, setIsOpen] = useState(() => {
    try {
      return sessionStorage.getItem('ifm-admin-panel-open') === 'true';
    } catch {
      return false;
    }
  });
  const [isRoomHighlighted, setIsRoomHighlighted] = useState(false);
  const [isIntroVisible, setIsIntroVisible] = useState(true);
  // Só libera o botão depois do aviso explícito de que a tela de abertura terminou.
  const [isIntroFinished, setIsIntroFinished] = useState(false);
  const [isSearchPage, setIsSearchPage] = useState(false);
  const [isLegacyReady, setIsLegacyReady] = useState(false);
  const [session, setSession] = useState(null);
  const [authStatus, setAuthStatus] = useState('loading');
  const [role, setRole] = useState(null);
  const [error, setError] = useState('');

  // Preserva a abertura do painel se o navegador suspender ou recarregar
  // a página ao alternar entre abas. O estado é limitado à sessão da aba.
  useEffect(() => {
    try {
      if (isOpen) sessionStorage.setItem('ifm-admin-panel-open', 'true');
      else {
        sessionStorage.removeItem('ifm-admin-panel-open');
        sessionStorage.removeItem('ifm-admin-dashboard-screen');
      }
    } catch { /* O painel continua funcionando sem armazenamento de sessão. */ }
  }, [isOpen]);

  // Mantém o tema do painel de autenticação alinhado ao botão de modo escuro
  // que existe dentro do mapa legado.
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
      } catch { /* Mantém o tema salvo como alternativa. */ }
    };
    iframe?.addEventListener('load', observeTheme);
    observeTheme();
    return () => {
      iframe?.removeEventListener('load', observeTheme);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!isOpen || authStatus === 'authorized') return undefined;
    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setIsOpen(false);
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isOpen, authStatus]);

  // A página antiga avisa antes de navegar para a pesquisa, evitando que
  // o botão apareça durante o carregamento da nova página.
  useEffect(() => {
    function handleLegacyMessage(event) {
      if (event.source !== document.getElementById('legacy-site-frame')?.contentWindow) return;

      if (event.data?.type === 'IFM_INTRO_STARTED') {
        setIsIntroVisible(true);
        setIsIntroFinished(false);
        return;
      }

      if (event.data?.type === 'IFM_INTRO_FINISHED') {
        // Não confia apenas na mensagem: confirma no documento atual que
        // a cortina realmente saiu do layout. Isso evita liberar o botão
        // durante uma transição ou por uma mensagem recebida fora de hora.
        const iframe = document.getElementById('legacy-site-frame');
        const doc = iframe?.contentDocument;
        const intro = doc?.querySelector('.tela-logo');
        const introActive = doc?.body?.classList.contains('tela-logo-ativa');
        const introStillDisplayed = intro
          && doc.defaultView.getComputedStyle(intro).display !== 'none';

        if (introActive || introStillDisplayed) return;

        setIsIntroVisible(false);
        setIsIntroFinished(true);
        return;
      }

      if (event.data?.type === 'IFM_NAVIGATING_SEARCH') {
        setIsLegacyReady(false);
        setIsSearchPage(true);
      }
    }
    window.addEventListener('message', handleLegacyMessage);
    return () => window.removeEventListener('message', handleLegacyMessage);
  }, []);

  // Mantém o botão administrativo sincronizado com o destaque de salas
  // que é controlado pela página antiga dentro do iframe.
  useEffect(() => {
    const iframe = document.getElementById('legacy-site-frame');
    if (!iframe) return undefined;

    let observer;

    function observeLegacyPage() {
      observer?.disconnect();

      try {
        const doc = iframe.contentDocument;
        // A primeira chamada pode ocorrer enquanto o HTML ainda está sendo
        // montado. Espera o load do iframe para não liberar o botão antes
        // de a tela de abertura e seus scripts estarem prontos.
        if (!doc?.body || doc.readyState !== 'complete') return;

        const update = () => {
          const button = doc.getElementById('btnVoltarNormal');
          const highlighted =
            !!button && doc.defaultView.getComputedStyle(button).display !== 'none';

          const intro = doc.querySelector('.tela-logo');
          const isSearch = doc.defaultView.location.pathname.endsWith('/pesquisa.html');
          // A página do 1º andar não possui tela de abertura/logo.
          // Ausência do elemento significa que não há introdução visível.
          // A classe no body permanece ativa durante todo o fade da cortina.
          // O sinal explícito do script de abertura também cobre a transição
          // entre o carregamento do iframe e a primeira atualização do observer.
          const introStyle = intro ? doc.defaultView.getComputedStyle(intro) : null;
          const introActive = doc.body.classList.contains('tela-logo-ativa');
          // Considera a cortina presente até ela realmente sair do layout
          // (display:none) e a classe que bloqueia a página ser removida.
          // Opacidade zero durante o fade NÃO libera o botão.
          const introVisible = introActive || (!!intro && introStyle.display !== 'none');

          setIsRoomHighlighted(highlighted);
          setIsIntroVisible(introVisible);
          // No primeiro andar não há tela de abertura. No térreo, a
          // simples ausência visual do elemento não basta: a liberação
          // antecipada só é permitida quando o HTML confirma que a logo já
          // foi exibida nesta sessão. Na primeira visita, aguardamos a
          // mensagem IFM_INTRO_FINISHED enviada ao fim da animação.
          const introWasAlreadyShown =
            doc.documentElement.classList.contains('logo-ja-mostrada');
          if (introVisible) {
            // Se a cortina estiver presente (inclusive durante o fade),
            // o botão precisa continuar bloqueado mesmo após navegar entre páginas.
            setIsIntroFinished(false);
          } else if (
            isSearch ||
            doc.defaultView.location.pathname.endsWith('/primeiro_andar.html') ||
            (intro && introStyle?.display === 'none' && introWasAlreadyShown)
          ) {
            // Só libera sem elemento de abertura nas páginas que realmente
            // não possuem cortina (1º andar/pesquisa). No mapa inicial,
            // exige a confirmação de que a logo já terminou nesta sessão.
            setIsIntroFinished(true);
          } else {
            // Se o mapa inicial ainda não confirmou o fim da cortina,
            // mantém o botão oculto mesmo que o elemento esteja ausente
            // temporariamente durante a montagem do documento.
            setIsIntroFinished(false);
          }
          setIsSearchPage(isSearch);
          setIsLegacyReady(true);
        };

        observer = new MutationObserver(update);
        observer.observe(doc.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden'],
        });

        update();
      } catch (error) {
        console.warn('Não foi possível sincronizar o botão administrativo:', error);
      }
    }

    iframe.addEventListener('load', observeLegacyPage);
    observeLegacyPage();

    return () => {
      iframe.removeEventListener('load', observeLegacyPage);
      observer?.disconnect();
    };
  }, []);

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

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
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
        setError(
          'Não foi possível verificar sua autorização. Verifique a conexão e tente novamente.',
        );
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
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (signInError) setError(signInError.message);
  }

  async function handleCloseUnauthorized() {
    // Encerra apenas a sessão do IF Mapeamento. A conta Google do usuário
    // continua conectada no navegador; ao reabrir, será exibido o login.
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      setError(signOutError.message);
      return;
    }

    setRole(null);
    setSession(null);
    setAuthStatus('signed-out');
    setIsOpen(false);
  }

  return (
    <section className={`admin-entry ${(isLegacyReady && isIntroFinished && !isRoomHighlighted && !isIntroVisible && !isSearchPage) ? "admin-entry--visible" : "admin-entry--hidden"}`}>
      <button
        className="admin-entry__trigger"
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls="admin-access-panel"
      >
        Acesso administrativo
      </button>

      {isOpen && authStatus === 'authorized' && (
        <AdminDashboard
          role={role}
          onClose={() => setIsOpen(false)}
        />
      )}

      {isOpen && authStatus !== 'authorized' && authStatus !== 'checking-role' && authStatus !== 'loading' && (
        <div className={`admin-panel ${authStatus === "signed-out" ? "admin-panel--auth" : ""}`} id="admin-access-panel">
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

          {authStatus === 'unconfigured' && (
            <p className="admin-panel__message">
              A conexão com o Supabase precisa ser configurada antes do acesso administrativo.
            </p>
          )}

          {authStatus === 'loading' && (
            <p className="admin-panel__message">Verificando sessão…</p>
          )}

          {authStatus === 'signed-out' && (
            <section className="admin-panel__auth-card" role="dialog" aria-modal="true" aria-labelledby="admin-auth-title">
              <div className="admin-panel__auth-mark">
                <img src="/legacy/imagens/if.png" alt="IFMA" />
              </div>

              <h2 id="admin-auth-title">Acesso administrativo</h2>

              <p className="admin-panel__message">
                Faça login com uma conta autorizada para ter acesso aos mecanismos de edição.
              </p>

              <button
                className="admin-panel__google"
                type="button"
                onClick={handleGoogleSignIn}
              >
                <span aria-hidden="true">G</span> Entrar com Google
              </button>

              <button
                className="admin-panel__secondary"
                type="button"
                onClick={() => setIsOpen(false)}
              >
                Cancelar
              </button>
            </section>
          )}

          {authStatus === 'checking-role' && (
            <p className="admin-panel__message">
              Verificando sua autorização…
            </p>
          )}

          {authStatus === 'unauthorized' && (
            <section
              className="admin-panel__auth-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-denied-title"
            >
              <div className="admin-panel__auth-mark">
                <img src="/legacy/imagens/if.png" alt="IFMA" />
              </div>

              <h2 id="admin-denied-title">Conta sem autorização</h2>

              <p className="admin-panel__message">
                Esta conta Google não está cadastrada na lista de e-mails autorizados do IF Mapeamento.
              </p>

              <button
                className="admin-panel__secondary"
                type="button"
                onClick={handleCloseUnauthorized}
              >
                Fechar
              </button>
            </section>
          )}

          {authStatus === 'error' && (
            <p className="admin-panel__error">{error}</p>
          )}

          {error && authStatus !== 'error' && (
            <p className="admin-panel__error">{error}</p>
          )}
        </div>
      )}
    </section>
  );
}

export default AdminAccess;
