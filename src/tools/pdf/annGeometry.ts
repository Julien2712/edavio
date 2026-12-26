import type { Annotation, Point } from './types'

export type Turn = 0 | 90 | 180 | 270
interface Box { x: number; y: number; width: number; height: number }

export const turn = (a: number): Turn => (((a % 360) + 360) % 360) as Turn

export function rotateAround(p: Point, c: Point, rot: Turn): Point {
  const dx = p.x - c.x, dy = p.y - c.y
  if (rot === 90) return { x: c.x - dy, y: c.y + dx }
  if (rot === 180) return { x: c.x - dx, y: c.y - dy }
  if (rot === 270) return { x: c.x + dy, y: c.y - dx }
  return p
}

const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Box as seen on the page ↔ box as stored (a turned annotation keeps its own upright box). Same operation both ways. */
export function spinBox(b: Box, rot: Turn | undefined): Box {
  if (!rot || rot === 180) return { x: b.x, y: b.y, width: b.width, height: b.height }
  const c = centre(b)
  return { x: c.x - b.height / 2, y: c.y - b.width / 2, width: b.height, height: b.width }
}

export const boxRot = (a: Annotation): Turn => ('rot' in a ? a.rot ?? 0 : 0)

/** New size of a turned box, the corner where its text starts staying in place. */
export function growBox(b: Box & { rot?: Turn }, width: number, height: number): Box {
  const rot = b.rot ?? 0
  const corner = rotateAround(b, centre(b), rot)
  const off = rotateAround({ x: -width / 2, y: -height / 2 }, { x: 0, y: 0 }, rot)
  return { x: corner.x - off.x - width / 2, y: corner.y - off.y - height / 2, width, height }
}

/** The annotation after the page it is on has been turned clockwise; w × h is the size of the page before the turn. */
export function turnAnnotation(a: Annotation, w: number, h: number, by: Turn): Annotation {
  let out = a
  for (let left = by, pw = w, ph = h; left > 0; left = (left - 90) as Turn, [pw, ph] = [ph, pw]) out = quarter(out, ph)
  return out
}

function quarter(a: Annotation, h: number): Annotation {
  const at = (x: number, y: number): Point => ({ x: h - y, y: x })
  switch (a.type) {
    case 'draw':
    case 'highlight':
      return { ...a, points: a.points.map((p) => at(p.x, p.y)) }
    case 'line':
    case 'arrow': {
      const p = at(a.x1, a.y1), q = at(a.x2, a.y2)
      return { ...a, x1: p.x, y1: p.y, x2: q.x, y2: q.y }
    }
    case 'rect':
    case 'ellipse':
    case 'redact':
      return { ...a, x: h - a.y - a.height, y: a.x, width: a.height, height: a.width }
    case 'polygon':
    case 'text':
    case 'image':
    case 'sign': {
      const c = centre(a), n = at(c.x, c.y)
      return { ...a, x: n.x - a.width / 2, y: n.y - a.height / 2, rot: turn((a.rot ?? 0) + 90) }
    }
  }
}
