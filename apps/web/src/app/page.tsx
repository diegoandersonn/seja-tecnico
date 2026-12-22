"use client";

import dynamic from "next/dynamic";

// O app lê o estado salvo no navegador ao iniciar; por isso roda só no cliente.
const App = dynamic(() => import("@/components/App"), { ssr: false, loading: () => <p className="container muted">Carregando…</p> });

export default function Home() {
  return <App />;
}
