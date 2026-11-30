const THE_VIEWER_EXTENSION_ID = 'aakidhcncmleejhemgoijcabcicoijeo'

interface UserAgentDataLike {
  mobile: boolean
  brands: Array<{ brand: string; version: string }>
}

export function isChromeExtensionCheckSupported(): boolean {
  const userAgentData = (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData
  if (userAgentData) {
    return !userAgentData.mobile && userAgentData.brands.some(({ brand }) => brand === 'Google Chrome')
  }
  const userAgent = navigator.userAgent
  return /Chrome\//.test(userAgent)
    && !/(Android|iPhone|iPad|iPod|Mobile|Edg|OPR|Opera|Brave|Vivaldi|SamsungBrowser|YaBrowser|DuckDuckGo|CriOS)\//i.test(userAgent)
}

export async function isTheViewerExtensionInstalled(): Promise<boolean> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`chrome-extension://${THE_VIEWER_EXTENSION_ID}/extension.html`, {
      cache: 'no-store',
      signal: controller.signal
    })
    return response.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timeout)
  }
}
