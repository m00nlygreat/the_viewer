import { ChevronDown, Command, Download, FileText, FolderOpen, LogOut, Moon, Redo2, Save, Settings2, Share2, Sun, Undo2 } from 'lucide-react'
import type { FileBackedCsvDocument, ViewerDocument } from '../domain/types'
import { displaySourceUrl } from '../domain/sourceLocation'
import { safeDisplayFileName } from './displayName'

type DisplayMode = ViewerDocument['mode'] | 'canvas'

interface HeaderProps {
  canvas?: boolean
  document: ViewerDocument | FileBackedCsvDocument | null
  csvWorkspace?: boolean
  theme: 'light' | 'dark'
  canShare: boolean
  saveLabel: '저장' | '다운로드'
  onModeChange: (mode: DisplayMode) => void
  onThemeChange: (theme: 'light' | 'dark') => void
  onUndo: () => void
  onRedo: () => void
  onSave: () => void
  onShare: () => void
  onClose: () => void
  onPickFiles: () => void
  onOpenCommands: () => void
  onOpenSettings: () => void
  onBrowseFolder?: () => void
}

export function DocumentHeader(props: HeaderProps) {
  const { document, canvas, csvWorkspace = false, theme, canShare, saveLabel, onModeChange, onThemeChange, onUndo, onRedo, onSave, onShare, onClose, onPickFiles, onOpenCommands, onOpenSettings, onBrowseFolder } = props
  const unsupported = document && 'contentKind' in document && document.contentKind === 'unsupported'
  const plainText = document && 'contentKind' in document && document.contentKind === 'plain-text'
  const badge = plainText ? 'TXT' : unsupported ? '?' : document?.format.toUpperCase()
  const canUndo = !canvas && (document ? ('capabilities' in document ? document.capabilities.canUndo : !unsupported) : false)
  const readOnlyCsv = Boolean(document && 'storageKind' in document && document.storageKind === 'file-csv')
  const sourceLocation = document ? getSourceLocationLabel(document) : null
  return <>
  <header className="topbar">
    <button className="mobile-menu icon-button" aria-label="열린 파일" onClick={onOpenCommands}><span className="visually-hidden">열린 파일</span><Command size={17} /></button>
    <div className="topbar-document">
      <span className="topbar-file-icon">{document ? <span className={`file-badge format-${document.format}`}>{badge}</span> : <FileText size={16} />}</span>
      <div className="topbar-document-meta">
        <div className="topbar-title-line">
          <span className="topbar-name">{document ? safeDisplayFileName(document.name) : '작업 공간'}</span>
          {sourceLocation && <span className="topbar-source-location" title={sourceLocation}>{sourceLocation}</span>}
          {document?.isDirty && <span className="modified-pill">수정됨</span>}
          {document && 'parentId' in document && document.parentId && <span className="parent-tag">첨부에서 열림</span>}
        </div>
      </div>
    </div>
    <div className="topbar-actions">
      {document ? <>
        <button className="mobile-folder-browse icon-button" aria-label="폴더 탐색" title="폴더 탐색" onClick={onBrowseFolder}><FolderOpen size={16} /></button>
        {(canUndo || readOnlyCsv) && <button className="icon-button desktop-only" aria-label="실행 취소" title={readOnlyCsv ? '파일 기반 CSV는 실행 취소를 지원하지 않습니다' : '실행 취소'} disabled={!canUndo} onClick={onUndo}><Undo2 size={15} /></button>}
        {(canUndo || readOnlyCsv) && <button className="icon-button desktop-only" aria-label="다시 실행" title={readOnlyCsv ? '파일 기반 CSV는 다시 실행을 지원하지 않습니다' : '다시 실행'} disabled={!canUndo} onClick={onRedo}><Redo2 size={15} /></button>}
        {!canvas && !unsupported && <button className="primary-button export-button" aria-label={saveLabel} onClick={onSave}>{saveLabel === '저장' ? <Save size={14} /> : <Download size={14} />}<span>{saveLabel}</span><ChevronDown size={12} /></button>}
        {(canUndo || readOnlyCsv) && <div className="topbar-divider desktop-only" />}
        {csvWorkspace ? <div id="csv-view-tabs-desktop-slot" className="topbar-csv-tabs-slot" /> : !unsupported && !plainText && <DocumentModeTabs canvas={canvas} document={document} placement="desktop" onModeChange={onModeChange} />}
        {readOnlyCsv && <span className="csv-readonly-pill" title="파일 기반 CSV는 조회 전용이며 데이터 수정·Undo·원본 덮어쓰기를 지원하지 않습니다">읽기 전용 · {formatBytes(document.size)}</span>}
        <button className="icon-button theme-toggle" aria-label={`현재 ${theme === 'dark' ? '다크' : '라이트'} 테마; 테마 변경`} title="테마 전환" onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</button>
        {canShare && !unsupported && <button className="icon-button desktop-only" aria-label="시스템 공유" title="시스템 공유" onClick={onShare}><Share2 size={15} /></button>}
        <button className="icon-button close-current" aria-label="현재 파일 닫기" onClick={onClose}><LogOut size={15} /></button>
      </> : <>
        <button className="mobile-folder-browse icon-button" aria-label="폴더 탐색" title="폴더 탐색" onClick={onBrowseFolder}><FolderOpen size={16} /></button>
        <button className="icon-button theme-toggle" aria-label="테마 설정" onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</button>
        <button className="icon-button" aria-label="설정" onClick={onOpenSettings}><Settings2 size={16} /></button>
        <button className="primary-button" onClick={onPickFiles}><FolderOpen size={14} /><span>파일 열기</span></button>
      </>}
    </div>
  </header>
  {csvWorkspace && <div id="csv-view-tabs-mobile-slot" className="mobile-csv-tabs-slot" />}
  </>
}

