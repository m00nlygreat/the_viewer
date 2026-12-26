// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MarkdownReference } from '../src/domain/markdownReferences'
import { LocalReferenceWidgetView } from '../src/features/markdown/LocalReferenceWidget'
import { MarkdownPreview } from '../src/features/markdown/MarkdownPreview'
import { MarkdownCanvas } from '../src/features/markdown/MarkdownCanvas'
import { LocalReferenceState, type MarkdownReferenceContext, type MarkdownReferenceServices } from '../src/features/markdown/localReferenceState'
import { createPreviewReferenceIndex } from '../src/features/markdown/previewReferenceIndex'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function reference(from: number, target: string, kind: MarkdownReference['kind'] = 'link'): MarkdownReference {
  return { from, to: from + 5, raw: `[x](${target})`, target, kind }
}

let host: HTMLDivElement | undefined
let root: Root | undefined

function renderReference(referenceValue: MarkdownReference, services: MarkdownReferenceServices, referenceState = new LocalReferenceState(), ancestors: MarkdownReferenceContext['ancestors'] = []): void {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  const context: MarkdownReferenceContext = {
    services, referenceState, instanceId: 'root', folderId: 'folder-1', generation: 1,
    ownerPath: 'owner.md', ownerText: referenceValue.raw, ancestors, depth: 0
  }
  act(() => root!.render(createElement(LocalReferenceWidgetView, { reference: referenceValue, context })))
}

function referenceServices(resolveReference: MarkdownReferenceServices['resolveReference']): MarkdownReferenceServices {
  return {
    resolveReference, acquireImage: vi.fn(async () => ({ url: 'blob:image', release: vi.fn() })),
    openFile: vi.fn(), downloadFile: vi.fn(), subscribeDocument: vi.fn(() => () => {})
  }
}

afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  vi.unstubAllGlobals()
  host?.remove()
  root = undefined
  host = undefined
})

