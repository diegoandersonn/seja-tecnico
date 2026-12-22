export function fmtMinute(m: number): string {
  const whole = Math.floor(m);
  const extra = Math.round((m - whole) * 100);
  return extra ? `${whole}+${extra}'` : `${whole}'`;
}

export function ratingClass(r: number): string {
  if (r >= 8) return "rt rt-great";
  if (r >= 7) return "rt rt-good";
  if (r >= 6) return "rt rt-ok";
  return "rt rt-bad";
}

export function ovrClass(o: number): string {
  if (o >= 80) return "ovr ovr-gold";
  if (o >= 72) return "ovr ovr-silver";
  return "ovr ovr-bronze";
}
