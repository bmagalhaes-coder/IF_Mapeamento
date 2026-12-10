import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from './lib/supabase';
import { getFloors } from './services/mapService';
import AdminAccess from './features/auth/AdminAccess';

function App() {
  const [connection, setConnection] = useState({
    status: isSupabaseConfigured ? 'checking' : 'missing',
    floors: [],
    error: '',
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let active = true;

    getFloors()
      .then((floors) => {
        if (active) setConnection({ status: 'connected', floors, error: '' });
      })
      .catch((error) => {
        if (active) {
          setConnection({
            status: 'error',
            floors: [],
            error: error.message || 'Não foi possível consultar o banco de dados.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const statusText = {
    checking: 'Testando conexão com o Supabase…',
    connected: 'Conexão com o banco de dados confirmada',
    missing: 'Aguardando configuração local do Supabase',
    error: 'Não foi possível consultar o banco de dados',
  }[connection.status];

  return (
    <main className="welcome">
      <div className="welcome__mark" aria-hidden="true">IF</div>
      <p className="eyebrow">Instituto Federal do Maranhão</p>
      <h1>IF Mapeamento</h1>
      <p className="intro">
        A nova plataforma de consulta e manutenção do mapa do campus está sendo construída.
      </p>

      <div className={`status status--${connection.status}`} role="status" aria-live="polite">
        <span className="status__dot" />
        {statusText}
      </div>

      {connection.status === 'checking' && (
        <p className="intro">Estamos fazendo uma consulta de leitura à tabela de andares.</p>
      )}

      {connection.status === 'connected' && (
        <section className="connection-result" aria-label="Resultado do teste">
          <strong>Banco de dados respondendo normalmente.</strong>
          <p>
            {connection.floors.length === 0
              ? 'A conexão funcionou. Ainda não há andares cadastrados, o que é esperado nesta etapa.'
              : `${connection.floors.length} andar(es) encontrado(s) no banco de dados.`}
          </p>
        </section>
      )}

      {connection.status === 'missing' && (
        <p className="intro">
          O cliente Supabase está preparado. Configure as variáveis locais no arquivo .env.
        </p>
      )}

      {connection.status === 'error' && (
        <p className="connection-error">{connection.error}</p>
      )}

      <AdminAccess />
    </main>
  );
}

export default App;
