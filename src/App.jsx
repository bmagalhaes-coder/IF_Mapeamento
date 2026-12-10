import AdminAccess from './features/auth/AdminAccess';

function App() {
  return (
    <main className="app-shell">
      <iframe
        id="legacy-site-frame"
        className="legacy-site-frame"
        src="/legacy/index.html"
        title="IF Mapeamento — IFMA Campus Timon"
        allow="fullscreen"
      />
      <AdminAccess />
    </main>
  );
}

export default App;
