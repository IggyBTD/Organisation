'use strict';
(() => {
  const KEY = 'organisation.v1';
  const SUBJECTS = {
    Maths: { color: '#7d97cc', d: 'M18 7V5H6l7 7-7 7h12v-2' },
    Physics: { color: '#a98bc6', d: 'M3 12a9 3.6 0 1 0 18 0a9 3.6 0 1 0-18 0M7.5 4.2a9 3.6 60 1 0 9 15.6a9 3.6 60 1 0-9-15.6M16.5 4.2a9 3.6 120 1 0-9 15.6a9 3.6 120 1 0 9-15.6M12 11.5v1' },
    'Computer Science': { color: '#6fb3b0', d: 'M8 7l-5 5 5 5M16 7l5 5-5 5' },
    Economics: { color: '#93b56d', d: 'M4 17l6-6 4 4 6-7M14 8h6v6' },
    English: { color: '#cf85a5', d: 'M12 7C9.5 5 6.5 5 4 6v13c2.5-1 5.5-1 8 1 2.5-2 5.5-2 8-1V6c-2.5-1-5.5-1-8 1v12' },
    Spanish: { color: '#d27d6b', d: 'M4 5h16v11h-9l-5 4v-4H4z' }
  };
  const NAMES = Object.keys(SUBJECTS);
  const TABS = [
    ['home', 'Home', 'M12 3l10 9h-3v9h-5v-6h-4v6H5v-9H2z'],
    ['calendar', 'Calendar', 'M7 2h2v2h6V2h2v2h4v5H3V4h4zM3 10h18v11H3z'],
    ['all', 'All time', 'M3 13h5v8H3zM9.5 3h5v18h-5zM16 9h5v12h-5z'],
    ['profile', 'Profile', 'M12 3a4.5 4.5 0 110 9 4.5 4.5 0 010-9zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z']
  ];

  /* ---------- data ---------- */
  const fresh = () => ({
    v: 1, name: '', goalMin: 180, weekendMin: 270, vaultStart: 0, setAt: 0, payouts: [], gone: {},
    targets: { Maths: 10, Physics: 7, Spanish: 1, Economics: 3, 'Computer Science': 3, English: 2 },
    items: [], events: [], last: { min: 30, picked: ['Maths'] }
  });
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const num = (v, fallback) => (Number.isFinite(v) && v >= 0 ? v : fallback);
  // Accepts only the shape this app writes, for both storage and imported backups.
  function clean(raw) {
    const d = fresh();
    if (!raw || raw.v !== 1 || !Array.isArray(raw.items) || !Array.isArray(raw.events)) return null;
    d.name = String(raw.name || '').slice(0, 40);
    d.goalMin = num(raw.goalMin, 180) || 180;
    d.weekendMin = num(raw.weekendMin, 270) || 270;
    d.vaultStart = num(raw.vaultStart, 0);
    d.setAt = num(raw.setAt, 0);
    Object.entries(raw.gone || {}).forEach(([id, t]) => { if (num(t, 0)) d.gone[id] = t; });
    d.payouts = (Array.isArray(raw.payouts) ? raw.payouts : []).filter((p) => p && isDate(p.date) && num(p.cents, 0) > 0)
      .map((p) => ({ id: String(p.id), date: p.date, cents: Math.round(p.cents), note: String(p.note || '').slice(0, 80), at: num(p.at, 0) }));
    NAMES.forEach((n) => { d.targets[n] = num(raw.targets && raw.targets[n], d.targets[n]) || d.targets[n]; });
    d.items = raw.items.filter((i) => i && (i.type === 'task' || i.type === 'study')).map((i) => ({
      id: String(i.id), type: i.type, name: String(i.name || '').slice(0, 120),
      subject: NAMES.includes(i.subject) ? i.subject : NAMES[0],
      min: num(i.min, 0), done: isDate(i.done) ? i.done : null, marked: !!i.marked, latent: !!i.latent,
      date: isDate(i.date) ? i.date : null, time: /^\d{2}:\d{2}$/.test(i.time) ? i.time : '',
      parts: Array.isArray(i.parts) ? i.parts.filter((p) => p && NAMES.includes(p.s) && num(p.m, 0) > 0).map((p) => ({ s: p.s, m: p.m })) : [],
      at: num(i.at, 0)
    }));
    if (raw.last && Array.isArray(raw.last.picked)) d.last = { min: Math.min(779, Math.floor(num(raw.last.min, 30))), picked: raw.last.picked.filter((n) => NAMES.includes(n)) };
    d.events = raw.events.filter((e) => e && isDate(e.date)).map((e) => ({
      id: String(e.id), date: e.date, name: String(e.name || '').slice(0, 120),
      time: /^\d{2}:\d{2}$/.test(e.time) ? e.time : '', at: num(e.at, 0)
    }));
    return d;
  }
  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY))) || fresh(); } catch { return fresh(); }
  }
  let data = load();
  let saveFailed = false;
  const copy = (d) => JSON.parse(JSON.stringify(d));
  let saved = copy(data);
  function write() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); saveFailed = false; } catch { saveFailed = true; }
    saved = copy(data);
  }
  // Stamps whatever changed since the last save, so two devices can tell which copy is newer.
  function stamp() {
    const now = Date.now();
    ['items', 'events', 'payouts'].forEach((k) => {
      const before = new Map(saved[k].map((r) => [r.id, JSON.stringify(r)]));
      data[k].forEach((r) => { if (before.get(r.id) !== JSON.stringify(r)) r.at = now; before.delete(r.id); });
      before.forEach((v, id) => { data.gone[id] = now; });
    });
    if (['name', 'goalMin', 'weekendMin', 'vaultStart', 'targets'].some((k) => JSON.stringify(saved[k]) !== JSON.stringify(data[k]))) data.setAt = now;
  }
  function save() { stamp(); write(); Sync.soon(); }

  /* ---------- helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => key(new Date());
  const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmt = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`);
  // Pay climbs through the day: the first hour is worth little, the second more, every hour after that the most.
  const RATES = [50, 150, 250]; // cents for the 1st hour, the 2nd, and each later one
  const payFor = (m) => Math.round((Math.min(m, 60) * RATES[0] + Math.max(0, Math.min(m - 60, 60)) * RATES[1] + Math.max(0, m - 120) * RATES[2]) / 60);
  const money = (c) => `${c < 0 ? '-' : ''}€${Math.abs(c) % 100 ? (Math.abs(c) / 100).toFixed(2) : Math.abs(c) / 100}`;
  const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sum = (list) => list.reduce((a, i) => a + i.min, 0);
  const svg = (d, size = 18, w = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="square" aria-hidden="true"><path d="${d}"/></svg>`;
  const CHECK = 'M5 12.5l4.5 4.5L19 7', PLUS = 'M12 5v14M5 12h14', MINUS = 'M5 12h14', CROSS = 'M6 6l12 12M18 6L6 18';
  const tile = (n) => `<span class="tile" style="background:${SUBJECTS[n].color}" aria-hidden="true">${svg(SUBJECTS[n].d)}</span>`;
  const bar = (pct, cls) => `<div class="bar ${cls}"><i style="width:${Math.min(100, pct)}%"></i></div>`;
  const section = (title, right = '') => `<div class="section"><h2>${title}</h2>${right}</div>`;
  const note = (t) => `<span class="note">${t}</span>`;

  const studyDone = () => data.items.filter((i) => i.type === 'study' && i.done);
  // A session can be split between subjects; planned blocks have just one.
  const partsOf = (i) => (i.parts && i.parts.length ? i.parts : [{ s: i.subject, m: i.min }]);
  const minutesOn = (list, n) => list.reduce((a, i) => a + partsOf(i).reduce((b, p) => b + (p.s === n ? p.m : 0), 0), 0);
  const thisWeek = () => {
    const monday = new Date(); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const from = key(monday), to = today();
    return studyDone().filter((i) => i.done >= from && i.done <= to);
  };
  const minutesByDay = () => studyDone().reduce((days, i) => days.set(i.done, (days.get(i.done) || 0) + i.min), new Map());
  const earned = () => [...minutesByDay().values()].reduce((a, m) => a + payFor(m), 0);
  const takenOut = () => data.payouts.reduce((a, p) => a + p.cents, 0);
  const pot = () => earned() - takenOut();
  const goalFor = (k) => ([0, 6].includes(fromKey(k).getDay()) ? data.weekendMin : data.goalMin);
  const shiftDay = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return key(d); };
  // Days in a row that reached their goal. Today only breaks it once it is over.
  function streaks() {
    const days = minutesByDay();
    const met = (k) => (days.get(k) || 0) >= goalFor(k);
    let now = 0;
    for (let k = met(today()) ? today() : shiftDay(today(), -1); met(k); k = shiftDay(k, -1)) now++;
    let best = 0, run = 0, last = '';
    [...days.keys()].filter(met).sort().forEach((k) => { run = last && shiftDay(last, 1) === k ? run + 1 : 1; last = k; best = Math.max(best, run); });
    return { now, best };
  }
  // An open item sits on its planned day. Undated or overdue ones move along with today.
  const dueOn = (i, day) => !i.done && (day === today() ? !i.date || i.date <= day : i.date === day && day > today());
  const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99');
  const eventsOn = (date) => data.events.filter((e) => e.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const passed = (e) => {
    const now = new Date();
    return e.date < today() || (e.date === today() && !!e.time && e.time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`);
  };

  /* ---------- views ---------- */
  const ui = { tab: 'home', selected: today(), month: today().slice(0, 7), editing: false, planning: false, adding: false, kind: 'study', subject: NAMES[0], min: 45, time: '', draft: '', arrived: null, taking: false, notice: '', repo: '', syncError: '', connecting: false };

  function home() {
    const t = today();
    const todayMin = sum(studyDone().filter((i) => i.done === t));
    const week = thisWeek();
    const subjects = NAMES.map((n) => ({ n, min: minutesOn(week, n) }));
    const events = eventsOn(t);
    const items = data.items.filter((i) => (i.done ? i.done === t : dueOn(i, t)));
    const open = items.filter((i) => !i.done);
    const done = items.filter((i) => i.done);
    const total = items.length + events.length;
    const finished = done.length + events.filter(passed).length;
    const goal = goalFor(t), toGo = goal - todayMin;
    const streak = streaks().now;

    const subjectRows = subjects.map(({ n, min }) => {
      const target = data.targets[n] * 60, met = min >= target;
      return `<div class="row">${tile(n)}<div class="grow"><div class="between"><span class="name">${n}</span>` +
        `<span class="small ${met ? 'met' : ''}">${met ? svg(CHECK, 14, 2.6) : ''}${fmt(min)} / ${data.targets[n]}h${met ? '<span hidden> target met</span>' : ''}</span></div>` +
        `${bar((min / target) * 100, 'sub-bar')}</div></div>`;
    }).join('');

    const todo = todoList(items, events);

    return `<div class="hero"><h1 class="big" aria-label="Studied today: ${fmt(todayMin)}">${Math.floor(todayMin / 60)}h ${todayMin % 60}m</h1>` +
      `<button class="count" data-act="jump"><b>${finished}/${total}</b><span class="small">tasks &amp; events</span></button></div>` +
      bar((todayMin / goal) * 100, 'day-bar') +
      `<div class="caption small"><span>${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</span><span>${todayMin === 0 ? `Goal ${fmt(goal)}` : toGo > 0 ? `${fmt(toGo)} to ${fmt(goal)}` : `${fmt(goal)} goal met`}</span></div>` +
      (streak || todayMin ? `<div class="caption small gains"><span>${streak ? `${streak} day streak` : ''}</span><span>${todayMin ? `${money(payFor(todayMin))} today` : ''}</span></div>` : '') +
      '<div class="columns"><div>' +
      section('This week', note(`${fmt(sum(week))} of ${NAMES.reduce((a, n) => a + data.targets[n], 0)}h`)) +
      `<div class="card">${subjectRows}</div></div><div id="todo">` +
      todo + '</div></div>';
  }

  /* ---------- to do ---------- */
  const PLAN_MINUTES = [25, 45, 60, 90, 120];
  const CAL = 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4';

  /* rows shared by the home list and the calendar */
  const removeButton = (kind, id, name) => (ui.editing ? `<button class="icon-btn remove" data-act="remove-${kind}" data-id="${esc(id)}" aria-label="Remove ${esc(name)}">${svg(CROSS, 16)}</button>` : '');
  function itemRow(i) {
    const what = i.type !== 'study' ? '' : i.parts && i.parts.length > 1 ? i.parts.map((p) => `${p.s} ${fmt(p.m)}`).join(', ') : `${fmt(i.min)} study`;
    const line = [!i.done && i.time, what, i.latent && 'Latent'].filter(Boolean).join(', ');
    const dot = i.type === 'study' ? `<i class="dot" style="background:${SUBJECTS[i.subject].color}"></i>` : '';
    return `<div class="row item ${i.done ? 'done' : ''} ${ui.arrived === i.id ? 'arrive' : ''}">` +
      `<span class="slot">${Haptics.wrap(`<button class="check" role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.name)}" data-act="toggle" data-id="${esc(i.id)}"><span>${svg(CHECK, 15, 3.2)}</span></button>`)}</span>` +
      `<div class="grow"><div class="name">${esc(i.name)}</div>${line ? `<div class="small">${dot}${line}</div>` : ''}</div>${removeButton('item', i.id, i.name)}</div>`;
  }
  const eventRow = (e, over) => `<div class="row item event ${over ? 'done' : ''}"><span class="slot glyph">${svg(CAL, 20, 1.8)}</span>` +
    `<div class="grow"><div class="name">${esc(e.name)}</div><div class="small">${e.time || 'All day'}</div></div>${removeButton('event', e.id, e.name)}</div>`;

  // one timeline: all-day events first, then anything with a time in order, then the rest
  const timeline = (events, items, over) => [
    ...events.map((e) => ({ time: e.time || '00:00', html: eventRow(e, over) })),
    ...items.map((i) => ({ time: i.time, html: itemRow(i) }))
  ].sort(byTime).map((r) => r.html).join('');
  const editButton = () => `<button class="text-btn" data-act="edit">${ui.editing ? 'Done' : 'Edit'}</button>`;
  const composer = () => '<form data-form="task" class="composer"><span class="slot glyph">' + svg(PLUS, 20, 2) + '</span>' +
    `<input type="text" name="name" maxlength="120" required placeholder="New to-do" aria-label="New to-do" autocomplete="off" enterkeyhint="done" data-field="draft" value="${esc(ui.draft)}"><button class="text-btn add">Add</button></form>`;
  const planFields = (timed) => '<div class="choices" role="group" aria-label="Subject">' +
    NAMES.map((n) => `<button class="choice" data-act="plan-subject" data-id="${n}" aria-pressed="${n === ui.subject}" style="--c:${SUBJECTS[n].color}"><i></i><span>${n}</span></button>`).join('') +
    '</div><div class="segmented" role="group" aria-label="Length">' +
    PLAN_MINUTES.map((m) => `<button data-act="plan-min" data-id="${m}" aria-pressed="${m === ui.min}">${fmt(m)}</button>`).join('') + '</div>' +
    (timed ? `<label class="timefield"><span>Time, optional</span><input type="time" data-field="time" value="${esc(ui.time)}"></label>` : '') +
    Haptics.wrap('<button class="primary" data-act="plan-add">Add study session</button>');
  const opener = (act, open, icon, label) => `<button class="row plan-toggle" data-act="${act}" aria-expanded="${open}"><span class="slot glyph">${svg(icon, 20, 1.8)}</span><span class="grow">${label}</span>` +
    `<span class="chevron">${svg('M7 10l5 5 5-5', 18, 2)}</span></button>`;

  function todoList(items, events) {
    const open = items.filter((i) => !i.done).sort(byTime), done = items.filter((i) => i.done);
    const ahead = events.filter((e) => !passed(e)), gone = events.filter(passed);
    const left = open.length + ahead.length;

    const openRows = timeline(ahead, open, false);
    const doneRows = done.map(itemRow).join('') + gone.map((e) => eventRow(e, true)).join('');
    const cleared = !left && doneRows ? '<div class="row"><span class="note">All done for today.</span></div>' : '';
    const planner = opener('plan', ui.planning, 'M12 7v5l3 2M12 3a9 9 0 110 18 9 9 0 010-18z', 'Plan a study session') +
      (ui.planning ? `<div class="plan">${planFields(false)}</div>` : '');

    return section('To do', `<span class="head-right">${left ? note(`${left} left`) : ''}${items.length + events.length ? editButton() : ''}</span>`) +
      `<div class="card">${openRows || cleared}${composer()}${planner}</div>` +
      (doneRows ? section('Done', note(String(done.length + gone.length))) + `<div class="card finished">${doneRows}</div>` : '');
  }

  // everything that belongs to one day
  const onDay = (k) => ({
    events: eventsOn(k),
    open: data.items.filter((i) => dueOn(i, k)).sort(byTime),
    done: data.items.filter((i) => i.done === k)
  });
  const longDate = (k) => fromKey(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  function calendar() {
    const [y, m] = ui.month.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const count = new Date(y, m, 0).getDate();
    let cells = '<span></span>'.repeat((first.getDay() + 6) % 7);
    for (let d = 1; d <= count; d++) {
      const k = `${ui.month}-${pad(d)}`;
      const day = onDay(k);
      const has = [['done', day.done.length, 'done'], ['todo', day.open.length, 'to do'], ['event', day.events.length, 'events']].filter((h) => h[1]);
      const cls = [k === today() && 'today', k === ui.selected && 'selected'].filter(Boolean).join(' ');
      cells += `<button class="day ${cls}" data-act="pick" data-id="${k}" aria-label="${longDate(k)}${has.map((h) => `, ${h[1]} ${h[2]}`).join('')}" aria-pressed="${k === ui.selected}"><span>${d}</span><em class="dots">${has.map((h) => `<i class="${h[0]}"></i>`).join('')}</em></button>`;
    }

    const sel = ui.selected, day = onDay(sel), past = sel < today();
    const studied = sum(day.done.filter((i) => i.type === 'study'));
    const rows = timeline(day.events, day.open, false);
    const any = day.events.length + day.open.length + day.done.length;

    // a day in the past only takes events; study and to-dos are for today onwards
    const kind = past ? 'event' : ui.kind;
    const fields = kind === 'study' ? `<div class="plan">${planFields(true)}</div>` : kind === 'todo' ? composer() :
      '<form data-form="event" class="event-form"><input type="time" name="time" aria-label="Time"><input type="text" name="name" maxlength="120" required placeholder="Event name" aria-label="Event name" autocomplete="off"><button class="text-btn">Add</button></form>';
    const tabsFor = past ? '' : '<div class="segmented kinds" role="group" aria-label="What to add">' +
      [['study', 'Study'], ['event', 'Event'], ['todo', 'To-do']].map(([id, label]) => `<button data-act="kind" data-id="${id}" aria-pressed="${kind === id}">${label}</button>`).join('') + '</div>';
    const add = opener('add', ui.adding, PLUS, past ? 'Add an event' : 'Add to this day') + (ui.adding ? `<div class="adder">${tabsFor}${fields}</div>` : '');

    const coming = [
      ...data.events.filter((e) => e.date > today()).map((e) => ({ date: e.date, time: e.time, name: e.name, what: 'Event', color: '' })),
      ...data.items.filter((i) => !i.done && i.date > today()).map((i) => ({ date: i.date, time: i.time, name: i.name, what: i.type === 'study' ? `${fmt(i.min)} study` : 'To-do', color: i.type === 'study' ? SUBJECTS[i.subject].color : '' }))
    ].sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b)).slice(0, 8);

    return `<div class="month"><h1>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h1><div style="display:flex">` +
      `<button class="icon-btn" data-act="month" data-id="-1" aria-label="Previous month">${svg('M15 5l-7 7 7 7', 20)}</button>` +
      `<button class="icon-btn" data-act="month" data-id="1" aria-label="Next month">${svg('M9 5l7 7-7 7', 20)}</button></div></div>` +
      `<div class="card cal"><div class="grid weekdays"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div><div class="grid">${cells}</div>` +
      '<div class="key" aria-hidden="true"><span><i class="done"></i>Done</span><span><i class="todo"></i>To do</span><span><i class="event"></i>Event</span></div></div>' +
      section(longDate(sel), `<span class="head-right">${studied ? `<span class="note studied">${fmt(studied)} studied</span>` : ''}${any ? editButton() : ''}</span>`) +
      `<div class="card">${rows || `<div class="row"><span class="note">${any ? 'Nothing left to do.' : past ? 'Nothing on this day.' : 'Nothing planned yet.'}</span></div>`}${add}</div>` +
      (day.done.length ? section('Done', note(String(day.done.length))) + `<div class="card finished">${day.done.map(itemRow).join('')}</div>` : '') +
      (coming.length ? section('Coming up') + `<div class="card">${coming.map((c) =>
        `<button class="row upcoming" data-act="pick" data-id="${c.date}"><span class="grow"><span class="name">${esc(c.name)}</span><span class="small">${c.color ? `<i class="dot" style="background:${c.color}"></i>` : ''}${[fromKey(c.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), c.time, c.what].filter(Boolean).join(', ')}</span></span></button>`).join('')}</div>` : '');
  }

  function allTime() {
    const done = studyDone();
    const totals = NAMES.map((n) => ({ n, min: minutesOn(done, n) }));
    const top = Math.max(1, ...totals.map((t) => t.min));
    const all = sum(done);
    return `<h1 class="big">${Math.floor(all / 60)}h ${all % 60}m</h1><div class="small" style="margin-top:8px">studied in total</div>` +
      section('By subject') + `<div class="card">${totals.map(({ n, min }) =>
        `<div class="row">${tile(n)}<div class="grow"><div class="between"><span class="name">${n}</span><span class="small">${fmt(min)}</span></div>${bar((min / top) * 100, 'sub-bar')}</div></div>`).join('')}</div>` +
      section('Streak') + '<div class="card">' +
      `<div class="row between"><span class="name">Now</span><span class="figure">${days(streaks().now)}</span></div>` +
      `<div class="row between"><span class="name">Best</span><span class="figure">${days(streaks().best)}</span></div></div>` +
      moneySection();
  }
  const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

  function moneySection() {
    const have = pot();
    const taking = opener('taking', ui.taking, MINUS, 'Take money out') + (ui.taking ?
      '<form data-form="payout" class="stack">' +
      `<input class="box" type="number" name="amount" inputmode="decimal" step="0.01" min="0.01" max="${Math.max(0, have) / 100}" required placeholder="Amount in €" aria-label="Amount in euros">` +
      '<input class="box" type="text" name="note" maxlength="80" placeholder="What for? Bizum, headphones" aria-label="What for" autocomplete="off">' +
      `${Haptics.wrap('<button class="primary">Take out</button>')}</form>` : '');
    const history = [...data.payouts].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
    return section('Money') + '<div class="card">' +
      `<div class="row between"><span class="name">In your pot</span><span class="money">${money(have)}</span></div>` +
      `<div class="row between"><span class="name">Earned in total</span><span class="figure">${money(earned())}</span></div>` +
      (data.vaultStart ? `<div class="row between"><span class="name">Left in the vault</span><span class="figure">${money(Math.max(0, Math.round(data.vaultStart * 100) - earned()))}</span></div>` : '') +
      (have > 0 ? `<button class="row plan-toggle" data-act="ask"><span class="slot glyph">${svg('M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', 20, 1.8)}</span><span class="grow">Ask to be paid</span></button>` : '') +
      (ui.notice ? `<div class="row"><span class="note" role="status">${esc(ui.notice)}</span></div>` : '') +
      `${taking}</div>` +
      `<p class="small fine">Paid on each day's total: ${money(RATES[0])} for the first hour, ${money(RATES[1])} for the second, ${money(RATES[2])} for every hour after.</p>` +
      (history.length ? section('Taken out', data.payouts.length ? editButton() : '') + `<div class="card">${history.map((p) =>
        `<div class="row"><span class="grow"><span class="name">${esc(p.note || 'Payout')}</span><span class="small block">${fromKey(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span></span><span class="figure">${money(p.cents)}</span>${removeButton('payout', p.id, p.note || 'payout')}</div>`).join('')}</div>` : '');
  }

  function syncSection() {
    const s = Sync.info();
    if (s.on) {
      const status = s.error || (s.at ? `Synced at ${new Date(s.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Syncing');
      return section('iPhone and Mac') + `<div class="card"><div class="row"><span class="grow"><span class="name">${esc(s.repo)}</span><span class="small block" role="status">${esc(status)}</span></span></div>` +
        '<div class="row between"><button class="text-btn" data-act="sync-now">Sync now</button><button class="text-btn" data-act="sync-off">Disconnect</button></div></div>';
    }
    return section('iPhone and Mac') + '<div class="card"><form data-form="sync" class="stack">' +
      '<p class="small">Connect both devices to the same private GitHub repository, using a token that can only reach it.</p>' +
      `<input class="box" type="text" name="repo" required value="${esc(ui.repo || 'IggyBTD/organisation-data')}" aria-label="Private repository" autocapitalize="none" autocorrect="off" spellcheck="false" data-field="repo">` +
      '<input class="box" type="password" name="token" required placeholder="Access token" aria-label="Access token" autocomplete="off">' +
      (ui.syncError ? `<p class="small" role="alert">${esc(ui.syncError)}</p>` : '') +
      Haptics.wrap(`<button class="primary" ${ui.connecting ? 'disabled' : ''}>${ui.connecting ? 'Connecting' : 'Connect'}</button>`) + '</form></div>';
  }

  function profile() {
    const step = (what, value, label) => `<span class="stepper"><b>${value}</b><span>` +
      `<button class="icon-btn" data-act="step" data-id="${what}" data-dir="-1" aria-label="Lower ${label}">${svg(MINUS, 16)}</button>` +
      `<button class="icon-btn" data-act="step" data-id="${what}" data-dir="1" aria-label="Raise ${label}">${svg(PLUS, 16)}</button></span></span>`;
    const link = (name, status) => `<div class="row between"><span class="name">${name}</span><span class="small">${status}</span></div>`;
    return `<h1>${esc(data.name || 'Profile')}</h1>` +
      '<div class="card">' +
      `<label class="row between"><span class="name">Name</span><input class="field" type="text" data-field="name" maxlength="40" value="${esc(data.name)}" placeholder="Your name" autocomplete="off"></label>` +
      `<div class="row between"><span class="name">Weekday goal</span>${step('goal', fmt(data.goalMin), 'weekday goal')}</div>` +
      `<div class="row between"><span class="name">Weekend goal</span>${step('weekend', fmt(data.weekendMin), 'weekend goal')}</div>` +
      `<label class="row between"><span class="name">Vault (€)</span><input class="field" type="number" inputmode="numeric" min="0" data-field="vault" value="${data.vaultStart || ''}" placeholder="0"></label></div>` +
      section('Weekly targets') + `<div class="card">${NAMES.map((n) => `<div class="row">${tile(n)}<span class="grow name">${n}</span>${step(n, `${data.targets[n]}h`, `${n} target`)}</div>`).join('')}</div>` +
      syncSection() +
      section('Connections') + `<div class="card">${link('Google Calendar', 'Not connected')}${link('Claude', 'Not connected')}${link('Teams', 'Needs school approval')}${link('Latent', 'Not available')}</div>` +
      section('Your data') + '<div class="card">' +
      '<div class="row between"><span class="name">Backup</span><span style="display:flex;gap:16px"><button class="text-btn" data-act="export">Export</button>' +
      '<label class="text-btn file" style="display:flex;align-items:center;justify-content:center">Import<input type="file" accept="application/json,.json" data-field="import" aria-label="Import backup"></label></span></div></div>' +
      `<p class="small fine">${Sync.info().on ? 'Saved on this device and in your private repository.' : 'Everything is saved on this device only.'}</p>`;
  }

  const VIEWS = { home, calendar, all: allTime, profile };
  const main = document.getElementById('main');
  const nav = document.getElementById('nav');

  /* ---------- tab bar ---------- */
  const tabButtons = TABS.map(([id, label, d]) =>
    `<button data-act="tab" data-id="${id}"><svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg><span>${label}</span></button>`);
  tabButtons.splice(2, 0, `<span class="plus-slot">${Haptics.wrap('<button class="plus" data-act="plus" aria-label="Log a study session"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>')}</span>`);
  nav.innerHTML = '<svg class="shape" aria-hidden="true"><path></path></svg><span class="lens" aria-hidden="true"></span>' + tabButtons.join('');
  const outline = nav.querySelector('.shape path');
  const lens = nav.querySelector('.lens');
  const tabs = [...nav.querySelectorAll('[data-act=tab]')];
  const current = () => TABS.findIndex(([id]) => id === ui.tab);
  let press = null, swallowClick = false;

  function placeLens() {
    const b = tabs[current()];
    lens.style.width = `${b.offsetWidth}px`;
    lens.style.height = `${b.offsetHeight}px`;
    lens.style.translate = `${b.offsetLeft}px ${b.offsetTop}px`;
  }
  /* The bar is a drawn outline. "pull" is how far one spot of it is being stretched. */
  const pull = { x: 0, y: 0, vx: 0, vy: 0, at: 0 };
  let wobble = 0;
  function drawBar() {
    const W = nav.offsetWidth, H = nav.offsetHeight, R = H / 2, flat = W - H;
    if (flat <= 0) return;
    const points = [], steps = Math.ceil(flat / 4);
    const cap = (cx, from) => { for (let i = 1; i < 24; i++) { const t = from + (Math.PI * i) / 24; points.push([cx + R * Math.cos(t), R + R * Math.sin(t), Math.sin(t)]); } };
    for (let i = 0; i <= steps; i++) points.push([R + (flat * i) / steps, 0, -1]);
    cap(W - R, -Math.PI / 2);
    for (let i = 0; i <= steps; i++) points.push([W - R - (flat * i) / steps, H, 1]);
    cap(R, Math.PI / 2);
    outline.setAttribute('d', `M${points.map(([x, y, ny]) => {
      // up or down: only the edge being pushed bulges, around the container
      const dip = pull.y * Math.exp(-((Math.abs(x - pull.at) / 50) ** 2.6)) * Math.max(0, ny * Math.sign(pull.y));
      // past an end: only that end stretches out, thinning slightly
      const near = pull.x ? Math.exp(-(((pull.x > 0 ? W - x : x) / 46) ** 2)) : 0;
      const thin = (R - y) * Math.min(0.2, Math.abs(pull.x) / 130) * near;
      return `${(x + pull.x * near).toFixed(1)} ${(y + dip + thin).toFixed(1)}`;
    }).join('L')}Z`);
  }
  function springBack() {
    cancelAnimationFrame(wobble);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { pull.x = pull.y = 0; drawBar(); return; }
    pull.vx = pull.vy = 0;
    let before = 0;
    const step = (now) => {
      const dt = before ? Math.min(0.032, (now - before) / 1000) : 0.016;
      before = now;
      // a loose spring, so it overshoots a couple of times before it rests
      ['x', 'y'].forEach((k) => { pull[`v${k}`] += (-520 * pull[k] - 12 * pull[`v${k}`]) * dt; pull[k] += pull[`v${k}`] * dt; });
      const moving = Math.abs(pull.x) + Math.abs(pull.y) > 0.2 || Math.abs(pull.vx) + Math.abs(pull.vy) > 5;
      if (!moving) pull.x = pull.y = 0;
      drawBar();
      if (moving) wobble = requestAnimationFrame(step);
    };
    wobble = requestAnimationFrame(step);
  }
  new ResizeObserver(() => {
    nav.classList.remove('ready');
    drawBar();
    placeLens();
    requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.add('ready')));
  }).observe(nav);

  // Resistance that grows the further you pull, never more than max.
  const rubber = (d, max) => max * Math.tanh(d / (max * 4));
  // The tab holding more than half of the container.
  const nearest = (pos, at) => tabs.reduce((best, b, i) => (Math.abs(b[at] - pos) < Math.abs(tabs[best][at] - pos) ? i : best), 0);

  nav.addEventListener('pointerdown', (e) => {
    if (press || !e.isPrimary || e.button !== 0 || e.target.closest('.plus-slot')) return;
    const vertical = getComputedStyle(nav).flexDirection === 'column';
    const at = vertical ? 'offsetTop' : 'offsetLeft';
    const size = vertical ? 'offsetHeight' : 'offsetWidth';
    const rect = nav.getBoundingClientRect();
    const finger = (vertical ? e.clientY - rect.top : e.clientX - rect.left);
    const b = tabs[current()];
    const onLens = finger >= b[at] && finger <= b[at] + b[size];
    const tapped = tabs.indexOf(e.target.closest('button'));
    press = { tapped, id: e.pointerId, x: e.clientX, y: e.clientY, vertical, at, rect, grab: onLens ? finger - b[at] : b[size] / 2, pos: b[at], drag: false };
    if (onLens) lens.classList.add('lifted');
  });

  window.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.drag) {
      if (Math.hypot(dx, dy) < 6) return;
      press.drag = true;
      nav.classList.add('dragging');
      lens.classList.add('lifted');
    }
    const { vertical, at, rect } = press;
    const finger = vertical ? e.clientY - rect.top : e.clientX - rect.left;
    const min = tabs[0][at], max = tabs[tabs.length - 1][at];
    const wanted = finger - press.grab;
    press.pos = Math.max(min, Math.min(max, wanted));
    if (vertical) {
      lens.style.translate = `${tabs[0].offsetLeft}px ${press.pos}px`;
    } else {
      // the container can be pushed a little beyond the bar, and the bar stretches around it
      const overX = rubber(wanted - press.pos, 10), overY = rubber(dy, 16);
      lens.style.translate = `${press.pos + overX}px ${tabs[0].offsetTop + overY}px`;
      cancelAnimationFrame(wobble);
      Object.assign(pull, { x: overX * 1.3, y: overY * 1.5, at: press.pos + overX + lens.offsetWidth / 2 });
      drawBar();
    }
    const over = nearest(press.pos, at);
    if (over !== (press.over ?? current())) Haptics.play('tick');
    press.over = over;
    tabs.forEach((b, i) => b.classList.toggle('over', i === over));
  });

  function release(e) {
    if (!press || e.pointerId !== press.id) return;
    const { drag, pos, at, tapped } = press;
    press = null;
    nav.classList.remove('dragging');
    lens.classList.remove('lifted');
    if (drag) springBack();
    tabs.forEach((b) => b.classList.remove('over'));
    const cancelled = e.type === 'pointercancel';
    if (!drag && (cancelled || tapped < 0)) return;
    swallowClick = true;
    if (!cancelled) Haptics.play(drag ? 'tick' : 'double', { gap: 100 });
    setTimeout(() => { swallowClick = false; }, 50);
    const i = cancelled ? current() : drag ? nearest(pos, at) : tapped;
    if (drag && i === current()) placeLens(); else actions.tab(TABS[i][0]);
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  // A drag must not also count as a tap on the tab it started on.
  nav.addEventListener('click', (e) => { if (swallowClick) e.stopPropagation(); }, true);

  function render() {
    main.className = ui.tab === 'home' ? 'wide' : '';
    main.innerHTML = (saveFailed ? '<p role="alert">This browser is blocking storage, so changes will be lost when you close the app.</p>' : '') + VIEWS[ui.tab]();
    tabs.forEach((b, i) => (i === current() ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    if (!press || !press.drag) placeLens();
  }
  const commit = () => { save(); render(); };

  /* ---------- actions ---------- */
  const find = (id) => data.items.find((i) => i.id === id);
  const addDay = () => (ui.tab === 'calendar' ? ui.selected : today());
  // A ticked plan becomes the session itself, so its time is only counted once.
  function logSession({ min, parts, latent }, planId) {
    const t = today(), before = payFor(minutesByDay().get(t) || 0);
    const session = { type: 'study', name: parts.map((p) => p.s).join(' + '), subject: parts[0].s, min, parts, latent, done: t };
    const plan = planId && find(planId);
    if (plan) Object.assign(plan, session);
    else data.items.push({ id: uid(), ...session, marked: false, date: null, time: '' });
    data.last = { min, picked: parts.map((p) => p.s) };
    if (!plan) ui.tab = 'home';
    ui.editing = false;
    commit();
    if (!plan) main.scrollTo(0, 0);
    const total = payFor(minutesByDay().get(t) || 0);
    return { made: money(total - before), line: `${money(total)} today, ${money(pot())} in your pot`, week: sum(thisWeek()), streak: streaks().now };
  }
  function openLog(el, plan) {
    const r = el.getBoundingClientRect();
    LogSheet.open({
      subjects: SUBJECTS, last: plan ? { min: plan.min, picked: [plan.subject] } : data.last,
      origin: { x: r.x + r.width / 2, y: r.y + r.height / 2 },
      onLog: (session) => logSession(session, plan && plan.id),
      onClose: () => { render(); if (el.isConnected) el.focus({ preventScroll: true }); }
    });
  }
  const actions = {
    plus: (id, el) => openLog(el, null),
    tab: (id) => { ui.tab = id; ui.editing = false; ui.taking = false; ui.notice = ''; ui.adding = false; ui.planning = false; if (id === 'calendar') { ui.selected = today(); ui.month = today().slice(0, 7); } render(); main.scrollTo(0, 0); },
    jump: () => document.getElementById('todo').scrollIntoView({ behavior: 'smooth' }),
    edit: () => { ui.editing = !ui.editing; render(); },
    toggle: (id, el) => {
      const i = find(id);
      if (!i || el.classList.contains('popping')) return;
      // ticking a planned study session asks how long it really took
      if (!i.done && i.type === 'study') { openLog(el, i); return; }
      const flip = () => {
        const i = find(id);
        if (!i) return;
        i.done = i.done ? null : today();
        // an unticked session goes back to being a plan for one subject
        if (!i.done && i.type === 'study') { i.parts = []; i.name = i.subject; }
        ui.arrived = i.id;
        commit();
        ui.arrived = null;
      };
      if (i.done || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { flip(); return; }
      // let the tick land before the row moves down to Done
      el.classList.add('popping');
      el.setAttribute('aria-checked', 'true');
      setTimeout(flip, 420);
    },
    plan: () => {
      ui.planning = !ui.planning;
      render();
      // bring the whole planner above the tab bar
      if (ui.planning) main.querySelector('.plan').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    add: () => {
      ui.adding = !ui.adding;
      render();
      if (ui.adding) main.querySelector('.adder').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    kind: (id) => { ui.kind = id; render(); main.querySelector('.adder').scrollIntoView({ block: 'nearest' }); },
    'plan-subject': (id) => { ui.subject = id; render(); },
    'plan-min': (id) => { ui.min = Number(id); render(); },
    'plan-add': () => {
      data.items.push({ id: uid(), type: 'study', name: ui.subject, subject: ui.subject, min: ui.min, done: null, marked: false, date: addDay(), time: ui.tab === 'calendar' ? ui.time : '' });
      ui.planning = false;
      ui.adding = false;
      ui.time = '';
      commit();
    },
    'remove-item': (id) => { data.items = data.items.filter((i) => i.id !== id); commit(); },
    'remove-payout': (id) => { data.payouts = data.payouts.filter((p) => p.id !== id); commit(); },
    taking: () => {
      ui.taking = !ui.taking;
      ui.notice = '';
      render();
      if (ui.taking) main.querySelector('[data-form=payout]').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    // hands the request to the share sheet, so it is sent by you, from your own messages
    ask: async () => {
      const text = `My study pot is at ${money(pot())}. Could you send it to me by Bizum?`;
      try {
        if (navigator.share) await navigator.share({ text });
        else { await navigator.clipboard.writeText(text); ui.notice = 'Message copied. Paste it into a chat.'; render(); }
      } catch { /* closing the share sheet is fine */ }
    },
    'sync-now': () => Sync.run(),
    'sync-off': () => { Sync.disconnect(); render(); },
    'remove-event': (id) => { data.events = data.events.filter((e) => e.id !== id); commit(); },
    pick: (id) => { ui.selected = id; ui.month = id.slice(0, 7); ui.editing = false; render(); },
    month: (dir) => {
      const [y, m] = ui.month.split('-').map(Number);
      ui.month = key(new Date(y, m - 1 + Number(dir), 1)).slice(0, 7);
      ui.selected = ui.month === today().slice(0, 7) ? today() : `${ui.month}-01`;
      render();
    },
    step: (what, el) => {
      const dir = Number(el.dataset.dir);
      if (what === 'goal' || what === 'weekend') { const k = what === 'goal' ? 'goalMin' : 'weekendMin'; data[k] = Math.max(30, Math.min(720, data[k] + dir * 30)); }
      else data.targets[what] = Math.max(1, Math.min(40, data.targets[what] + dir));
      commit();
    },
    export: () => {
      const name = `organisation-backup-${today()}.json`, text = JSON.stringify(data, null, 2);
      if (Haptics.bridge) { Haptics.bridge.postMessage({ type: 'export', name, text }); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el) actions[el.dataset.act](el.dataset.id, el);
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target, f = new FormData(form), kind = form.dataset.form;
    const name = String(f.get('name') || '').trim();
    if (kind === 'payout') {
      const cents = Math.round(Number(f.get('amount')) * 100);
      if (!(cents > 0 && cents <= pot())) return;
      data.payouts.push({ id: uid(), date: today(), cents, note: String(f.get('note') || '').trim() });
      ui.taking = false;
      commit();
      return;
    }
    if (kind === 'sync') {
      ui.repo = String(f.get('repo'));
      ui.syncError = '';
      ui.connecting = true;
      document.activeElement.blur();
      render();
      Sync.connect(ui.repo, String(f.get('token')))
        .catch((err) => { ui.syncError = err.message; })
        .then(() => { ui.connecting = false; render(); });
      return;
    }
    if (!name) {
      return;
    } else if (kind === 'task') {
      data.items.push({ id: uid(), type: 'task', name, subject: NAMES[0], min: 0, done: null, marked: false, date: addDay(), time: '' });
      ui.draft = '';
      commit();
      main.querySelector('[data-field=draft]').focus({ preventScroll: true });
      return;
    } else {
      data.events.push({ id: uid(), date: ui.selected, time: String(f.get('time') || ''), name });
    }
    commit();
  });

  document.addEventListener('input', (e) => { const f = e.target.dataset.field; if (f === 'draft' || f === 'time' || f === 'repo') ui[f] = e.target.value; });

  document.addEventListener('change', async (e) => {
    const field = e.target.dataset.field;
    if (field === 'name') { data.name = e.target.value.trim(); commit(); }
    if (field === 'vault') { data.vaultStart = Math.max(0, Math.floor(Number(e.target.value)) || 0); commit(); }
    if (field === 'import' && e.target.files[0]) {
      let next = null;
      try { next = clean(JSON.parse(await e.target.files[0].text())); } catch { next = null; }
      if (!next) { alert('That file is not an Organisation backup.'); e.target.value = ''; return; }
      if (confirm('Replace everything on this device with the backup?')) { next.gone = { ...data.gone, ...next.gone }; data = next; commit(); }
      else e.target.value = '';
    }
  });

  // Keep the date and passed events current without wiping something being typed.
  const refresh = () => { if (!document.activeElement || !document.activeElement.matches('input,select')) render(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { data = load(); saved = copy(data); refresh(); } });
  setInterval(refresh, 60000);

  render();
  Sync.start({ get: () => data, clean, set: (next) => { data = next; write(); }, changed: refresh });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
