// The ring round the plan and the 3D view is for someone who got there with Tab (U14). Chrome
// also shows :focus-visible after a shortcut typed into a canvas that was clicked, which drew a
// blue frame round the whole plan mid-drawing. So the ring shows only once Tab has been
// pressed, until the next pointer press.

if (typeof document !== 'undefined') {
  const root = document.documentElement
  document.addEventListener('keydown', e => {
    if (e.key === 'Tab') root.dataset.tabbing = '1'
  }, true)
  document.addEventListener('pointerdown', () => {
    delete root.dataset.tabbing
  }, true)
}

export {}
