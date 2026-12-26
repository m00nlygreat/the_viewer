import { useEffect, useRef } from 'react'
import DOMPurify from 'dompurify'
import { renderMarkdownMarkup, markdownLinkAttributes, type MarkdownDefinitions } from '../../domain/markdown'
import { collectMarkdownReferences, isMarkdownEmbed, prepareObsidianReferences } from '../../domain/markdownReferences'
import type { MarkdownEmbedTarget, MarkdownReferenceContext } from './localReferenceState'
import { markdownReferenceKey } from './localReferenceState'
import { parseLocalReference } from '../../domain/folderPaths'
import { LocalReferenceWidgetView } from './LocalReferenceWidget'
import { renderWidgetRoot, unmountWidgetRoot } from '../../components/reactWidgetRoot'
import { createPreviewReferenceIndex } from './previewReferenceIndex'

interface Props {
  source: string
  context: MarkdownReferenceContext
  ancestors: MarkdownReferenceContext['ancestors']
  depth: number
  definitions?: MarkdownDefinitions
  onEnterEmbed?: (target: MarkdownEmbedTarget) => void
}

export function MarkdownPreview({ source, context, ancestors, depth, definitions, onEnterEmbed }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const mounted = useRef(new Map<string, HTMLSpanElement>())
  const contextRef = useRef(context)
  contextRef.current = context
  const ancestorsRef = useRef(ancestors)
  ancestorsRef.current = ancestors
  const depthRef = useRef(depth)
  depthRef.current = depth
  const ancestorKey = ancestors.map((ancestor) => `${ancestor.folderId}\u0000${ancestor.path}\u0000${ancestor.fragment}`).join('\u0001')
  useEffect(() => {
    const element = host.current
    if (!element) return
    const currentContext = contextRef.current
    const currentAncestors = ancestorsRef.current
    const currentDepth = depthRef.current
    const targets = definitions && new Map(Object.entries(definitions).map(([key, value]) => [key.toLocaleLowerCase(), value.href]))
    const references = collectMarkdownReferences(source, targets)
    const referenceIndex = createPreviewReferenceIndex(references)
    const validKeys = new Set(references.filter(isLocalReferenceForPreview).map((reference) => markdownReferenceKey(currentContext.instanceId, reference)))
    currentContext.referenceState.retain(currentContext.instanceId, validKeys)
    const prepared = prepareObsidianReferences(source, references)
    const template = document.createElement('template')
    template.innerHTML = DOMPurify.sanitize(renderMarkdownMarkup(prepared.source, definitions), { FORBID_TAGS: ['img', 'iframe', 'video', 'audio', 'style', 'link', 'form', 'input'], FORBID_ATTR: ['style', 'src', 'srcset'] })
    const activeRoots = new Set<string>()
    const used = new Set<number>()
    const mountReference = (placeholder: HTMLSpanElement, reference: ReturnType<typeof collectMarkdownReferences>[number]) => {
      const key = markdownReferenceKey(currentContext.instanceId, reference)
      activeRoots.add(key)
      const entry = mounted.current.get(key)
      if (entry) placeholder.replaceWith(entry)
      else mounted.current.set(key, placeholder)
      renderWidgetRoot(entry ?? placeholder, <LocalReferenceWidgetView reference={reference} onEnterEmbed={onEnterEmbed}
        context={{ ...currentContext, ancestors: currentAncestors, depth: currentDepth }} />)
    }
    for (const link of Array.from(template.content.querySelectorAll('a[href]'))) {
      const href = link.getAttribute('href') ?? ''
      const safe = markdownLinkAttributes(href)
      if (safe && /^https?:/iu.test(safe.href)) continue
      if (!currentContext.services) {
        link.replaceWith(document.createTextNode(link.textContent ?? href))
        continue
      }
      const tokenReference = prepared.byToken.get(href)
      const index = referenceIndex.find(tokenReference, href, 'link', used)
      if (index < 0) { link.replaceWith(document.createTextNode(link.textContent ?? href)); continue }
      const placeholder = document.createElement('span')
      placeholder.className = 'markdown-preview-reference'
      link.replaceWith(placeholder)
      mountReference(placeholder, references[index]!)
    }
    for (const image of Array.from(template.content.querySelectorAll('.blocked-image[data-image-target]'))) {
      const target = image.getAttribute('data-image-target') ?? ''
      const tokenReference = prepared.byToken.get(target)
      const index = referenceIndex.find(tokenReference, target, 'embed', used)
      if (index < 0 || (!currentContext.services && !isMarkdownEmbed(references[index]!))) continue
      const placeholder = document.createElement('span')
      placeholder.className = 'markdown-preview-reference'
      image.replaceWith(placeholder)
      mountReference(placeholder, references[index]!)
    }
    element.replaceChildren(template.content)
    for (const [key, entry] of mounted.current) {
      if (activeRoots.has(key)) continue
      unmountWidgetRoot(entry)
      mounted.current.delete(key)
    }
  }, [ancestorKey, context.folderId, context.generation, context.instanceId, context.ownerPath, context.ownerText, context.referenceState, context.services, depth, source, definitions, onEnterEmbed])
  useEffect(() => () => {
    for (const entry of mounted.current.values()) unmountWidgetRoot(entry)
    mounted.current.clear()
  }, [])
  return <div ref={host} className="local-markdown-preview" />
}

function isLocalReferenceForPreview(reference: ReturnType<typeof collectMarkdownReferences>[number]): boolean {
  return parseLocalReference(reference.target, reference.kind.startsWith('obsidian') ? 'obsidian' : 'markdown').kind !== 'external'
}
