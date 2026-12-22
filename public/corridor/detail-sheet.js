// Mobile product details: a sheet that first leaves the garment in view above it, then covers the
// screen as it is scrolled. The browser's own scrolling moves the sheet, so it follows the finger.
const PULL_TO_CLOSE = 70;

const clamp01 = value => Math.min(1, Math.max(0, value));

export function createDetailSheet({ detail, peek, title, onDismiss }) {
  const sheet = {
    /** Height in px of the open space above the resting sheet; 0 where the panel is not a sheet. */
    space: 0,
    /** 0 while resting, 1 once the sheet covers the whole screen. */
    cover: 0,
    measure() {
      sheet.space = peek.offsetHeight;
      follow();
    },
    /** Return to the resting position, gliding there when another piece replaces an open one. */
    rest(smooth) {
      if (!smooth) detail.scrollTop = 0;
      else {
        detail.scrollTop = Math.min(detail.scrollTop, sheet.space);
        detail.scrollTo({ top: 0, behavior: 'smooth' });
      }
      sheet.measure();
    },
    /** Tell the closing transition how far down the sheet has to travel from where it is now. */
    leave() {
      detail.style.setProperty('--sheet-exit', `${detail.clientHeight - sheet.space * (1 - sheet.cover)}px`);
    },
  };

  function follow() {
    const cover = sheet.space ? clamp01(detail.scrollTop / sheet.space) : 0;
    if (cover !== sheet.cover) {
      sheet.cover = cover;
      detail.style.setProperty('--cover', cover.toFixed(4));
    }
    detail.classList.toggle('titled', sheet.space > 0 && detail.scrollTop > sheet.space + title.offsetHeight);
  }
  detail.addEventListener('scroll', follow, { passive: true });

  let pull = null;
  detail.addEventListener('touchstart', event => {
    pull = sheet.space && detail.scrollTop <= 0 && event.touches.length === 1
      ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
  }, { passive: true });
  detail.addEventListener('touchend', event => {
    if (!pull) return;
    const dx = event.changedTouches[0].clientX - pull.x, dy = event.changedTouches[0].clientY - pull.y;
    pull = null;
    if (dy > PULL_TO_CLOSE && dy > Math.abs(dx) * 1.5 && detail.scrollTop <= 0) onDismiss();
  }, { passive: true });
  detail.addEventListener('touchcancel', () => { pull = null; }, { passive: true });

  return sheet;
}
