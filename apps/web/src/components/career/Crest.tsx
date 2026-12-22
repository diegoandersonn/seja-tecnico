"use client";

import { useState } from "react";
import { WORLD } from "@seja/data";
import CRESTS from "@seja/data/crests.json";

const HAS_CREST = new Set<string>(CRESTS);

/** Escudo do clube: o real (public/crests) quando existe; senão, círculo com as cores e a sigla. */
export default function Crest({ id, size }: { id: string; size?: "xs" | "small" | "lg" }) {
  const [broken, setBroken] = useState(false);
  const meta = WORLD.clubs[id];
  if (!meta) return null;
  if (HAS_CREST.has(id) && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`crest crest-img ${size ?? ""}`} src={`/crests/${id}.png`} alt={meta.name} title={meta.name} loading="lazy" onError={() => setBroken(true)} />;
  }
  return (
    <div className={`crest ${size ?? ""}`} style={{ background: `linear-gradient(160deg, ${meta.colors.primary}, color-mix(in srgb, ${meta.colors.primary} 70%, #000))`, color: meta.colors.secondary }} title={meta.name}>
      {meta.shortName}
    </div>
  );
}
