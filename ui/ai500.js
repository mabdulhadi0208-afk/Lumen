// Wisp AI (ai500): the last touches that need both ai41.js and agent43.js loaded. The Ask / Do it for me switch
// becomes a small toggle inside the composer, and a live interface refresh never reloads the chrome while a chat is
// open or an answer is arriving (that reload is what used to cut answers off part-way).
;(() => {
  const mode = document.getElementById('ai-mode'), slot = document.getElementById('ai-modeslot')
  if (mode && slot) { slot.appendChild(mode); for (const b of mode.querySelectorAll('button')) b.classList.add('a5-mt') }
  if (typeof placeAgInd === 'function') requestAnimationFrame(() => placeAgInd(true))
  const busy = window.__liveBusy
  window.__liveBusy = () => !!((busy && busy()) || (window.__aiBusy && window.__aiBusy()))
  // the brand marks follow the app icon and the light or dark look
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (typeof paintMark === 'function') paintMark() })
  if (typeof api !== 'undefined') api.on('settings', () => { if (typeof paintMark === 'function') paintMark() })
  // the chip row fades at its end only when it really overflows (then it scrolls); otherwise nothing is faded
  const row = document.querySelector('#aipanel .a5-chips')
  if (row) { const fit = () => row.classList.toggle('over', row.scrollWidth > row.clientWidth + 1); new ResizeObserver(fit).observe(row); new MutationObserver(fit).observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'], characterData: true }) }
})()
