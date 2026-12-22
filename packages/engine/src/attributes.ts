import type { AttributeKey, Player } from "./types";

/** Valor de um atributo, derivando os opcionais dos principais quando não informados. */
export function attrValue(p: Player, key: AttributeKey): number {
  const a = p.attributes;
  const v = a[key];
  if (v !== undefined) return v;
  switch (key) {
    case "heading":
      return Math.round(a.physical * 0.5 + a.shooting * 0.3 + a.defending * 0.2);
    case "longShots":
      return Math.round(a.shooting * 0.85 + a.passing * 0.15);
    case "vision":
      return Math.round(a.passing * 0.8 + a.dribbling * 0.2);
    case "aggression":
      return Math.round(a.defending * 0.4 + a.physical * 0.4 + 12);
    case "leadership":
      return clampAge(p.age);
    case "weakFoot":
      return 3;
  }
  return 50;
}

function clampAge(age?: number) {
  if (!age) return 60;
  return Math.max(40, Math.min(90, 45 + (age - 18) * 2.5));
}

export const EXTRA_LABEL: Record<string, string> = {
  heading: "CAB",
  longShots: "FDA",
  vision: "VIS",
  aggression: "AGR",
  leadership: "LID",
  weakFoot: "PÉF",
};
