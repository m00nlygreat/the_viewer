import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ChevronRight, GripVertical, Maximize, Minus, Plus, RotateCcw } from 'lucide-react'
import { buildMarkdownCanvas, changeFrame, initialLayout, zoomAt, type CanvasCard, type CanvasLayout } from './canvas'
import { useCanvasGestures } from './useCanvasGestures'
import { MarkdownPreview } from './MarkdownPreview'
import { LocalReferenceState, type MarkdownReferenceContext } from './localReferenceState'
import type { MarkdownDefinitions } from '../../domain/markdown'
import '../../styles/markdownCanvas.css'

interface Props {
  documentId: string
  revision: number
  source: string
  context?: Omit<MarkdownReferenceContext, 'ownerText'>
}

// Retain only numeric view state across tab switches, never the Markdown text.
const layouts = new Map<string, CanvasLayout>()

export function MarkdownCanvas({ documentId, revision, source, context }: Props) {
  const { cards, definitions } = useMemo(() => buildMarkdownCanvas(source), [source])
  const [path, setPath] = useState<CanvasCard[]>([])
  const [referenceState] = useState(() => new LocalReferenceState())
  useEffect(() => {
    function back(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.key !== 'Backspace' || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (document.querySelector('[aria-modal="true"]')) return
      event.preventDefault()
      setPath((items) => items.length ? items.slice(0, -1) : items)
    }
    window.addEventListener('keydown', back)
    return () => window.removeEventListener('keydown', back)
  }, [])
  const current = path.at(-1)
  const scope = documentId + '/' + revision + '/' + (current?.id ?? 'root')
  const previewContext: MarkdownReferenceContext = {
    folderId: null, generation: 0, ownerPath: '', ancestors: [], depth: 0, services: null,
    ...context, referenceState, instanceId: documentId + '/canvas/' + scope, ownerText: source
  }
  return <section className="md-canvas" aria-label="마크다운 캔버스 · 읽기 전용">
    <CanvasScope key={scope} cards={current?.children ?? cards} definitions={definitions} context={previewContext}
      path={path} onNavigate={setPath} scope={scope} />
  </section>
}

interface ScopeProps {
  cards: CanvasCard[]
  context: MarkdownReferenceContext
  definitions: MarkdownDefinitions
  path: CanvasCard[]
  onNavigate: (path: CanvasCard[]) => void
  scope: string
}

