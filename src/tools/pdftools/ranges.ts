/** "1-3, 5, 7-9" → [[1,2,3],[5],[7,8,9]] (1-based, clipped to the page count) */
export function parseRanges(text: string, max: number): number[][] {
  const out: number[][] = []
  for (const part of text.split(',')) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!m) continue
    const a = Math.max(1, +m[1]!), b = Math.min(max, +(m[2] ?? m[1]!))
    if (a <= b) out.push(Array.from({ length: b - a + 1 }, (_, i) => a + i))
  }
  return out
}
