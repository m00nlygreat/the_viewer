import { detectMarkdownFrontmatter } from '../../domain/formats/markdownFrontmatter'
import { markdownOutline } from '../../domain/markdown'

export interface CanvasCard {
  id: string
  title: string
  source: string
  children?: CanvasCard[]
}

export function buildMarkdownCanvas(source: string) {
  const frontmatter = detectMarkdownFrontmatter(source)
  const body = source.slice(frontmatter?.to ?? 0)
  const lines = body.split(/\r\n?|\n/u)
  const { headings, definitions } = markdownOutline(body)
  const slice = (from: number, to: number) => lines.slice(from, to).join('\n')

  function cardsFor(from: number, to: number, first: number, end: number): CanvasCard[] {
    const cards: CanvasCard[] = []
    let level = 7
    for (let i = first; i < end; i++) level = Math.min(level, headings[i]!.level)
    let index = first
    while (index < end && headings[index]!.level !== level) index++
    const prefix = slice(from, headings[index]?.from ?? to)
    if (prefix.trim()) cards.push({ id: 'body-' + from, title: index === end ? '본문' : '도입부', source: prefix })
    while (index < end) {
      const heading = headings[index]!
      let next = index + 1
      while (next < end && headings[next]!.level !== level) next++
      const until = headings[next]?.from ?? to
      const children = cardsFor(heading.to, until, index + 1, next)
      children.unshift({ id: 'heading-' + heading.from, title: '제목', source: slice(heading.from, heading.to) })
      cards.push({ id: 'section-' + heading.from, title: heading.title, source: slice(heading.from, until), children })
      index = next
    }
    return cards
  }

  const cards = cardsFor(0, lines.length, 0, headings.length)
  if (frontmatter) cards.unshift({ id: 'yaml', title: '메타데이터', source: frontmatter.raw })
  return { cards, definitions }
}

export interface Frame { x: number; y: number; width: number }
export type CanvasFit = 'width' | 'all'
export interface CanvasLayout {
  order: string[]
  defaultArrangement: boolean
  frames: Record<string, Frame>
  fit: CanvasFit | null
  /** World Y at the upper reading margin after a vertical pan in width mode. */
  widthAnchor?: number
  zoom: number
  left: number
  top: number
}

export function initialLayout(cards: CanvasCard[], viewportWidth: number): CanvasLayout {
  const width = Math.max(240, Math.min(380, viewportWidth - 40))
  const frames = Object.fromEntries(cards.map((card, index) => [card.id, { x: 20 + index * (width + 24), y: 20, width }]))
  return { order: cards.map(card => card.id), defaultArrangement: true, frames, fit: 'width', zoom: 1, left: 0, top: 0 }
}

const fitMargin = 20

export function applyCanvasInteraction(old: CanvasLayout, next: CanvasLayout): CanvasLayout {
  const sameWidth = old.zoom === next.zoom && old.left === next.left
  if (sameWidth && old.top === next.top && old.frames === next.frames) return old
  if (old.fit === 'width' && sameWidth) {
    const widthAnchor = old.top === next.top ? old.widthAnchor : (next.top + fitMargin) / next.zoom
    return { ...next, fit: 'width', widthAnchor }
  }
  return { ...next, fit: null, widthAnchor: undefined }
}

export function fitCanvas(width: number, height: number, cards: Iterable<Frame & { height: number }>, mode: CanvasFit, widthAnchor?: number) {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const card of cards) {
    left = Math.min(left, card.x)
    top = Math.min(top, card.y)
    right = Math.max(right, card.x + card.width)
    bottom = Math.max(bottom, card.y + card.height)
  }
  const padding = 2 * fitMargin
  if (right <= left || bottom <= top || width <= padding || height <= padding) return null
  const widthScale = (width - padding) / (right - left)
  const zoom = mode === 'width' ? Math.min(3, widthScale) : Math.min(1, widthScale, (height - padding) / (bottom - top))
  return {
    zoom,
    left: ((left + right) * zoom - width) / 2,
    top: mode === 'width' ? (widthAnchor ?? top) * zoom - fitMargin : ((top + bottom) * zoom - height) / 2
  }
}

export function changeFrame(frame: Frame, action: 'move' | 'resize', dx: number, dy: number, zoom: number): Frame {
  if (action === 'resize') return { ...frame, width: Math.max(240, Math.min(1200, frame.width + dx / zoom)) }
  return { ...frame, x: frame.x + dx / zoom, y: frame.y + dy / zoom }
}

// left/top are signed screen pixels. The same world point moves from (x,y)
// to (nextX,nextY) when a pinch also translates its midpoint.
export function zoomAt(layout: CanvasLayout, scale: number, x: number, y: number, nextX = x, nextY = y): CanvasLayout {
  // Fit can place a large document below the manual zoom range.
  const zoom = Math.min(3, Math.max(Math.min(layout.zoom, 0.25), scale))
  if (zoom === layout.zoom) {
    if (nextX === x && nextY === y) return layout
    return { ...layout, left: layout.left + (x - nextX), top: layout.top + (y - nextY) }
  }
  const ratio = zoom / layout.zoom
  return { ...layout, zoom, left: (layout.left + x) * ratio - nextX, top: (layout.top + y) * ratio - nextY }
}

export function setCardFrame(layout: CanvasLayout, id: string, frame: Frame): CanvasLayout {
  const old = layout.frames[id]!
  if (old.x === frame.x && old.y === frame.y && old.width === frame.width) return layout
  return { ...layout, defaultArrangement: false, frames: { ...layout.frames, [id]: frame } }
}

export function reorderCards(layout: CanvasLayout, from: number, to: number): CanvasLayout {
  const order = [...layout.order]
  if (from === to || !order[from] || !order[to]) return layout
  order.splice(to, 0, ...order.splice(from, 1))
  if (!layout.defaultArrangement) return { ...layout, order }

  // In the default row each position has a fixed slot, independent of card identity.
  const frames = Object.fromEntries(order.map((id, index) => [id, layout.frames[layout.order[index]!]!]))
  return { ...layout, order, frames }
}
