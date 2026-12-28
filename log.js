'use strict';
// The log screen (hour and minute wheels, subject split) and the "session logged" screen.
const LogSheet = (() => {
  const fmt = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  let root = null, closed = null;
  // shades of the one accent, light and dark alternating so neighbours stay apart
  const SHADES = ['#e6c96e', '#8a7840', '#f7eabc', '#5c5130', '#c2a852', '#a8986a'];

  // An empty full-screen dialog that grows out of the button that opened it.
  function mount(label, origin, onClose) {
    root = document.createElement('div');
    root.id = 'sheet';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', label);
    root.style.setProperty('--ox', `${origin.x}px`);
    root.style.setProperty('--oy', `${origin.y}px`);
    root.tabIndex = -1;
    document.body.appendChild(root);
    document.getElementById('main').inert = true;
    document.getElementById('nav').inert = true;
    closed = onClose;
    root.addEventListener('click', (e) => { if (e.target.closest('[data-s=close]')) close(); });
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
  function reveal() {
    void root.offsetWidth;
    root.classList.add('open');
    root.focus({ preventScroll: true });
  }
  function close() {
    const sheet = root;
    root = null;
    document.getElementById('main').inert = false;
    document.getElementById('nav').inert = false;
    sheet.classList.remove('open');
    setTimeout(() => sheet.remove(), still() ? 0 : 380);
    closed();
  }

  /* ---------- session logged ---------- */
  function celebrate(parts, minutes, result) {
    const R = 88, C = 2 * Math.PI * R, gap = 17;
    let start = 0;
    const arcs = parts.map((p, i) => {
      const len = (p.m / minutes) * C, arc = { len: Math.max(0.5, len - gap), at: start + gap / 2, color: SHADES[i] };
      start += len;
      return arc;
    });
    const big = (m) => (m < 60 ? `${m}<small>m</small>` : `${Math.floor(m / 60)}<small>h</small> ${m % 60}<small>m</small>`);
    root.classList.add('logged');
    root.innerHTML = '<div class="result"><div class="ring"><svg viewBox="0 0 200 200" aria-hidden="true">' +
      arcs.map((a) => `<circle cx="100" cy="100" r="${R}" class="ghost" stroke-dasharray="${a.len} ${C}" stroke-dashoffset="${-a.at}"/>`).join('') +
      arcs.map((a) => `<circle cx="100" cy="100" r="${R}" class="fill" style="stroke:${a.color}" stroke-dasharray="0 ${C}" stroke-dashoffset="${-a.at}"/>`).join('') +
      '</svg><div class="inside"><p class="kicker">Session logged</p><p class="gold" aria-hidden="true"></p>' +
      `<p class="week">This week <b>${fmt(result.week)}</b></p></div></div>` +
      `<div class="reveal" role="status"><p class="earned">You made <b>${result.made}</b></p>` +
      `<p class="hint">${result.line}</p>` +
      (result.streak ? `<p class="streak">${result.streak} day streak</p>` : '') +
      `<p class="sr">Logged ${fmt(minutes)}</p></div></div>` +
      `<div class="sheet-foot reveal">${Haptics.wrap('<button class="primary" data-s="close" data-gap="130">Continue</button>')}</div>`;
    const number = root.querySelector('.gold'), fills = [...root.querySelectorAll('.fill')], screen = root;
    const length = still() ? 0 : 1900;
    number.innerHTML = big(0);
    let began = 0;
    function tick(now) {
      if (root !== screen) return;
      began = began || now;
      const p = length ? Math.min(1, (now - began) / length) : 1;
      const e = p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2;
      number.innerHTML = big(Math.round(minutes * e));
      fills.forEach((f, i) => f.setAttribute('stroke-dasharray', `${arcs[i].len * e} ${C}`));
      if (p < 1) { requestAnimationFrame(tick); return; }
      Haptics.play('thud');
      screen.classList.add('shown');
      screen.querySelector('[data-s=close]').focus({ preventScroll: true });
    }
    // let the button's double tap finish before the buzz starts to grow
    setTimeout(() => {
      if (root !== screen) return;
      Haptics.play('rise', { ms: length });
      requestAnimationFrame(tick);
    }, still() ? 0 : 320);
  }

  // Straight to "session logged", for a timer that already knows the time.
  function finish({ parts, min, origin, result, onClose }) {
    if (root) return;
    mount('Session logged', origin, onClose);
    celebrate(parts, min, result);
    reveal();
  }

  function open({ subjects, last, origin, yesterday, note, onLog, onClose }) {
    if (root) return;
    const names = Object.keys(subjects);
    const state = {
      h: Math.floor(last.min / 60), m: last.min % 60,
      picked: names.filter((n) => last.picked.includes(n)), w: {}, latent: false, yesterday: !!yesterday
    };
    const total = () => state.h * 60 + state.m;
    const even = () => { state.picked.forEach((n) => { state.w[n] = 1 / state.picked.length; }); };
    even();

    // Whole minutes per subject that always add up to the total.
    function shares() {
      const t = total(), raw = state.picked.map((n) => state.w[n] * t), out = raw.map((v) => Math.floor(v + 1e-6));
      let left = t - out.reduce((a, b) => a + b, 0);
      raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
      return out;
    }

    const wheel = (id, count, label, pad) => `<div class="wheel" data-w="${id}" role="spinbutton" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="${count - 1}">` +
      `${pad}${range(count).map((i) => `<div class="num" data-i="${i}" aria-hidden="true">${i}</div>`).join('')}${pad}</div>`;
    const space = '<div class="pad"></div><div class="pad"></div>';

    mount('Log a study session', origin, onClose);
    const check = '<svg class="tick" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
    root.innerHTML =
      '<header>' + Haptics.wrap('<button class="cancel" data-s="close">Cancel</button>') +
      '<h2>Log Session</h2><span></span></header>' +
      '<div class="segmented when" role="group" aria-label="Day">' +
      ['Today', 'Yesterday'].map((d) => `<button data-s="day" data-d="${d}">${d}</button>`).join('') + '</div>' +
      (note ? `<p class="hint">${note}</p>` : '') +
      '<div class="sheet-body">' +
      `<div class="wheels"><div class="picker"><div class="band"></div>${wheel('h', 13, 'Hours', space)}<span class="unit" id="hunit">hours</span>` +
      `${wheel('m', 60, 'Minutes', space)}<span class="unit">min</span></div></div>` +
      `<div class="choices" role="group" aria-label="Subjects">${names.map((n) => Haptics.wrap(`<button class="choice" data-s="subject" data-n="${n}" style="--c:${subjects[n].color}"><i></i><span>${n}</span>${check}</button>`)).join('')}</div>` +
      '<div class="split"></div></div><div class="sheet-foot">' +
      '<label class="option"><span>Tie to Latent session</span><input id="latent" type="checkbox" switch></label>' +
      Haptics.wrap('<button class="primary" data-s="log" data-gap="130">Log session</button>') +
      '</div>';
    if ('switch' in root.querySelector('#latent')) root.querySelector('#latent').classList.add('native');

    const q = (s) => root.querySelector(s);
    const splitBox = q('.split'), logButton = q('[data-s=log]');

    /* ---------- wheels ---------- */
    root.querySelectorAll('.wheel').forEach((el) => {
      const id = el.dataset.w, nums = [...el.querySelectorAll('.num')];
      const step = () => nums[0].offsetHeight;
      let frame = 0;
      function shape() {
        frame = 0;
        const at = el.scrollTop / step();
        nums.forEach((n, i) => {
          const d = Math.max(-2.5, Math.min(2.5, i - at));
          n.style.transform = `perspective(420px) rotateX(${-d * 24}deg) scale(${1 - Math.min(Math.abs(d), 2) * 0.14})`;
          n.style.opacity = Math.max(0.08, 1 - Math.abs(d) * 0.46);
        });
      }
      el.scrollTop = state[id] * step();
      el.setAttribute('aria-valuenow', state[id]);
      shape();
      el.addEventListener('scroll', () => {
        if (!frame) frame = requestAnimationFrame(shape);
        const i = Math.max(0, Math.min(nums.length - 1, Math.round(el.scrollTop / step())));
        if (i === state[id]) return;
        state[id] = i;
        el.setAttribute('aria-valuenow', i);
        Haptics.play('tick');
        refresh();
      }, { passive: true });
      const go = (i) => el.scrollTo({ top: i * step(), behavior: still() ? 'auto' : 'smooth' });
      el.addEventListener('click', (e) => { if (e.target.dataset.i) go(Number(e.target.dataset.i)); });
      el.addEventListener('keydown', (e) => {
        const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (d) { e.preventDefault(); go(state[id] + d); }
      });
    });

    /* ---------- split line ---------- */
    function paintSplit() {
      const mins = shares();
      let sum = 0;
      splitBox.querySelectorAll('.seg').forEach((s, i) => { s.style.flexGrow = state.w[state.picked[i]]; });
      splitBox.querySelectorAll('.handle').forEach((h, i) => {
        sum += state.w[state.picked[i]];
        h.style.left = `${sum * 100}%`;
        h.setAttribute('aria-valuenow', Math.round(sum * total()));
      });
      splitBox.querySelectorAll('.legend b').forEach((b, i) => { b.textContent = fmt(mins[i]); });
    }
    function buildSplit() {
      const p = state.picked;
      if (!p.length) { splitBox.innerHTML = '<div class="track"><div class="segs"></div></div><div class="legend"><span>No subject yet</span></div>'; return; }
      splitBox.innerHTML = `<div class="track"><div class="segs">${p.map((n, i) => `<span class="seg" style="background:${SHADES[i]}"></span>`).join('')}</div>` +
        p.slice(1).map((n, i) => `<span class="handle" data-k="${i}" role="slider" tabindex="0" aria-label="Divide ${p[i]} and ${n}" aria-valuemin="0"></span>`).join('') + '</div>' +
        `<div class="legend">${p.map((n, i) => `<span><i style="background:${SHADES[i]}"></i>${n} <b></b></span>`).join('')}</div>`;
      paintSplit();
    }
    // Moves the divider after subject k to a fraction of the whole line.
    function cut(k, frac) {
      const t = total();
      if (!t) return;
      const a = state.picked[k], b = state.picked[k + 1];
      const left = state.picked.slice(0, k).reduce((s, n) => s + state.w[n], 0);
      const right = left + state.w[a] + state.w[b];
      const min = Math.min((right - left) / 2, Math.max(1 / t, 0.04));
      const next = Math.max(left + min, Math.min(right - min, Math.round(frac * t) / t));
      const before = Math.round((left + state.w[a]) * t / 5);
      state.w[a] = next - left;
      state.w[b] = right - next;
      if (Math.round(next * t / 5) !== before) Haptics.play('tick');
      paintSplit();
    }
    splitBox.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('.handle');
      if (!handle) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const box = splitBox.querySelector('.track').getBoundingClientRect();
      const move = (ev) => cut(Number(handle.dataset.k), (ev.clientX - box.left) / box.width);
      const end = () => { ['pointermove', 'pointerup', 'pointercancel'].forEach((t, i) => handle.removeEventListener(t, i ? end : move)); };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    });
    splitBox.addEventListener('keydown', (e) => {
      const handle = e.target.closest('.handle'), d = { ArrowRight: 5, ArrowLeft: -5 }[e.key];
      if (handle && d && total()) { e.preventDefault(); cut(Number(handle.dataset.k), (Number(handle.getAttribute('aria-valuenow')) + d) / total()); }
    });

    function refresh() {
      logButton.disabled = !total() || !state.picked.length;
      q('#hunit').textContent = state.h === 1 ? 'hour' : 'hours';
      logButton.textContent = !state.picked.length ? 'Choose a subject' : !total() ? 'Set a time' : `Log ${fmt(total())}`;
      root.querySelectorAll('.choice').forEach((c) => c.setAttribute('aria-pressed', state.picked.includes(c.dataset.n)));
      root.querySelectorAll('[data-s=day]').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.d === 'Yesterday') === state.yesterday));
      paintSplit();
    }

    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-s]');
      if (!b) return;
      const s = b.dataset.s;
      if (s === 'day') { state.yesterday = b.dataset.d === 'Yesterday'; refresh(); }
      if (s === 'subject') {
        const n = b.dataset.n;
        state.picked = names.filter((x) => (x === n ? !state.picked.includes(n) : state.picked.includes(x)));
        even();
        buildSplit();
        refresh();
      }
      if (s === 'log' && !b.disabled) {
        const mins = shares(), minutes = total();
        const parts = state.picked.map((n, i) => ({ s: n, m: mins[i] })).filter((p) => p.m > 0);
        celebrate(parts, minutes, onLog({ min: minutes, parts, latent: state.latent, yesterday: state.yesterday }));
      }
    });
    q('#latent').addEventListener('change', (e) => { state.latent = e.target.checked; Haptics.play('double', { gap: 95 }); });

    buildSplit();
    refresh();
    reveal();
  }

  return { open, finish };
})();
