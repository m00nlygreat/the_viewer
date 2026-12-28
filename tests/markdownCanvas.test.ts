import { describe, expect, it } from 'vitest'
import { applyCanvasInteraction, buildMarkdownCanvas, changeFrame, reorderCards, setCardFrame, fitCanvas, initialLayout, zoomAt } from '../src/features/markdown/canvas'
import { renderMarkdownMarkup } from '../src/domain/markdown'

describe('read-only markdown canvas', () => {
  it('keeps the default row in sync with panel order across zoom and repeated moves', () => {
    const { cards } = buildMarkdownCanvas('# A\n# B\n# C')
    const start = initialLayout(cards, 800)
    const layout = applyCanvasInteraction(start, zoomAt(start, 2, 100, 100))
    const [a, b, c] = layout.order
    const moved = reorderCards(layout, 0, 2)
    expect(moved.order).toEqual([b, c, a])
    expect(moved.order.map(id => moved.frames[id]!.x)).toEqual([20, 424, 828])
    expect(reorderCards(moved, 2, 0)).toEqual(layout)
  })

  it.each(['move', 'resize'] as const)('keeps frames fixed after manual %s until reset', action => {
    const { cards } = buildMarkdownCanvas('# A\n# B\n# C')
    const start = initialLayout(cards, 800)
    const id = start.order[0]!
    const frame = start.frames[id]!
    expect(setCardFrame(start, id, { ...frame })).toBe(start)
    const manual = setCardFrame(start, id, changeFrame(frame, action, 900, 50, 1))
    expect(manual.order).toEqual(start.order)
    const moved = reorderCards(manual, 0, 2)
    expect(moved.frames).toBe(manual.frames)
    expect(moved.order[2]).toBe(id)
    const reset = initialLayout(moved.order.map(key => cards.find(card => card.id === key)!), 800)
    expect(reset.frames[id]!.x).toBe(828)
    expect(reorderCards(reset, 2, 0)).toEqual(start)
  })

  it('projects parent and child ranges without dropping introductory text', () => {
    const { cards } = buildMarkdownCanvas('회의 기록\n# 기획\n초안\n## 일정\n금요일\n## 담당\n팀\n# 배포\n공개')
    expect(cards.map((card) => card.title)).toEqual(['도입부', '기획', '배포'])
    expect(cards[1]!.children!.map((card) => card.source)).toEqual(['# 기획', '초안', '## 일정\n금요일', '## 담당\n팀'])
    expect(cards[1]!.children![2]!.children!.map((card) => card.source)).toEqual(['## 일정', '금요일'])
    expect(cards[1]!.source).toContain('## 담당')
  })

  it('handles YAML, Setext, skipped levels, duplicate headings and CRLF', () => {
    const { cards } = buildMarkdownCanvas('---\r\n# meta\r\n---\r\nTitle\r\n=====\r\n### A\r\n### A')
    expect(cards.map((card) => card.title)).toEqual(['메타데이터', 'Title'])
    const children = cards[1]!.children!
    expect(children[0]!.source).toBe('Title\n=====')
    expect(children[1]!.id).not.toBe(children[2]!.id)
  })

  it('ignores headings in code and nested blocks', () => {
    const body = '> # quote\n\n~~~md\n# code\n~~~\n\n- ## nested'
    expect(buildMarkdownCanvas(body).cards.map((card) => card.source)).toEqual([body])
    expect(buildMarkdownCanvas('  \n').cards).toEqual([])
  })

  it('keeps reference links across sections, inert tasks and escaped markup', () => {
    const { cards, definitions } = buildMarkdownCanvas('# A\n[here][ref]\n\n- [x] ok\n\n<script>alert(1)</script>\n# B\n[ref]: https://example.org')
    const html = renderMarkdownMarkup(cards[0]!.source, definitions)
    expect(html).toContain('href="https://example.org"')
    expect(html).toContain('☑')
    expect(html).not.toMatch(/<(input|script)/u)
  })

  it('scales pointer movement, bounds widths and preserves the zoom anchor', () => {
    const frame = { x: 20, y: 20, width: 360 }
    expect(changeFrame(frame, 'move', -60, -30, 0.5)).toEqual({ x: -100, y: -40, width: 360 })
    expect(changeFrame(frame, 'resize', 2000, 0, 1).width).toBe(1200)
    expect(changeFrame(frame, 'resize', -300, 0, 1).width).toBe(240)
    const layout = initialLayout(buildMarkdownCanvas('# Title').cards, 390)
    expect(layout.frames['section-0']!.width).toBe(350)
    expect(zoomAt(layout, 2, 100, 60)).toMatchObject({ zoom: 2, left: 100, top: 60 })
    expect(layout.zoom).toBe(1)
  })

  it('keeps a cursor fixed while zooming out past the origin and back', () => {
    const layout = initialLayout([], 900)
    const out = zoomAt(layout, 0.5, 600, 400)
    expect(out).toMatchObject({ left: -300, top: -200 })
    expect(zoomAt(out, 1, 600, 400)).toEqual(layout)
  })

  it('centers the combined bounds on both axes without enlarging small cards', () => {
    expect(fitCanvas(800, 600, [
      { x: -100, y: 50, width: 200, height: 100 },
      { x: 150, y: -100, width: 250, height: 400 }
    ], 'all')).toEqual({ left: -250, top: -200, zoom: 1 })
    expect(fitCanvas(800, 600, [], 'all')).toBeNull()
  })

  it('defaults to width fit with a top margin, then centers the full layout', () => {
    expect(initialLayout([], 840).fit).toBe('width')
    const cards = [{ x: -100, y: -50, width: 400, height: 1200 }]
    expect(fitCanvas(840, 640, cards, 'width')).toEqual({ zoom: 2, left: -220, top: -120 })
    expect(fitCanvas(840, 640, cards, 'all')).toEqual({ zoom: 0.5, left: -370, top: -45 })
  })

  it('fits the entire layout even below the normal zoom range', () => {
    const view = fitCanvas(440, 640, [{ x: 0, y: 0, width: 4000, height: 1000 }], 'all')!
    expect(view).toEqual({ left: -20, top: -270, zoom: 0.1 })
    const layout = { ...initialLayout([], 440), ...view }
    expect(zoomAt(layout, 0.12, 220, 320).zoom).toBe(0.12)
    expect(zoomAt(layout, 0.1, 220, 320)).toEqual(layout)
  })

  it('keeps the reading position in width fit across vertical pans and remeasurement', () => {
    const cards = [{ x: -100, y: -50, width: 400, height: 1200 }]
    const start = { ...initialLayout([], 840), ...fitCanvas(840, 640, cards, 'width') }
    const down = applyCanvasInteraction(start, { ...start, top: start.top + 500 })
    expect(down.fit).toBe('width')
    expect(fitCanvas(840, 640, cards, 'width', down.widthAnchor)?.top).toBe(down.top)
    expect(fitCanvas(440, 640, cards, 'width', down.widthAnchor)?.top).toBe(180)
    const up = applyCanvasInteraction(down, zoomAt(down, down.zoom, 80, 30, 80, 90))
    expect(up).toMatchObject({ fit: 'width', left: start.left, top: down.top - 60 })
  })

  it('clears width fit for horizontal movement or zoom, and full fit for any pan', () => {
    const width = initialLayout([], 840)
    expect(applyCanvasInteraction(width, { ...width, left: 1, top: 10 }).fit).toBeNull()
    expect(applyCanvasInteraction(width, zoomAt(width, 2, 0, 0)).fit).toBeNull()
    const full = { ...width, fit: 'all' as const }
    expect(applyCanvasInteraction(full, { ...full, top: 10 }).fit).toBeNull()
  })

  it('tracks a moving pinch midpoint even when the zoom limit is reached', () => {
    const layout = { ...initialLayout([], 900), left: -450, top: -250 }
    const next = zoomAt(layout, 5, 250, 150, 310, 175)
    expect(next.zoom).toBe(3)
    expect((next.left + 310) / next.zoom).toBe(-200)
    expect((next.top + 175) / next.zoom).toBe(-100)
  })
})