function CanvasScope({ cards, context, definitions, path, onNavigate, scope }: ScopeProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState(() => layouts.get(scope) ?? initialLayout(cards, window.innerWidth))
  const drag = useRef<{ id: number; x: number; y: number; action: 'move' | 'resize' | 'pan'; card: string; start: CanvasLayout } | null>(null)
  const gridSize = layout.zoom * (layout.zoom < 0.5 ? 48 : 24)
  const [front, setFront] = useState('')
  const cursor = useCanvasGestures(viewport, setLayout, drag)
  const latest = useRef(layout)
  useLayoutEffect(() => { latest.current = layout }, [layout])
  useLayoutEffect(() => () => {
    layouts.delete(scope)
    layouts.set(scope, latest.current)
    if (layouts.size > 64) layouts.delete(layouts.keys().next().value!)
  }, [scope])

  function zoom(factor: number) {
    const element = viewport.current!
    const { x, y } = cursor.current ?? { x: element.clientWidth / 2, y: element.clientHeight / 2 }
    setLayout((old) => zoomAt(old, old.zoom * factor, x, y))
  }

  function fit() {
    const element = viewport.current!
    if (!cards.length) return
    let left = Infinity
    let top = Infinity
    let right = -Infinity
    let bottom = -Infinity
    for (const card of element.querySelectorAll<HTMLElement>('.md-canvas-stage > article')) {
      left = Math.min(left, card.offsetLeft)
      top = Math.min(top, card.offsetTop)
      right = Math.max(right, card.offsetLeft + card.offsetWidth)
      bottom = Math.max(bottom, card.offsetTop + card.offsetHeight)
    }
    const zoom = Math.max(0.25, Math.min(1, (element.clientWidth - 40) / (right - left), (element.clientHeight - 40) / (bottom - top)))
    setLayout({ ...layout, zoom, left: ((left + right) * zoom - element.clientWidth) / 2, top: ((top + bottom) * zoom - element.clientHeight) / 2 })
  }

  function reveal(index: number) {
    const element = viewport.current!
    const card = element.querySelectorAll<HTMLElement>('.md-canvas-stage > article')[index]
    if (!card) return
    setFront(cards[index]!.id)
    card.querySelector('button')?.focus({ preventScroll: true })
    setLayout({ ...layout, left: card.offsetLeft * layout.zoom - 16, top: card.offsetTop * layout.zoom - 16 })
  }

  function start(event: PointerEvent, action: 'move' | 'resize' | 'pan', card = '') {
    if (event.button !== 0 || !event.isPrimary) return
    if (action === 'pan' && (event.pointerType === 'touch' || (event.target as Element).closest('article'))) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, action, card, start: layout }
    setFront(card)
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current
    if (!gesture || gesture.id !== event.pointerId) return
    const { action, card, start } = gesture
    const dx = event.clientX - gesture.x
    const dy = event.clientY - gesture.y
    if (action === 'pan') {
      setLayout({ ...start, left: start.left - dx, top: start.top - dy })
      return
    }
    const frame = changeFrame(start.frames[card]!, action, dx, dy, start.zoom)
    setLayout({ ...start, frames: { ...start.frames, [card]: frame } })
  }

  function nudge(event: KeyboardEvent, card: string, action: 'move' | 'resize') {
    const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
    const dy = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0
    if (!dx && !dy) return
    event.preventDefault()
    setFront(card)
    const frame = changeFrame(layout.frames[card]!, action, dx, dy, 1)
    setLayout({ ...layout, frames: { ...layout.frames, [card]: frame } })
  }

  return <>
    <div className="md-canvas-bar">
      <nav aria-label="캔버스 탐색 경로">
        <button onClick={() => onNavigate([])}>문서 전체</button>
        {path.map((item, index) => <span key={item.id}><ChevronRight size={14} />
          <button title={item.title} onClick={() => onNavigate(path.slice(0, index + 1))}>{item.title}</button>
        </span>)}
      </nav>
      {cards.length > 1 && <select aria-label="카드로 이동" value="" onChange={(event) => reveal(Number(event.target.value))}>
        <option value="" disabled>카드 {cards.length}개</option>
        {cards.map((card, index) => <option key={card.id} value={index}>{index + 1}. {card.title}</option>)}
      </select>}
      <button className="icon-button" aria-label="축소" disabled={layout.zoom <= 0.25} onClick={() => zoom(1 / 1.2)}><Minus size={15} /></button>
      <button className="md-canvas-scale" title="100%로 보기" onClick={() => zoom(1 / layout.zoom)}>{Math.round(layout.zoom * 100)}%</button>
      <button className="icon-button" aria-label="확대" disabled={layout.zoom >= 3} onClick={() => zoom(1.2)}><Plus size={15} /></button>
      <button className="icon-button" aria-label="화면에 맞추기" title="화면에 맞추기" onClick={fit}><Maximize size={15} /></button>
      <button className="icon-button" aria-label="배치 초기화" title="배치 초기화" onClick={() => {
        setLayout(initialLayout(cards, viewport.current!.clientWidth))
      }}><RotateCcw size={15} /></button>
    </div>
    <div className="md-canvas-viewport" tabIndex={0} ref={viewport} style={{
      backgroundSize: `${gridSize}px ${gridSize}px`,
      backgroundPosition: `${-layout.left - gridSize / 2}px ${-layout.top - gridSize / 2}px`
    }}
      onFocus={(event) => {
        if (event.target === event.currentTarget || !event.target.matches(':focus-visible')) return
        const bounds = event.currentTarget.getBoundingClientRect()
        const target = event.target.getBoundingClientRect()
        const dx = target.right < bounds.left || target.left > bounds.right ? target.left - bounds.left - 16 : 0
        const dy = target.bottom < bounds.top || target.top > bounds.bottom ? target.top - bounds.top - 16 : 0
        if (dx || dy) setLayout((old) => ({ ...old, left: old.left + dx, top: old.top + dy }))
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        const dx = event.key === 'ArrowLeft' ? -48 : event.key === 'ArrowRight' ? 48 : 0
        const dy = event.key === 'ArrowUp' ? -48 : event.key === 'ArrowDown' ? 48 : 0
        if (!dx && !dy) return
        event.preventDefault()
        setLayout({ ...layout, left: layout.left + dx, top: layout.top + dy })
      }}
      onPointerDown={(event) => start(event, 'pan')} onPointerMove={move}
      onLostPointerCapture={() => { drag.current = null }}>
      {!cards.length && <p className="md-canvas-empty">표시할 내용이 없습니다.</p>}
      <div className="md-canvas-stage" style={{ transform: `translate(${-layout.left}px, ${-layout.top}px) scale(${layout.zoom})` }}>
        {cards.map((card) => {
          const frame = layout.frames[card.id]!
          return <article key={card.id} aria-label={card.title} onPointerDown={() => setFront(card.id)}
            onClick={(event) => {
              if (!card.children || !(event.ctrlKey || event.metaKey) || event.defaultPrevented) return
              if ((event.target as Element).closest('a, button, input, select, textarea, [role="button"]')) return
              onNavigate([...path, card])
            }}
            style={{ left: frame.x, top: frame.y, width: frame.width, zIndex: front === card.id ? 1 : 0 }}>
            <header>
              <button className="md-canvas-grip" aria-label={card.title + ' 이동'} title="드래그 또는 방향키로 이동"
                onPointerDown={(event) => start(event, 'move', card.id)} onKeyDown={(event) => nudge(event, card.id, 'move')}>
                <GripVertical size={15} /><span>{card.title}</span>
              </button>
              {card.children && <button className="md-canvas-enter" aria-label={card.title + ' 하위 보기'}
                onClick={() => onNavigate([...path, card])}>하위 보기 <ChevronRight size={14} /></button>}
            </header>
            <MarkdownPreview source={card.source} definitions={card.id === 'yaml' ? undefined : definitions}
              context={{ ...context, instanceId: context.instanceId + '/' + card.id }} ancestors={context.ancestors} depth={context.depth} />
            <button className="md-canvas-resize" aria-label={card.title + ' 폭 조절'} title="드래그 또는 좌우 방향키로 폭 조절"
              onPointerDown={(event) => start(event, 'resize', card.id)} onKeyDown={(event) => nudge(event, card.id, 'resize')} />
          </article>
        })}
      </div>
    </div>
  </>
}
