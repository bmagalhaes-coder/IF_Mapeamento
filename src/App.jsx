import { isSupabaseConfigured } from './lib/supabase';

function App() {
  return (
    <main className="welcome">
      <div className="welcome__mark" aria-hidden="true">IF</div>
      <p className="eyebrow">Instituto Federal do Maranhão</p>
      <h1>IF Mapeamento</h1>
      <p className="intro">
        A nova plataforma de consulta e manutenção do mapa do campus está sendo construída.
      </p>
      <div className="status" role="status">
        <span className="status__dot" />
        {isSupabaseConfigured
          ? 'Configuração do Supabase encontrada'
          : 'Aguardando configuração local do Supabase'}
      </div>
      <p className="intro">
        {isSupabaseConfigured
          ? 'O cliente Supabase está inicializado e pronto para as próximas funcionalidades.'
          : 'O cliente Supabase já está preparado no projeto. Falta configurar as variáveis locais de ambiente.'}
      </p>
    </main>
  );
}

export default App;
