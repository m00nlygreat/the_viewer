import { useId, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, GripVertical, ListOrdered, X } from 'lucide-react'
import type { CanvasCard } from './canvas'

interface Props {
  cards: CanvasCard[]
  onMove: (from: number, to: number) => void
  onReveal: (index: number) => void
}

export function CanvasOrderPanel({ cards, onMove, onReveal }: Props) {
  const id = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState<number | null>(null)
  const [target, setTarget] = useState<number | null>(null)

  function close() {
    setOpen(false)
    toggle.current?.focus()
  }

  return <div className="md-order" data-open={open || undefined} onKeyDown={(event) => {
    if (open && event.key === 'Escape') {
      event.stopPropagation()
      close()
    }
  }}>
    <button className="md-order-toggle" ref={toggle} title="카드 순서" aria-label="카드 순서"
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <ListOrdered size={20} />
    </button>
    <aside id={id} hidden={!open} aria-label="카드 순서">
      <header>카드 순서 <small>{cards.length}</small>
        <button aria-label="카드 순서 닫기" onClick={close}><X size={16} /></button>
      </header>
      {open && <ol>
        {cards.map((card, index) => <li key={card.id}
          data-drop={target === index && drag !== null && drag !== index ? (drag < index ? 'after' : 'before') : undefined}
          onDragOver={(event) => {
            if (drag === null) return
            event.preventDefault()
            setTarget(index)
          }}
          onDrop={(event) => {
            if (drag === null) return
            event.preventDefault()
            event.stopPropagation()
            onMove(drag, index)
            setDrag(null)
            setTarget(null)
          }}>
          <span draggable title="드래그하여 순서 변경" onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', card.id)
            setDrag(index)
          }} onDragEnd={() => { setDrag(null); setTarget(null) }}><GripVertical size={15} /></span>
          <button className="md-order-title" title={card.title} onClick={() => onReveal(index)}>
            {index + 1}. {card.title}
          </button>
          <button aria-label={card.title + ' 위로'} title="위로" disabled={!index}
            onClick={() => onMove(index, index - 1)}><ChevronUp size={16} /></button>
          <button aria-label={card.title + ' 아래로'} title="아래로" disabled={index === cards.length - 1}
            onClick={() => onMove(index, index + 1)}><ChevronDown size={16} /></button>
        </li>)}
      </ol>}
    </aside>
  </div>
}
