// tells the service worker the test page is ready (the top page only)
if (window === top) chrome.runtime.sendMessage({ ready: location.pathname }).catch(() => {})
