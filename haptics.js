'use strict';
// One door to every haptic. The native wrapper gets the full patterns. Safari only
// ticks when a real finger lands on an iOS switch, so there key buttons wear one.
const Haptics = (() => {
  const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.haptics;
  const overlay = !bridge && 'switch' in document.createElement('input');

  function rising(ms) {
    const out = [];
    for (let t = 0; t < ms;) {
      const p = t / ms, on = Math.round(5 + 22 * p), off = Math.round(55 - 45 * p);
      out.push(on, off);
      t += on + off;
    }
    return out;
  }
  function play(type, extra = {}) {
    if (bridge) bridge.postMessage({ type, ...extra });
    else if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
      navigator.vibrate({ tick: 8, double: [12, extra.gap || 60, 16], rise: rising(extra.ms || 0), thud: 50 }[type]);
    }
  }
  // Wraps a button so that, in Safari, the finger actually hits a switch.
  const wrap = (html) => (overlay
    ? `<span class="hx">${html}<label class="hxl" aria-hidden="true"><input type="checkbox" switch tabindex="-1"></label></span>`
    : html);

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.matches('.hxl input')) { e.stopPropagation(); return; }
    if (t.classList.contains('hxl')) { const b = t.previousElementSibling; if (!b.disabled) b.click(); return; }
    // Two quick taps on any button; the gap grows the lower it sits on the screen.
    const button = t.closest('button, label.file');
    if (!button || button.matches('#nav [data-act=tab]')) return;
    const y = Math.max(0, Math.min(1, button.getBoundingClientRect().top / window.innerHeight));
    if (bridge || !overlay) play('double', { gap: Number(button.dataset.gap) || Math.round(35 + 70 * y) });
  }, true);

  return { play, wrap, bridge };
})();
