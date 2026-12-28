import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type SetStateAction } from 'react'
import { ChevronRight, Copy, GripVertical, Maximize, Minus, MoveHorizontal, Plus, RotateCcw } from 'lucide-react'
import { applyCanvasInteraction, buildMarkdownCanvas, changeFrame, reorderCards, setCardFrame, fitCanvas, initialLayout, zoomAt, type CanvasCard, type CanvasLayout } from './canvas'
import { useCanvasGestures } from './useCanvasGestures'
import { CanvasOrderPanel } from './CanvasOrderPanel'
import { MarkdownPreview } from './MarkdownPreview'
import { LocalReferenceState, type MarkdownEmbedTarget, type MarkdownReferenceContext } from './localReferenceState'
import type { MarkdownDefinitions } from '../../domain/markdown'
import '../../styles/markdownCanvas.css'

interface Props {
  documentId: string
  revision: number
  source: string
  onCopy: (text: string) => void
  context?: Omit<MarkdownReferenceContext, 'ownerText'>
}

// Retain only layout and fit mode across tab switches, never the Markdown text.
const layouts = new Map<string, CanvasLayout>()

interface CanvasStep {
  id: string
  title: string
  children?: CanvasCard[]
  embed?: MarkdownEmbedTarget
}

export function MarkdownCanvas({ documentId, revision, source, context, onCopy }: Props) {
  const [modifier, setModifier] = useState(false)
  useEffect(() => {
    const update = (event: globalThis.KeyboardEvent | globalThis.PointerEvent) => setModifier(event.ctrlKey || event.metaKey)
    const clear = () => setModifier(false)
    window.addEventListener('keydown', update)
    window.addEventListener('keyup', update)
    window.addEventListener('pointerover', update)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', update)
      window.removeEventListener('keyup', update)
      window.removeEventListener('pointerover', update)
      window.removeEventListener('blur', clear)
    }
  }, [])
  const [path, setPath] = useState<CanvasStep[]>([])
  const embeds = path.flatMap((step) => step.embed ? [step.embed] : [])
  const activeEmbed = embeds.at(-1)
  const currentSource = activeEmbed?.source ?? source
  const { cards, definitions } = useMemo(() => buildMarkdownCanvas(currentSource), [currentSource])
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
  const scope = JSON.stringify([documentId, revision, ...path.map((item) => item.id)])
  const onEnterEmbed = useCallback((embed: MarkdownEmbedTarget) => {
    const name = embed.path.split('/').pop() || '문서'
    const title = embed.fragment ? name + '#' + embed.fragment : name
    const id = JSON.stringify([embed.path, embed.revision, embed.fragment, embed.from])
    setPath((items) => [...items, { id, title, embed }])
  }, [])
  const previewContext: MarkdownReferenceContext = {
    folderId: null, generation: 0, services: null,
    ...context, referenceState, instanceId: documentId + '/canvas/' + scope,
    ownerText: activeEmbed?.text ?? source,
    ownerPath: activeEmbed?.path ?? context?.ownerPath ?? '',
    depth: (context?.depth ?? 0) + embeds.length,
    ancestors: [...(context?.ancestors ?? []), ...embeds.map((embed) => ({
      folderId: context?.folderId ?? '', path: embed.path, fragment: embed.fragment ?? ''
    }))]
  }
  return <section className={modifier ? 'md-canvas md-canvas-modifier' : 'md-canvas'} aria-label="마크다운 캔버스 · 읽기 전용">
    <CanvasScope key={scope} cards={current?.children ?? cards} definitions={definitions} context={previewContext}
      path={path} onNavigate={setPath} onEnterEmbed={onEnterEmbed} onCopy={onCopy} scope={scope} />
  </section>
}

interface ScopeProps {
  onCopy: Props['onCopy']
  cards: CanvasCard[]
  context: MarkdownReferenceContext
  definitions: MarkdownDefinitions
  path: CanvasStep[]
  onNavigate: (path: CanvasStep[]) => void
  onEnterEmbed: (target: MarkdownEmbedTarget) => void
  scope: string
}

