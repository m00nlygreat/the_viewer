import { memo } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { useFocusTrap } from './useFocusTrap'

const CHROME_WEB_STORE_URL = 'https://chromewebstore.google.com/detail/aakidhcncmleejhemgoijcabcicoijeo'

export const ChromeExtensionInstallDialog = memo(function ChromeExtensionInstallDialog({ onClose }: { onClose: () => void }) {
  const dialog = useFocusTrap<HTMLElement>()
  return <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialog} className="settings-dialog chrome-extension-dialog" role="dialog" aria-modal="true" aria-labelledby="chrome-extension-install-title">
      <header className="dialog-header"><div><h2 id="chrome-extension-install-title">Chrome 확장 프로그램 설치</h2><p>The Viewer를 Chrome에 연결해 파일을 더 빠르게 여세요.</p></div><button type="button" className="icon-button" aria-label="Chrome 확장 프로그램 설치 안내 닫기" onClick={onClose}><X size={17} /></button></header>
      <div className="settings-content">
        <section className="settings-section"><h3>확장 프로그램의 이점</h3><ul className="chrome-extension-benefits">
          <li>Chrome에서 지원 파일을 열면 The Viewer가 자동으로 열립니다.</li>
          <li>웹페이지의 파일 링크를 우클릭하고 ‘The Viewer로 열기’를 선택할 수 있습니다.</li>
          <li>Chrome 도구 모음에서 The Viewer를 바로 열 수 있습니다.</li>
        </ul></section>
        <section className="settings-section"><h3>로컬 파일 자동 열기</h3><p className="chrome-extension-local-note">로컬 파일을 자동으로 열려면 Chrome 확장 프로그램 설정에서 ‘파일 URL에 대한 액세스 허용’을 켜세요.</p></section>
      </div>
      <div className="dialog-actions chrome-extension-actions"><a className="primary-button" href={CHROME_WEB_STORE_URL} target="_blank" rel="noopener noreferrer">Chrome 웹 스토어에서 설치<ExternalLink size={14} aria-hidden="true" /></a><button type="button" className="secondary-button" onClick={onClose}>닫기</button></div>
    </section>
  </div>
})
