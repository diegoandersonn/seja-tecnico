"use client";

import { useLayoutEffect, useState } from "react";

const THEME_KEY = "seja-tecnico:theme";
type Theme = "light" | "dark";

function readTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme);

  // reaplica o atributo depois que o Strict Mode do React o limpa no remount de desenvolvimento; não faz nada em produção
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // armazenamento indisponível: o tema vale só para esta sessão
    }
  };

  return (
    <button type="button" className="btn-secondary theme-toggle" onClick={toggle}>
      <span className="ico">{theme === "dark" ? "☀️" : "🌙"}</span>
      {theme === "dark" ? "Tema claro" : "Tema escuro"}
    </button>
  );
}