function CanvasScope({ cards, context, definitions, path, onNavigate, onEnterEmbed, onCopy, scope }: ScopeProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const [layout, updateLayout] = useState(() => layouts.get(scope) ?? initialLayout(cards, window.innerWidth))
  const ordered = useMemo(() => {
    const byId = new Map(cards.map(card => [card.id, card]))
    return layout.order.map(id => byId.get(id)!)
  }, [cards, layout.order])
  const fitting = layout.fit
  const setLayout = useCallback((next: SetStateAction<CanvasLayout>) => {
    updateLayout((old) => applyCanvasInteraction(old, typeof next === 'function' ? next(old) : next))
  }, [])
  type Action = 'move' | 'resize' | 'pan'
  const drag = useRef<{ id: number; x: number; y: number; action: Action; card: string; start: CanvasLayout; requiresSpace: boolean } | null>(null)
  const gridSize = layout.zoom * 24 * Math.max(1, 2 ** Math.ceil(Math.log2(0.5 / layout.zoom)))
  const [front, setFront] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const movingCard = action === 'move' || action === 'resize'
  const [space, setSpace] = useState(false)
  useEffect(() => {
    function keyDown(event: globalThis.KeyboardEvent) {
      if (event.code !== 'Space' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return
      // Keep Space activation for a focused button unless a pan actually starts.
      if (!(event.target instanceof Element && event.target.closest('button'))) event.preventDefault()
      if (!event.repeat) setSpace(true)
    }
    function reset(event: Event) {
      if (event instanceof globalThis.KeyboardEvent && event.code !== 'Space') return
      setSpace(false)
      if (event.type === 'blur' || drag.current?.requiresSpace) {
        drag.current = null
        setAction(null)
      }
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', reset)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', reset)
      window.removeEventListener('blur', reset)
    }
  }, [])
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

  // Previews, fonts and local images can change card height after mount.
  useLayoutEffect(() => {
    if (!fitting || !cards.length || movingCard) return
    const element = viewport.current!
    const articles = element.querySelectorAll<HTMLElement>('.md-canvas-stage > article')
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element
      const bounds = Array.from(articles, (card) => ({
        x: card.offsetLeft, y: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight
      }))
      updateLayout((old) => {
        if (old.fit !== fitting) return old
        const view = fitCanvas(clientWidth, clientHeight, bounds, fitting, old.widthAnchor)
        return view ? { ...old, ...view } : old
      })
    })
    observer.observe(element)
    for (const article of articles) observer.observe(article)
    return () => observer.disconnect()
  }, [cards, fitting, layout.frames, movingCard])

  function reveal(index: number) {
    const element = viewport.current!
    const card = element.querySelectorAll<HTMLElement>('.md-canvas-stage > article')[cards.indexOf(ordered[index]!)]
    if (!card) return
    setFront(ordered[index]!.id)
    card.querySelector('button')?.focus({ preventScroll: true })
    setLayout({ ...layout, left: card.offsetLeft * layout.zoom - 16, top: card.offsetTop * layout.zoom - 16 })
  }

  function start(event: PointerEvent, action: Action, card = '') {
    if (!event.isPrimary || drag.current) return
    if (action === 'pan') {
      if (event.pointerType === 'touch' || !(event.button === 1 || (space && event.button === 0))) return
      event.stopPropagation()
      if (event.button === 0 && document.activeElement instanceof HTMLButtonElement) {
        viewport.current?.focus({ preventScroll: true })
      }
    } else if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setAction(action)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, action, card, start: layout,
      requiresSpace: action === 'pan' && event.button === 0 }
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
    setLayout(old => setCardFrame(old, card, frame))
  }

  function nudge(event: KeyboardEvent, card: string, action: 'move' | 'resize') {
    const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
    const dy = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0
    if (!dx && !dy) return
    event.preventDefault()
    setFront(card)
    const frame = changeFrame(layout.frames[card]!, action, dx, dy, 1)
    setLayout(old => setCardFrame(old, card, frame))
  }

  return <>
    <div className="md-canvas-bar">
      <nav aria-label="캔버스 탐색 경로">
        <button onClick={() => onNavigate([])}>문서 전체</button>
        {path.map((item, index) => <span key={index + ':' + item.id}><ChevronRight size={14} />
          <button title={item.title} onClick={() => onNavigate(path.slice(0, index + 1))}>{item.title}</button>
        </span>)}
      </nav>
      {cards.length > 1 && <select aria-label="카드로 이동" value="" onChange={(event) => reveal(Number(event.target.value))}>
        <option value="" disabled>카드 {cards.length}개</option>
        {ordered.map((card, index) => <option key={card.id} value={index}>{index + 1}. {card.title}</option>)}
      </select>}
      <button className="icon-button" aria-label="축소" disabled={layout.zoom <= 0.25} onClick={() => zoom(1 / 1.2)}><Minus size={15} /></button>
      <button className="md-canvas-scale" title="100%로 보기" onClick={() => zoom(1 / layout.zoom)}>{Math.round(layout.zoom * 100)}%</button>
      <button className="icon-button" aria-label="확대" disabled={layout.zoom >= 3} onClick={() => zoom(1.2)}><Plus size={15} /></button>
      <button className="md-canvas-fit" aria-label="화면에 맞추기" aria-pressed={!!fitting && !!cards.length}
        aria-description={fitting === 'width' ? '너비 맞춤' : fitting === 'all' ? '전체 맞춤' : '맞춤 해제'}
        title={fitting === 'width' ? '너비 맞춤 · 클릭하여 전체 맞춤' : fitting === 'all' ? '전체 맞춤 · 클릭하여 너비 맞춤' : '너비 맞춤'}
        data-fit={cards.length ? fitting : null} disabled={!cards.length}
        onClick={() => updateLayout((old) => ({ ...old, fit: old.fit === 'width' ? 'all' : 'width', widthAnchor: undefined }))}>
        <MoveHorizontal size={15} /><Maximize size={15} />
      </button>
      <button className="icon-button" aria-label="배치 초기화" title="배치 초기화"
        onClick={() => updateLayout(initialLayout(ordered, viewport.current!.clientWidth))}><RotateCcw size={15} /></button>
    </div>
    <div className="md-canvas-body">
      <div className="md-canvas-viewport" data-space={space || undefined} data-drag={action} tabIndex={0} ref={viewport} style={{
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
        onPointerDownCapture={(event) => start(event, 'pan')} onPointerMove={move}
        onDragStartCapture={(event) => event.preventDefault()}
        onAuxClickCapture={(event) => { if (event.button === 1) event.preventDefault() }}
        onLostPointerCapture={(event) => {
          if (drag.current && drag.current.id !== event.pointerId) return
          drag.current = null
          setAction(null)
        }}>
        {!cards.length && <p className="md-canvas-empty">표시할 내용이 없습니다.</p>}
        <div className="md-canvas-stage" style={{ transform: `translate(${-layout.left}px, ${-layout.top}px) scale(${layout.zoom})` }}>
          {cards.map((card) => {
            const frame = layout.frames[card.id]!
            return <article key={card.id} data-enterable={card.children ? true : undefined} aria-label={card.title} onPointerDown={() => setFront(card.id)}
              onClick={(event) => {
                if (!card.children || !(event.ctrlKey || event.metaKey) || event.defaultPrevented) return
                if ((event.target as Element).closest('.markdown-preview-reference, .blocked-image, a, button:not(.md-canvas-grip), input, select, textarea, [role="button"]')) return
                onNavigate([...path, card])
              }}
              style={{ left: frame.x, top: frame.y, width: frame.width, zIndex: front === card.id ? 1 : 0 }}>
              <header>
                <button className="md-canvas-grip" aria-label={card.title + ' 이동'} title="드래그 또는 방향키로 이동"
                  onPointerDown={(event) => { if (!card.children || !(event.ctrlKey || event.metaKey)) start(event, 'move', card.id) }} onKeyDown={(event) => nudge(event, card.id, 'move')}>
                  <GripVertical size={15} /><span>{card.title}</span>
                </button>
                <button className="md-canvas-copy" aria-label={card.title + ' 마크다운 복사'} title="마크다운 복사"
                  onClick={() => onCopy(card.source)}><Copy size={14} /></button>
                {card.children && <button className="md-canvas-enter" aria-label={card.title + ' 하위 보기'} title="하위 보기 (Ctrl/Cmd + 클릭)"
                  onClick={() => onNavigate([...path, card])}><ChevronRight size={17} /></button>}
              </header>
              <MarkdownPreview source={card.source} definitions={card.id === 'yaml' ? undefined : definitions} onEnterEmbed={onEnterEmbed}
                context={{ ...context, instanceId: context.instanceId + '/' + card.id }} ancestors={context.ancestors} depth={context.depth} />
              <button className="md-canvas-resize" aria-label={card.title + ' 폭 조절'} title="드래그 또는 좌우 방향키로 폭 조절"
                onPointerDown={(event) => start(event, 'resize', card.id)} onKeyDown={(event) => nudge(event, card.id, 'resize')} />
            </article>
          })}
        </div>
      </div>
      {cards.length > 1 && <CanvasOrderPanel cards={ordered} onReveal={reveal}
        onMove={(from, to) => updateLayout(old => reorderCards(old, from, to))} />}
    </div>
  </>
}
