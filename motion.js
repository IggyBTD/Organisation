'use strict';
// The two drags, pulling the log screen down and swiping a row away, and the spring that ends them.
const Motion = (() => {
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Carries on from where the finger let go, at the speed it had. A damping of 1 never overshoots.
  function spring(from, to, speed, draw, done = () => {}, damping = 0.8) {
    if (still()) { draw(to); done(); return () => {}; }
    const w = 18; // settles in about a third of a second
    let x = from - to, v = speed, before = 0, frame = 0;
    const step = (now) => {
      const dt = before ? Math.min(0.032, (now - before) / 1000) : 0.016;
      before = now;
      v += (-w * w * x - 2 * damping * w * v) * dt;
      x += v * dt;
      if (Math.abs(x) < 0.5 && Math.abs(v) < 20) { draw(to); done(); return; }
      draw(to + x);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }
  // Where a flick would come to rest, with the slowdown of an iPhone scroll view.
  const rest = (at, speed) => at + speed * 0.499;

  // Follows one finger along one axis. begin returns the handlers for this drag, or nothing to ignore it.
  function drag(root, axis, begin) {
    let on = null;
    root.addEventListener('pointerdown', (e) => {
      if (on || !e.isPrimary || e.button !== 0) return;
      const handlers = begin(e);
      if (handlers) on = { ...handlers, id: e.pointerId, x: e.clientX, y: e.clientY, moving: false, trail: [] };
    });
    window.addEventListener('pointermove', (e) => {
      if (!on || e.pointerId !== on.id) return;
      const dx = e.clientX - on.x, dy = e.clientY - on.y;
      const along = axis === 'x' ? dx : dy, across = axis === 'x' ? dy : dx;
      if (!on.moving) {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(across) >= Math.abs(along)) { on = null; return; }
        on.moving = true;
        on.start = along; // the first few points only told us the direction, so nothing jumps
        root.setPointerCapture(e.pointerId);
      }
      on.trail = [...on.trail.filter((p) => e.timeStamp - p.t < 80), { t: e.timeStamp, at: along }];
      on.move(along - on.start);
    });
    const release = (e) => {
      if (!on || e.pointerId !== on.id) return;
      const { moving, end, trail, start } = on;
      on = null;
      if (!moving) return;
      // the finger's last movement is not also a tap
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 50);
      const a = trail[0], b = trail[trail.length - 1];
      const speed = b.t > a.t && e.timeStamp - b.t < 80 ? ((b.at - a.at) / (b.t - a.t)) * 1000 : 0;
      end(b.at - start, speed, e.type === 'pointercancel');
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
  }

  return { still, spring, rest, drag };
})();