describe('Markdown preview reference indexing', () => {
  it('enters only direct Markdown embeds and restores the canvas path one step at a time', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    const services = referenceServices(async (owner, _text, target) => {
      if (target === 'outer.md') return { status: 'markdown', path: 'notes/outer.md', text: '# Outer\n![](inner.md#Part)', revision: 1 }
      if (owner === 'notes/outer.md' && target === 'inner.md#Part') {
        return { status: 'markdown', path: 'notes/inner.md', text: '# Part\nDetails\n# Other\nHidden', fragment: 'Part', revision: 1 }
      }
      return { status: 'error', kind: 'missing', message: 'missing' }
    })
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => root!.render(createElement(MarkdownCanvas, {
      documentId: 'index', revision: 1, source: '# Root\n![[outer.md]]', onCopy: vi.fn(),
      context: { services, referenceState: new LocalReferenceState(), instanceId: 'index', folderId: 'folder',
        generation: 1, ownerPath: 'index.md', ancestors: [], depth: 0 }
    })))
    const path = () => Array.from(host!.querySelectorAll('nav button'), (item) => item.textContent)
    const enter = async (selector: string, meta = false) => {
      await act(async () => {
        host!.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: !meta, metaKey: meta }))
      })
    }
    const back = async () => {
      await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' })) })
    }
    await enter('.local-reference-markdown-embed .local-reference-markdown-embed h1')
    expect(path()).toEqual(['문서 전체'])
    await enter('.local-reference-markdown-embed h1')
    expect(path()).toEqual(['문서 전체', 'outer.md'])
    await enter('.local-reference-embed-toggle', true)
    expect(path()).toEqual(['문서 전체', 'outer.md', 'inner.md#Part'])
    expect(host.textContent).toContain('Details')
    expect(host.textContent).not.toContain('Hidden')
    expect(services.openFile).not.toHaveBeenCalled()
    await back()
    expect(path()).toEqual(['문서 전체', 'outer.md'])
    await back()
    expect(path()).toEqual(['문서 전체'])
  })

  async function preview(source: string, services: MarkdownReferenceServices | null) {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    const context: MarkdownReferenceContext = {
      services, referenceState: new LocalReferenceState(), instanceId: 'canvas', folderId: services ? 'folder' : null,
      generation: 1, ownerPath: 'index.md', ownerText: source, ancestors: [], depth: 0
    }
    await act(async () => {
      root!.render(createElement(MarkdownPreview, { source, context, ancestors: [], depth: 0, definitions: {} }))
    })
    return host
  }

  it('renders Obsidian and Markdown image syntax as collapsible Markdown documents', async () => {
    const resolve = vi.fn<MarkdownReferenceServices['resolveReference']>(async (_path, _text, target) => ({
      status: 'markdown', path: '노트.md', text: '# A\n첫 본문\n# B\n둘째 본문', revision: 1,
      fragment: target.endsWith('#B') ? 'B' : 'A'
    }))
    const services = referenceServices(resolve)
    const element = await preview('![[노트#B]]\n\n![별칭](<하위/한 글.md#A>)\n\n![[노트.md]]', services)
    expect(resolve.mock.calls.map((call) => call[2])).toEqual(['노트#B', '하위/한 글.md#A', '노트.md'])
    expect(services.acquireImage).not.toHaveBeenCalled()
    expect(element.querySelector('.blocked-image')).toBeNull()
    const embeds = element.querySelectorAll('.local-reference-markdown-embed')
    expect(embeds).toHaveLength(3)
    expect(embeds[0]?.textContent).toContain('둘째 본문')
    expect(embeds[0]?.textContent).not.toContain('첫 본문')
    expect(embeds[1]?.textContent).toContain('첫 본문')
    await act(async () => embeds[0]!.querySelector('button')!.click())
    expect(element.textContent).not.toContain('둘째 본문')
  })

  it('keeps unavailable notes distinct from images and ignores inline code', async () => {
    const element = await preview('![[노트]]\n\n![](note.MD)\n\n![[pic.png]]\n\n`![[code]]`', null)
    expect(element.querySelectorAll('.local-reference-markdown-embed')).toHaveLength(2)
    expect(element.querySelectorAll('.blocked-image')).toHaveLength(1)
    expect(element.textContent).toContain('폴더 열기')
    expect(element.querySelector('.embed-error-path')?.textContent).toBe('노트')
    expect(element.querySelector('code')?.textContent).toBe('![[code]]')
  })

  it('shows expired images with the resolved path and no collapse control', async () => {
    const services = referenceServices(async () => ({ status: 'image', path: 'assets/그림.png', mimeType: 'image/png' }))
    services.acquireImage = async () => { throw new DOMException('폴더 읽기 권한이 만료되었습니다.', 'AbortError') }
    const element = await preview('![[그림.png|200]]', services)
    const embed = element.querySelector('.local-reference-static-embed')!
    expect(element.querySelector('[aria-expanded], .local-reference-embed-filename')).toBeNull()
    expect(embed.querySelector('.embed-error-path')?.textContent).toBe('assets/그림.png')
    expect(embed.querySelector('[role="alert"]')?.textContent).toContain('폴더 읽기 권한이 만료되었습니다.')
    expect(embed.querySelector('img')).toBeNull()
  })

  it('keeps the original reference and fragment if a target cannot be resolved', async () => {
    const services = referenceServices(async () => ({ status: 'error', kind: 'missing', message: '파일을 찾지 못했습니다.' }))
    const element = await preview('![[자료/회의록.md#일정]]\n\n![그림](../images/missing.png)', services)
    const paths = element.querySelectorAll('.embed-error-path')
    expect(Array.from(paths, (path) => path.textContent)).toEqual(['자료/회의록.md#일정', '../images/missing.png'])
    expect(element.querySelectorAll('[aria-expanded]')).toHaveLength(1)
    await act(async () => element.querySelector<HTMLButtonElement>('.local-reference-embed-toggle')!.click())
    expect(element.querySelector('.embed-error-path')?.textContent).toBe('../images/missing.png')
  })

  it('can embed a section of a standalone file without a folder', async () => {
    const element = await preview('![[#세부]]\n\n# 세부\n본문\n\n# 다음\n다른 내용', null)
    const embed = element.querySelector('.local-reference-markdown-embed')
    expect(embed?.textContent).toContain('본문')
    expect(embed?.textContent).not.toContain('다른 내용')
  })

  it('matches token references by source range even when parsing produced a new object', () => {
    const references = [reference(0, 'notes/a.md', 'obsidian-link'), reference(10, 'notes/b.md', 'obsidian-link')]
    const index = createPreviewReferenceIndex(references)
    const tokenReference = { ...references[1]! }
    const used = new Set<number>()

    expect(index.find(tokenReference, './__token__', 'link', used)).toBe(1)
    expect(used).toEqual(new Set([1]))
  })

  it('matches repeated raw targets once each and keeps link and embed namespaces separate', () => {
    const references = [reference(0, 'notes/a.md'), reference(10, 'notes/a.md'), reference(20, 'notes/a.md', 'image')]
    const index = createPreviewReferenceIndex(references)
    const used = new Set<number>()

    expect(index.find(undefined, 'notes/a.md', 'link', used)).toBe(0)
    expect(index.find(undefined, 'notes/a.md', 'link', used)).toBe(1)
    expect(index.find(undefined, 'notes/a.md', 'link', used)).toBe(-1)
    expect(index.find(undefined, 'notes/a.md', 'embed', used)).toBe(2)
  })

  it('defers reading a collapsed Markdown embed until it expands', async () => {
    const referenceValue: MarkdownReference = { from: 0, to: 12, raw: '![[note.md]]', target: 'note.md', kind: 'obsidian-embed' }
    const referenceState = new LocalReferenceState()
    referenceState.toggle('root', referenceValue, true)
    const resolveReference = vi.fn<MarkdownReferenceServices['resolveReference']>(async () => ({ status: 'error', kind: 'missing', message: '없음' }))
    renderReference(referenceValue, referenceServices(resolveReference), referenceState)

    await act(async () => { await Promise.resolve() })
    expect(resolveReference).not.toHaveBeenCalled()

    await act(async () => {
      host!.querySelector('button')!.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(resolveReference).toHaveBeenCalledTimes(1)
  })

  it('stops a Markdown embed when its target is already in the ancestor chain', async () => {
    const referenceValue: MarkdownReference = { from: 0, to: 12, raw: '![[nested.md]]', target: 'nested.md', kind: 'obsidian-embed' }
    const referenceState = new LocalReferenceState()
    referenceState.toggle('root', referenceValue, false)
    const resolveReference = vi.fn<MarkdownReferenceServices['resolveReference']>(async () => ({
      status: 'markdown', path: 'notes/nested.md', text: '# nested', revision: 1
    }))
    renderReference(referenceValue, referenceServices(resolveReference), referenceState, [
      { folderId: 'folder-1', path: 'notes/nested.md', fragment: '' }
    ])

    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    expect(resolveReference).toHaveBeenCalledTimes(1)
    expect(host?.textContent).toContain('순환 임베드입니다')
  })
})
