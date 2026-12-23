"use client";

import dynamic from "next/dynamic";

const App = dynamic(() => import("@/components/App"), { ssr: false, loading: () => <p className="container muted">Carregando…</p> });

export default function TacticsLabPage() {
  return <App />;
}
