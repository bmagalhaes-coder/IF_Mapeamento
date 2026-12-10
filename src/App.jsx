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
        Estrutura inicial React + Vite pronta
      </div>
    </main>
  );
}

export default App;
