"use client";

import { useState } from "react";

const LOGOS = new Set([
  "brasileirao-a",
  "brasileirao-b",
  "brasileirao-c",
  "copa-do-brasil",
  "libertadores",
  "sul-americana",
  "paulista",
  "carioca",
  "mineiro",
  "gaucho",
  "paranaense",
  "baiano",
  "catarinense",
  "paraense",
  "goiano",
  "cearense",
  "supercopa",
  "recopa",
  "intercontinental",
  "premier-league",
  "laliga",
  "liga-portugal",
  "champions-league",
]);

interface Props {
  id: string;
  name: string;
  size?: "xs" | "sm" | "lg";
}

/** Logo oficial quando disponível; troféu como fallback para competições sem arte licenciada. */
export default function CompetitionLogo({ id, name, size = "sm" }: Props) {
  const [broken, setBroken] = useState(false);

  if (!LOGOS.has(id) || broken) {
    return <span className={`competition-logo ${size} fallback`} title={name} aria-label={name}>🏆</span>;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`competition-logo ${size}`} src={`/competitions/${id}.png`} alt={name} title={name} loading="lazy" onError={() => setBroken(true)} />
  );
}
