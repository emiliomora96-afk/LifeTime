/* Champions reales de los gigantes (hasta 2026), con los nombres del juego. */
export const CHAMPIONS_RIVALS: { name: string; titles: number }[] = [
  { name: 'Real Madrilia', titles: 15 },
  { name: 'AC Millan', titles: 7 },
  { name: 'Bayren München', titles: 6 },
  { name: 'Liverpoole FC', titles: 6 },
  { name: 'FC Barcelonía', titles: 5 },
  { name: 'Internazionali Milano', titles: 3 },
  { name: 'Manchester Crimson United', titles: 3 },
  { name: 'Juventis Torino', titles: 2 },
  { name: 'Chelsey FC', titles: 2 },
  { name: 'Paris Saint-Germaine', titles: 2 },
  { name: 'Manchester Azure FC', titles: 1 },
  { name: 'Borusia Dortmunt', titles: 1 },
]

// Mensaje según tus Champions: a quién alcanzaste, a quién dejaste atrás y quién es el siguiente
export function championsMilestone(mine: number): { headline: string; next: string } {
  const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0])
  const at = (n: number) => CHAMPIONS_RIVALS.filter((r) => r.titles === n).map((r) => r.name)
  const best = CHAMPIONS_RIVALS[0]
  const above = CHAMPIONS_RIVALS.filter((r) => r.titles > mine).map((r) => r.titles)
  const goal = above.length ? Math.min(...above) : null
  const next = goal === null
    ? 'No queda nadie por encima: tu club es el rey de Europa.'
    : `Te ${goal - mine === 1 ? 'falta 1' : `faltan ${goal - mine}`} para alcanzar a ${list(at(goal))} (${goal}).`

  if (mine === 0) return { headline: 'Aún no tienes Champions.', next }
  if (mine > best.titles) return { headline: `¡Superaste a ${best.name}! Eres el club con más Champions: ${mine}.`, next }
  const tied = at(mine)
  if (tied.length) return { headline: `¡Has alcanzado a ${list(tied)} en Champions! (${mine})`, next }
  const passed = CHAMPIONS_RIVALS.find((r) => r.titles < mine)
  return { headline: passed ? `Ya superaste a ${list(at(passed.titles))} en Champions (${mine} contra ${passed.titles}).` : `Tienes ${mine} Champions.`, next }
}