function getSourceLocationLabel(document: ViewerDocument | FileBackedCsvDocument): string | null {
  if ('parentId' in document && document.parentId) return null
  const source = 'sourceLocation' in document ? document.sourceLocation : undefined
  if (source?.kind === 'url') return displaySourceUrl(source.url)
  if (document.folderRef?.path) return document.folderRef.path
  return null
}

export function DocumentActionBar({ document, canvas, saveLabel, onModeChange, onUndo, onRedo, onSave }: Pick<HeaderProps, 'canvas' | 'document' | 'saveLabel' | 'onModeChange' | 'onUndo' | 'onRedo' | 'onSave'>) {
  if (!document || ('contentKind' in document && document.contentKind === 'unsupported')) return null
  const canUndo = !canvas && ('capabilities' in document ? document.capabilities.canUndo : true)
  const readOnlyCsv = 'storageKind' in document && document.storageKind === 'file-csv'
  return <nav className="mobile-action-bar" aria-label="문서 동작">
    {(canUndo || readOnlyCsv) && <button className="secondary-button mobile-history" aria-label="실행 취소" title={readOnlyCsv ? '파일 기반 CSV는 실행 취소를 지원하지 않습니다' : undefined} disabled={!canUndo} onClick={onUndo}><Undo2 size={17} /></button>}
    {(canUndo || readOnlyCsv) && <button className="secondary-button mobile-history" aria-label="다시 실행" title={readOnlyCsv ? '파일 기반 CSV는 다시 실행을 지원하지 않습니다' : undefined} disabled={!canUndo} onClick={onRedo}><Redo2 size={17} /></button>}
    {!canvas && <button className="primary-button mobile-export" aria-label={saveLabel} title={saveLabel} onClick={onSave}>{saveLabel === '저장' ? <Save size={15} /> : <Download size={15} />}<span>{saveLabel}</span></button>}
    {document.format !== 'csv' && (!('contentKind' in document) || document.contentKind !== 'plain-text') && <DocumentModeTabs canvas={canvas} document={document} placement="mobile" onModeChange={onModeChange} />}
  </nav>
}

function formatBytes(value: number): string {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KiB`
  return `${value} B`
}

function DocumentModeTabs({ document, canvas, placement, onModeChange }: { document: ViewerDocument | FileBackedCsvDocument; canvas?: boolean; placement: 'desktop' | 'mobile'; onModeChange: HeaderProps['onModeChange'] }) {
  const active = canvas ? 'canvas' : document.mode
  const modes: DisplayMode[] = document.format === 'md' ? ['view', 'canvas', 'source'] : ['view', 'source']
  const label: Record<DisplayMode, string> = { canvas: '캔버스', view: '보기', source: '원본' }
  return <div className="mode-switch" role="tablist" aria-label="문서 탭" onKeyDown={(event) => {
    const value = event.target instanceof HTMLButtonElement ? event.target.dataset.mode : undefined
    const current = value === 'canvas' || value === 'view' || value === 'source' ? value : undefined
    const index = current ? modes.indexOf(current) : -1
    const next = event.key === 'ArrowRight' ? (index + 1) % modes.length : event.key === 'ArrowLeft' ? (index + modes.length - 1) % modes.length : event.key === 'Home' ? 0 : event.key === 'End' ? modes.length - 1 : -1
    if (next < 0) return
    event.preventDefault()
    const mode = modes[next]!
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-mode="${mode}"]`)?.focus()
    onModeChange(mode)
  }}>{modes.map((mode) => <button key={mode} id={`document-${document.id}-${placement}-tab-${mode}`} data-mode={mode} role="tab" aria-controls={`document-panel-${document.id}`} aria-selected={active === mode} tabIndex={active === mode ? 0 : -1} className={active === mode ? 'active' : ''} onClick={() => onModeChange(mode)}>{label[mode]}</button>)}</div>
}
