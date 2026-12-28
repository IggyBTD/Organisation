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
  const DATES = { exam: 'Exam', deadline: 'Deadline' };
  const TABS = [
    ['home', 'Home', 'M12 3l10 9h-3v9h-5v-6h-4v6H5v-9H2z'],
    ['calendar', 'Calendar', 'M7 2h2v2h6V2h2v2h4v5H3V4h4zM3 10h18v11H3z'],
    ['all', 'All time', 'M3 13h5v8H3zM9.5 3h5v18h-5zM16 9h5v12h-5z'],
    ['profile', 'Profile', 'M12 3a4.5 4.5 0 110 9 4.5 4.5 0 010-9zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z']
  ];

  /* ---------- data ---------- */
  const fresh = () => ({
    v: 1, name: '', goalMin: 180, weekendMin: 270, vaultStart: 0, setAt: 0, payouts: [], gone: {}, skip: { date: '', names: [] },
    targets: { Maths: 10, Physics: 7, Spanish: 1, Economics: 3, 'Computer Science': 3, English: 2 },
    // times: when each setting last changed. pastGoals: { day: minutes }, the goal that applied before that day
    times: Object.fromEntries(Sync.SETTINGS.map((k) => [k, 0])), pastGoals: { goalMin: {}, weekendMin: {} },
    timer: null, items: [], events: [], last: { min: 30, picked: ['Maths'] }
  });
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isTime = (s) => /^\d{2}:\d{2}$/.test(s);
  const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const num = (v, fallback) => (Number.isFinite(v) && v >= 0 ? v : fallback);
  // Accepts only the shape this app writes, for both storage and imported backups.
  function clean(raw) {
    const d = fresh();
    if (!raw || raw.v !== 1 || !Array.isArray(raw.items) || !Array.isArray(raw.events)) return null;
    d.name = String(raw.name || '').slice(0, 40);
    d.goalMin = num(raw.goalMin, 180) || 180;
    d.weekendMin = num(raw.weekendMin, 270) || 270;
    d.vaultStart = num(raw.vaultStart, 0);
    // data from before each setting had its own time only has the shared one
    Sync.SETTINGS.forEach((k) => { d.times[k] = num(raw.times && raw.times[k], num(raw.setAt, 0)); });
    d.setAt = Math.max(num(raw.setAt, 0), ...Object.values(d.times));
    Object.keys(d.pastGoals).forEach((k) => {
      Object.entries((raw.pastGoals && raw.pastGoals[k]) || {}).sort().forEach(([day, min]) => { if (isDate(day) && num(min, 0)) d.pastGoals[k][day] = min; });
    });
    d.timer = cleanTimer(raw.timer);
    if (raw.skip && isDate(raw.skip.date) && Array.isArray(raw.skip.names)) d.skip = { date: raw.skip.date, names: NAMES.filter((n) => raw.skip.names.includes(n)) };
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
      log: String(i.log || ''), at: num(i.at, 0)
    }));
    if (raw.last && Array.isArray(raw.last.picked)) d.last = { min: Math.min(779, Math.floor(num(raw.last.min, 30))), picked: raw.last.picked.filter((n) => NAMES.includes(n)) };
    d.events = raw.events.filter((e) => e && isDate(e.date)).map((e) => ({
      id: String(e.id), date: e.date, name: String(e.name || '').slice(0, 120),
      time: /^\d{2}:\d{2}$/.test(e.time) ? e.time : '', end: /^\d{2}:\d{2}$/.test(e.end) ? e.end : '', at: num(e.at, 0),
      // an exam or a deadline is an event that belongs to a subject
      kind: DATES[e.kind] ? e.kind : '', subject: DATES[e.kind] ? (NAMES.includes(e.subject) ? e.subject : NAMES[0]) : ''
    }));
    return d;
  }
  // It stores moments, not ticks, so it keeps the right time while the phone is locked, and any device can show it.
  function cleanTimer(t) {
    return t && t.run && NAMES.includes(t.subject) && isDate(t.day) && num(t.min, 0) > 0
      ? { run: String(t.run), subject: t.subject, min: t.min, id: String(t.id || ''), day: t.day, since: num(t.since, 0), banked: num(t.banked, 0), at: num(t.at, 0) } : null;
  }
  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY))) || fresh(); } catch { return fresh(); }
  }
  // Google Calendar events are a read-only copy, kept apart so saving never edits or deletes them.
  const CALENDAR = 'organisation.calendar';
  function cleanCalendar(raw) {
    if (!raw || raw.v !== 1 || !Array.isArray(raw.events)) return null;
    return raw.events.filter((e) => e && isDate(e.date)).map((e) => ({
      date: e.date, time: isTime(e.time) ? e.time : '', end: isTime(e.end) ? e.end : '', name: String(e.name || '').slice(0, 120), google: true
    }));
  }
  let google = null;
  try { google = cleanCalendar(JSON.parse(localStorage.getItem(CALENDAR))); } catch { google = null; }
  // Keeps the last good copy if the file cannot be read; null means there is no calendar.
  function setGoogle(raw) {
    const next = cleanCalendar(raw);
    if (raw && !next) return false;
    google = next;
    try {
      if (next) localStorage.setItem(CALENDAR, JSON.stringify({ v: 1, events: next }));
      else localStorage.removeItem(CALENDAR);
    } catch { /* it is fetched again next time */ }
    return !!next;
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
      // a restored record has to be newer than its own deletion
      data[k].forEach((r) => { if (before.get(r.id) !== JSON.stringify(r)) r.at = Math.max(now, (data.gone[r.id] || 0) + 1); before.delete(r.id); });
      before.forEach((v, id) => { data.gone[id] = now; });
    });
    Sync.SETTINGS.forEach((k) => { if (JSON.stringify(saved[k]) !== JSON.stringify(data[k])) data.setAt = data.times[k] = now; });
  }
  function save() { stamp(); write(); Sync.soon(); }

  function setTimer(next) {
    if (!next && data.timer) data.gone[Sync.over(data.timer)] = Date.now();
    data.timer = next && { ...next, at: Date.now() };
    save();
  }
  // Before it was synced, the running timer had its own place on the device.
  const OLD_TIMER = 'organisation.timer';
  try {
    const t = JSON.parse(localStorage.getItem(OLD_TIMER));
    if (t && !data.timer) { data.timer = cleanTimer({ ...t, run: uid(), at: Date.now() }); write(); }
    if (t && !saveFailed) localStorage.removeItem(OLD_TIMER);
  } catch { /* no timer to carry over */ }
  const elapsed = (t = data.timer) => t.banked + (t.since ? Math.max(0, Date.now() - t.since) : 0);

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
  const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return key(d); };
  const thisWeek = () => {
    const from = monday(), to = today();
    return studyDone().filter((i) => i.done >= from && i.done <= to);
  };
  const minutesByDay = () => studyDone().reduce((days, i) => days.set(i.done, (days.get(i.done) || 0) + i.min), new Map());
  const earned = () => [...minutesByDay().values()].reduce((a, m) => a + payFor(m), 0);
  const takenOut = () => data.payouts.reduce((a, p) => a + p.cents, 0);
  const pot = () => earned() - takenOut();
  // A past day keeps the goal it had: the first change after that day says what it was.
  const goalFor = (k) => {
    const which = [0, 6].includes(fromKey(k).getDay()) ? 'weekendMin' : 'goalMin', past = data.pastGoals[which];
    const change = Object.keys(past).sort().find((day) => day > k);
    return change ? past[change] : data[which];
  };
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
  const eventsOn = (date) => [...data.events, ...(google || [])].filter((e) => e.date === date).sort((a, b) => a.time.localeCompare(b.time));
  // An event without an end is taken to last an hour.
  const endOf = (e) => e.end || (e.time >= '23:00' ? '24:00' : `${pad(Number(e.time.slice(0, 2)) + 1)}${e.time.slice(2)}`);
  const passed = (e) => {
    const now = new Date();
    return e.date < today() || (e.date === today() && !!e.time && endOf(e) <= `${pad(now.getHours())}:${pad(now.getMinutes())}`);
  };

  /* ---------- views ---------- */
  const ui = { tab: 'home', selected: today(), month: today().slice(0, 7), editing: false, planning: false, adding: false, kind: 'study', subject: NAMES[0], min: 45, time: '', draft: '', arrived: null, taking: false, notice: '', repo: '', syncError: '', connecting: false, changing: false, dropping: false, dating: false, dateKind: 'exam', dateName: '', dateDay: '', edit: '', day: today(), replacing: false };

  /* ---------- today's plan ---------- */
  const daysTo = (k) => Math.round((fromKey(k) - fromKey(today())) / 864e5);
  const skipped = () => (data.skip.date === today() ? data.skip.names : []);
  const nextDate = (n, kind) => data.events.filter((e) => e.kind === kind && e.subject === n && !passed(e) && (kind === 'deadline' || e.date > today()))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  function suggest() {
    const t = today(), start = monday();
    const before = studyDone().filter((i) => i.done >= start && i.done < t);
    const own = [...studyDone().filter((i) => i.done === t), ...data.items.filter((i) => i.type === 'study' && dueOn(i, t))];
    let left = 0;
    for (let k = t; k < shiftDay(start, 7); k = shiftDay(k, 1)) left += goalFor(k);
    return Planner.today({
      goal: goalFor(t), share: goalFor(t) / left,
      covered: Object.fromEntries(NAMES.map((n) => [n, minutesOn(own, n)])),
      subjects: NAMES.filter((n) => !skipped().includes(n)).map((n) => {
        const exam = nextDate(n, 'exam'), deadline = nextDate(n, 'deadline');
        return { n, target: data.targets[n] * 60, before: minutesOn(before, n), exam: exam ? daysTo(exam.date) : null, deadline: deadline ? Math.max(1, daysTo(deadline.date)) : null };
      })
    });
  }
  const inDays = (k) => { const d = daysTo(k); return d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`; };
  function reason(n) {
    const exam = nextDate(n, 'exam'), deadline = nextDate(n, 'deadline');
    if (exam && daysTo(exam.date) <= 14) return `exam ${inDays(exam.date)}`;
    if (deadline && daysTo(deadline.date) <= 7) return `deadline ${inDays(deadline.date)}`;
    const left = data.targets[n] * 60 - minutesOn(thisWeek(), n);
    return left > 0 ? `${fmt(left)} left this week` : 'target met';
  }
  const startButton = (n, min, id = '') => (data.timer ? '' : Haptics.wrap(`<button class="start" data-act="start" data-id="${esc(id)}" data-n="${n}" data-min="${min}" aria-label="Start ${n}, ${fmt(min)}">Start</button>`));
  const clock = (ms) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600); return `${h ? `${h}:` : ''}${h ? pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${pad(s % 60)}`; };
  const timerLine = () => (elapsed() >= data.timer.min * 60000 ? `${fmt(data.timer.min)} done, keep going or finish` : `${data.timer.since ? '' : 'Paused, '}${fmt(data.timer.min)} planned`);
  const timerCard = () => `<div class="card timer"><div class="between"><span class="grow"><span class="name">${data.timer.subject}</span><span class="small block" id="timer-line">${timerLine()}</span></span>` +
    `<span class="timer-now ${data.timer.since ? '' : 'paused'}" id="timer-now" role="timer">${clock(elapsed())}</span></div>` +
    `<div class="timer-buttons"><button class="quiet" data-act="timer-drop">${ui.dropping ? 'Sure?' : 'Discard'}</button><button class="quiet" data-act="timer-pause">${data.timer.since ? 'Pause' : 'Resume'}</button>` +
    `${Haptics.wrap(`<button class="primary" id="timer-finish" data-act="timer-finish" ${elapsed() < 60000 ? 'disabled' : ''}>Finish</button>`)}</div></div>`;

  // Exam or deadline: on the calendar the day is already chosen, on the home screen it is asked for.
  const dateFields = (withDay) => `<form data-form="date" data-id="${esc(ui.edit)}" class="stack" tabindex="-1">` +
    `<div class="segmented" role="group" aria-label="Kind">${Object.entries(DATES).map(([id, label]) => `<button type="button" data-act="date-kind" data-id="${id}" aria-pressed="${id === ui.dateKind}">${label}</button>`).join('')}</div>` +
    subjectChoices() +
    `<input class="box" type="text" name="name" maxlength="120" placeholder="${ui.subject} ${ui.dateKind}" aria-label="Name, optional" autocomplete="off" data-field="dateName" value="${esc(ui.dateName)}">` +
    (withDay ? `<label class="timefield"><span>Date</span><input type="date" name="day" required ${ui.edit ? '' : `min="${today()}"`} data-field="dateDay" value="${esc(ui.dateDay)}"></label>` : '') +
    (ui.edit ? saveButtons() : Haptics.wrap(`<button class="primary">Add ${ui.dateKind}</button>`)) + '</form>';

  function planSection() {
    const plan = suggest(), off = skipped(), t = today(), { timer } = data;
    // the block being studied right now is on the timer, not in the list
    if (timer && !timer.id) { const i = plan.findIndex((b) => b.n === timer.subject); if (i >= 0) plan.splice(i, 1); }
    const met = sum(studyDone().filter((i) => i.done === t)) >= goalFor(t);
    const rows = plan.map((b) => `<div class="row item">${tile(b.n)}<div class="grow"><div class="name">${b.n}</div><div class="small">${fmt(b.min)}, ${reason(b.n)}</div></div>` +
      (ui.changing ? `<button class="text-btn" data-act="skip" data-id="${b.n}" aria-label="Skip ${b.n} today">Not today</button>` : startButton(b.n, b.min)) + '</div>').join('');
    const own = data.items.some((i) => i.type === 'study' && dueOn(i, t) && !(timer && timer.id === i.id));
    const empty = met ? 'Today\'s goal is met.' : off.length === NAMES.length ? 'Every subject is skipped today.' : timer && !own ? 'This is the last session for today.' : 'Your own sessions already fill today\'s goal.';
    return section('Today\'s plan', `<span class="head-right">${plan.length ? note(`${fmt(sum(plan))} left`) : ''}${plan.length || ui.changing ? `<button class="text-btn" data-act="change">${ui.changing ? 'Done' : 'Change'}</button>` : ''}</span>`) +
      (timer ? timerCard() : '') +
      `<div class="card">${rows || `<div class="row"><span class="note">${empty}</span></div>`}` +
      (off.length && (ui.changing || !plan.length) ? `<button class="row plan-toggle" data-act="unskip"><span class="grow">Bring back ${off.join(', ')}</span></button>` : '') +
      opener('dating', ui.dating, CAL, 'Add an exam or deadline') + (ui.dating ? dateFields(true) : '') + '</div>';
  }

  function home() {
    const t = today();
    const todayMin = sum(studyDone().filter((i) => i.done === t));
    const week = thisWeek();
    const subjects = NAMES.map((n) => ({ n, min: minutesOn(week, n) }));
    const events = eventsOn(t);
    const items = data.items.filter((i) => (i.done ? i.done === t : dueOn(i, t)));
    const open = items.filter((i) => !i.done);
    const done = items.filter((i) => i.done);
    // an all-day event is never finished, so it is not counted as something to do
    const timed = events.filter((e) => e.time);
    const total = items.length + timed.length;
    const finished = done.length + timed.filter(passed).length;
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
      syncWarning() + planSection() +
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
  // The words of a row are a button of their own, so tapping them edits and the other controls still work.
  const rowText = (id, name, small) => `<button class="grow open" data-act="open" data-id="${esc(id)}"><span class="name">${name}</span>${small ? `<span class="small">${small}</span>` : ''}</button>`;
  function itemRow(i) {
    if (ui.edit === i.id) return editForm(i);
    const session = i.type === 'study' && i.done;
    const what = i.type !== 'study' ? '' : i.parts && i.parts.length > 1 ? i.parts.map((p) => `${p.s} ${fmt(p.m)}`).join(', ') : `${fmt(i.min)} study`;
    const line = [!i.done && i.time, what, i.latent && 'Latent'].filter(Boolean).join(', ');
    const dot = i.type === 'study' ? `<i class="dot" style="background:${SUBJECTS[i.subject].color}"></i>` : '';
    return `<div class="row item ${i.done ? 'done' : ''} ${ui.arrived === i.id ? 'arrive' : ''}" data-kind="item" data-key="${esc(i.id)}">` +
      `<span class="slot">${Haptics.wrap(`<button class="check" ${session ? `aria-label="Edit ${esc(i.name)}"` : `role="checkbox" aria-checked="${!!i.done}" aria-label="${esc(i.name)}"`} data-act="toggle" data-id="${esc(i.id)}"><span>${svg(CHECK, 15, 3.2)}</span></button>`)}</span>` +
      `${rowText(i.id, esc(i.name), line && dot + line)}${!ui.editing && i.type === 'study' && dueOn(i, today()) ? startButton(i.subject, i.min, i.id) : ''}${removeButton('item', i.id, i.name)}</div>`;
  }
  function eventRow(e, over) {
    if (e.id && ui.edit === e.id) return editForm(e);
    const small = e.kind ? `<i class="dot" style="background:${SUBJECTS[e.subject].color}"></i>${DATES[e.kind]}, ${e.subject}` : `${e.time ? `${e.time}${e.end ? ` to ${e.end === '24:00' ? '00:00' : e.end}` : ''}` : 'All day'}${e.google ? ', Google' : ''}`;
    return `<div class="row item event ${over ? 'done' : ''}" ${e.google ? '' : `data-kind="event" data-key="${esc(e.id)}"`}><span class="slot glyph">${svg(CAL, 20, 1.8)}</span>` +
      (e.google ? `<div class="grow"><div class="name">${esc(e.name)}</div><div class="small">${small}</div></div>` : rowText(e.id, esc(e.name), small) + removeButton('event', e.id, e.name)) + '</div>';
  }

  // one timeline: all-day events first, then anything with a time in order, then the rest
  const timeline = (events, items, over) => [
    ...events.map((e) => ({ time: e.time || '00:00', html: eventRow(e, over) })),
    ...items.map((i) => ({ time: i.time, html: itemRow(i) }))
  ].sort(byTime).map((r) => r.html).join('');
  const editButton = () => `<button class="text-btn" data-act="edit">${ui.editing ? 'Done' : 'Edit'}</button>`;
  const composer = () => '<form data-form="task" class="composer"><span class="slot glyph">' + svg(PLUS, 20, 2) + '</span>' +
    `<input type="text" name="name" maxlength="120" required placeholder="New to-do" aria-label="New to-do" autocomplete="off" enterkeyhint="done" data-field="draft" value="${esc(ui.draft)}"><button class="text-btn add">Add</button></form>`;
  const subjectChoices = () => '<div class="choices" role="group" aria-label="Subject">' +
    NAMES.map((n) => `<button type="button" class="choice" data-act="plan-subject" data-id="${n}" aria-pressed="${n === ui.subject}" style="--c:${SUBJECTS[n].color}"><i></i><span>${n}</span></button>`).join('') + '</div>';
  const saveButtons = (act = '') => `<div class="pair"><button type="button" class="quiet" data-act="cancel">Cancel</button>${Haptics.wrap(`<button class="primary" ${act && `data-act="${act}"`}>Save</button>`)}</div>`;
  const timeField = (label, name, value, extra = '') => `<label class="timefield"><span>${label}</span><input type="time" name="${name}" value="${esc(value)}" ${extra}></label>`;
  const dayField = (value, extra) => `<label class="timefield"><span>Date</span><input type="date" name="day" value="${esc(value)}" ${extra}></label>`;
  const eventFields = (e) => `<form data-form="event" data-id="${esc(ui.edit)}" class="event-form stack" tabindex="-1">` +
    `<input class="box" type="text" name="name" maxlength="120" required placeholder="Event name" aria-label="Event name" autocomplete="off" value="${esc(e.name)}">` +
    (ui.edit ? dayField(e.date, 'required') : '') + timeField('Starts, optional', 'time', e.time) + timeField('Ends, optional', 'end', e.end === '24:00' ? '' : e.end) +
    '<p class="small error" role="alert"></p>' +
    (ui.edit ? saveButtons() : Haptics.wrap('<button class="primary">Add event</button>')) + '</form>';
  // the form that made a row, filled in, in the row's own place
  function editForm(r) {
    if (r.kind) return dateFields(true);
    if (r.date && !r.type) return eventFields(r);
    if (r.type === 'study') return `<div class="plan editing" tabindex="-1">${planFields(true)}</div>`;
    return `<form data-form="rename" data-id="${esc(r.id)}" class="stack"><input class="box" type="text" name="name" maxlength="120" required aria-label="To-do" autocomplete="off" enterkeyhint="done" value="${esc(r.name)}">${saveButtons()}</form>`;
  }
  const planFields = (timed) => subjectChoices() + '<div class="segmented" role="group" aria-label="Length">' +
    PLAN_MINUTES.map((m) => `<button data-act="plan-min" data-id="${m}" aria-pressed="${m === ui.min}">${fmt(m)}</button>`).join('') + '</div>' +
    (timed ? `<label class="timefield"><span>Time, optional</span><input type="time" data-field="time" value="${esc(ui.time)}"></label>` : '') +
    (ui.edit ? `<label class="timefield"><span>Date, optional</span><input type="date" data-field="dateDay" value="${esc(ui.dateDay)}"></label>${saveButtons('plan-save')}`
      : Haptics.wrap('<button class="primary" data-act="plan-add">Add study session</button>'));
  const opener = (act, open, icon, label) => `<button class="row plan-toggle" data-act="${act}" aria-expanded="${open}"><span class="slot glyph">${svg(icon, 20, 1.8)}</span><span class="grow">${label}</span>` +
    `<span class="chevron">${svg('M7 10l5 5 5-5', 18, 2)}</span></button>`;

  function todoList(items, events) {
    const open = items.filter((i) => !i.done).sort(byTime), done = items.filter((i) => i.done);
    const ahead = events.filter((e) => !passed(e)), gone = events.filter(passed);
    const left = open.length + ahead.filter((e) => e.time).length;

    const openRows = timeline(ahead, open, false);
    const doneRows = done.map(itemRow).join('') + gone.map((e) => eventRow(e, true)).join('');
    const cleared = !left && doneRows ? '<div class="row"><span class="note">All done for today.</span></div>' : '';
    const planner = opener('plan', ui.planning, 'M12 7v5l3 2M12 3a9 9 0 110 18 9 9 0 010-18z', 'Plan a study session') +
      (ui.planning ? `<div class="plan">${planFields(false)}</div>` : '');

    return section('To do', `<span class="head-right">${left ? note(`${left} left`) : ''}${items.length + events.length ? editButton() : ''}</span>`) +
      `<div class="card">${openRows}${cleared}${composer()}${planner}</div>` +
      (doneRows ? section('Done', note(String(done.length + gone.length))) + `<div class="card finished">${doneRows}</div>` : '');
  }

  // everything that belongs to one day
  const onDay = (k) => ({
    events: eventsOn(k),
    open: data.items.filter((i) => dueOn(i, k)).sort(byTime),
    done: data.items.filter((i) => i.done === k)
  });
  const longDate = (k) => fromKey(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const soonest = (a, b) => a.date.localeCompare(b.date) || byTime(a, b);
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
    const ahead = day.events.filter((e) => !passed(e)), gone = day.events.filter(passed);
    const rows = timeline(ahead, day.open, false);
    const any = day.events.length + day.open.length + day.done.length;

    // a day in the past only takes events; study and to-dos are for today onwards
    const kind = past ? 'event' : ui.kind;
    const fields = kind === 'study' ? `<div class="plan">${planFields(true)}</div>` : kind === 'todo' ? composer() : kind === 'date' ? dateFields(false) :
      eventFields({ name: '', time: '', end: '' });
    const tabsFor = past ? '' : '<div class="segmented kinds" role="group" aria-label="What to add">' +
      [['study', 'Study'], ['event', 'Event'], ['todo', 'To-do'], ['date', 'Exam']].map(([id, label]) => `<button data-act="kind" data-id="${id}" aria-pressed="${kind === id}">${label}</button>`).join('') + '</div>';
    const add = opener('add', ui.adding, PLUS, past ? 'Add an event' : 'Add to this day') + (ui.adding ? `<div class="adder">${tabsFor}${fields}</div>` : '');

    const coming = [
      ...data.events.filter((e) => e.date > today()).map((e) => ({ date: e.date, time: e.time, name: e.name, what: DATES[e.kind] || 'Event', color: e.kind ? SUBJECTS[e.subject].color : '' })),
      ...data.items.filter((i) => !i.done && i.date > today()).map((i) => ({ date: i.date, time: i.time, name: i.name, what: i.type === 'study' ? `${fmt(i.min)} study` : 'To-do', color: i.type === 'study' ? SUBJECTS[i.subject].color : '' }))
    ].sort(soonest).slice(0, 8);
    // Google events come on top of his own, so they never push one out. Each name shows once, and
    // names that come back every week give way to the ones that do not.
    const seen = new Map();
    (google || []).filter((e) => e.date > today()).sort(soonest).forEach((e) => seen.set(e.name, [...(seen.get(e.name) || []), e]));
    const theirs = [...seen.values()].sort((a, b) => (a.length > 1) - (b.length > 1) || soonest(a[0], b[0])).slice(0, 4).map(([e]) => ({ date: e.date, time: e.time, name: e.name, what: 'Google', color: '' }));
    const all = [...coming, ...theirs].sort(soonest);

    return `<div class="month"><h1>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h1><div style="display:flex">` +
      `<button class="icon-btn" data-act="month" data-id="-1" aria-label="Previous month">${svg('M15 5l-7 7 7 7', 20)}</button>` +
      `<button class="icon-btn" data-act="month" data-id="1" aria-label="Next month">${svg('M9 5l7 7-7 7', 20)}</button></div></div>` +
      `<div class="card cal"><div class="grid weekdays"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div><div class="grid">${cells}</div>` +
      '<div class="key" aria-hidden="true"><span><i class="done"></i>Done</span><span><i class="todo"></i>To do</span><span><i class="event"></i>Event</span></div></div>' +
      section(longDate(sel), `<span class="head-right">${studied ? `<span class="note studied">${fmt(studied)} studied</span>` : ''}${any ? editButton() : ''}</span>`) +
      `<div class="card">${rows || `<div class="row"><span class="note">${any ? past ? 'Nothing else on this day.' : 'Nothing left to do.' : past ? 'Nothing on this day.' : 'Nothing planned yet.'}</span></div>`}${add}</div>` +
      (day.done.length + gone.length ? section('Done', note(String(day.done.length + gone.length))) + `<div class="card finished">${day.done.map(itemRow).join('')}${gone.map((e) => eventRow(e, true)).join('')}</div>` : '') +
      (all.length ? section('Coming up') + `<div class="card">${all.map((c) =>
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
      (have < 0 ? '<div class="row"><span class="note">You took out more than you have earned, because a logged session was removed or changed. New sessions pay it back first.</span></div>' : '') +
      (data.vaultStart ? `<div class="row between"><span class="name">Left in the vault</span><span class="figure">${money(Math.max(0, Math.round(data.vaultStart * 100) - earned()))}</span></div>` : '') +
      (have > 0 ? `<button class="row plan-toggle" data-act="ask"><span class="slot glyph">${svg('M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', 20, 1.8)}</span><span class="grow">Ask to be paid</span></button>` : '') +
      (ui.notice ? `<div class="row"><span class="note" role="status">${esc(ui.notice)}</span></div>` : '') +
      `${taking}</div>` +
      `<p class="small fine">Paid on each day's total: ${money(RATES[0])} for the first hour, ${money(RATES[1])} for the second, ${money(RATES[2])} for every hour after.</p>` +
      (history.length ? section('Taken out', data.payouts.length ? editButton() : '') + `<div class="card">${history.map((p) =>
        `<div class="row" data-kind="payout" data-key="${esc(p.id)}"><span class="grow"><span class="name">${esc(p.note || 'Payout')}</span><span class="small block">${fromKey(p.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span></span><span class="figure">${money(p.cents)}</span>${removeButton('payout', p.id, p.note || 'payout')}</div>`).join('')}</div>` : '');
  }

  const syncedAt = (t) => { const d = new Date(t), time = `${pad(d.getHours())}:${pad(d.getMinutes())}`; return key(d) === today() ? time : `${time} on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`; };
  // Only what he has to act on: a refused token at once, anything else after a day without a sync.
  function syncWarning() {
    const s = Sync.info(), days = Math.floor((Date.now() - s.at) / 864e5);
    if (!s.on || !s.error || !(s.refused || days >= 1)) return '';
    return `<div class="card warning"><button class="row plan-toggle" data-act="fix-sync"><span class="slot glyph">${svg('M12 4L3 20h18zM12 10v4M12 17v.5', 20, 1.8)}</span>` +
      `<span class="grow"><span class="name">${s.refused ? 'Sync has stopped' : `Not synced for ${days === 1 ? 'a day' : `${days} days`}`}</span><span class="small">${s.refused ? 'GitHub refused the token. Tap to fix it.' : 'Tap to see why.'}</span></span></button></div>`;
  }
  function syncSection() {
    const s = Sync.info();
    const token = '<input class="box" type="password" name="token" required placeholder="Access token" aria-label="Access token" autocomplete="off">' +
      (ui.syncError ? `<p class="small error" role="alert">${esc(ui.syncError)}</p>` : '');
    if (s.on) {
      const status = s.error || (s.at ? `Synced at ${syncedAt(s.at)}` : 'Syncing');
      return section('iPhone and Mac') + `<div class="card" id="sync"><div class="row"><span class="grow"><span class="name">${esc(s.repo)}</span><span class="small block" role="status">${esc(status)}</span></span></div>` +
        (ui.replacing || s.refused ? `<form data-form="sync" class="stack"><p class="small">Paste a new token for this repository. Nothing is disconnected or lost.</p>${token}` +
          Haptics.wrap(`<button class="primary" ${ui.connecting ? 'disabled' : ''}>${ui.connecting ? 'Checking' : 'Save'}</button>`) + '</form>'
          : '<div class="row"><button class="text-btn" data-act="replace-token">Replace token</button></div>') +
        '<div class="row between"><button class="text-btn" data-act="sync-now">Sync now</button><button class="text-btn" data-act="sync-off">Disconnect</button></div></div>';
    }
    return section('iPhone and Mac') + '<div class="card" id="sync"><form data-form="sync" class="stack">' +
      '<p class="small">Connect both devices to the same private GitHub repository, using a token that can only reach it.</p>' +
      `<input class="box" type="text" name="repo" required value="${esc(ui.repo || 'IggyBTD/organisation-data')}" aria-label="Private repository" autocapitalize="none" autocorrect="off" spellcheck="false" data-field="repo">` +
      token + Haptics.wrap(`<button class="primary" ${ui.connecting ? 'disabled' : ''}>${ui.connecting ? 'Connecting' : 'Connect'}</button>`) + '</form></div>';
  }

  // The daily goals and the subject targets are two ways to say how much to study, so show if they differ.
  const perWeek = () => 5 * data.goalMin + 2 * data.weekendMin;
  function weekTotals() {
    const goals = perWeek(), hours = Math.floor(goals / 60), targets = NAMES.reduce((a, n) => a + data.targets[n], 0);
    return `<p class="small fine">Daily goals add up to ${fmt(goals)} a week, these targets to ${targets}h.</p>` +
      (hours !== targets && hours >= NAMES.length ? `<button class="text-btn fit" data-act="fit">Change targets to add up to ${hours}h</button>` : '');
  }

  function profile() {
    const step = (what, value, label) => `<span class="stepper"><b>${value}</b><span>` +
      `<button class="icon-btn" data-act="step" data-id="${what}" data-dir="-1" aria-label="Lower ${label}">${svg(MINUS, 16)}</button>` +
      `<button class="icon-btn" data-act="step" data-id="${what}" data-dir="1" aria-label="Raise ${label}">${svg(PLUS, 16)}</button></span></span>`;
    const old = previous();
    const link = (name, status) => `<div class="row between"><span class="name">${name}</span><span class="small">${status}</span></div>`;
    return `<h1>${esc(data.name || 'Profile')}</h1>` +
      '<div class="card">' +
      `<label class="row between"><span class="name">Name</span><input class="field" type="text" data-field="name" maxlength="40" value="${esc(data.name)}" placeholder="Your name" autocomplete="off"></label>` +
      `<div class="row between"><span class="name">Weekday goal</span>${step('goal', fmt(data.goalMin), 'weekday goal')}</div>` +
      `<div class="row between"><span class="name">Weekend goal</span>${step('weekend', fmt(data.weekendMin), 'weekend goal')}</div>` +
      `<label class="row between"><span class="name">Vault (€)</span><input class="field" type="number" inputmode="numeric" min="0" data-field="vault" value="${data.vaultStart || ''}" placeholder="0"></label></div>` +
      section('Weekly targets') + `<div class="card">${NAMES.map((n) => `<div class="row">${tile(n)}<span class="grow name">${n}</span>${step(n, `${data.targets[n]}h`, `${n} target`)}</div>`).join('')}</div>` + weekTotals() +
      syncSection() +
      section('Connections') + `<div class="card">${link('Google Calendar', google ? `${google.length} events` : 'Not connected')}</div>` +
      section('Your data') + '<div class="card">' +
      '<div class="row between"><span class="name">Backup</span><span style="display:flex;gap:16px"><button class="text-btn" data-act="export">Export</button>' +
      '<label class="text-btn file" style="display:flex;align-items:center;justify-content:center">Import<input type="file" accept="application/json,.json" data-field="import" aria-label="Import backup"></label></span></div>' +
      (old ? `<div class="row between"><span class="grow"><span class="name">Data before the last import</span><span class="small">Kept from ${syncedAt(old.at)}</span></span><button class="text-btn" data-act="restore">Restore</button></div>` : '') + '</div>' +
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
    if (Motion.still()) { pull.x = pull.y = 0; drawBar(); return; }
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
    nav.classList.toggle('thrown', drag); // only a drag has the momentum to bounce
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

  // On the other tabs the Home button carries the running clock.
  function paintClock() {
    const { timer } = data, show = timer && ui.tab !== 'home', label = tabs[0].querySelector('span');
    const text = !show ? 'Home' : timer.since ? clock(elapsed()) : 'Paused';
    if (label.textContent !== text) label.textContent = text;
    tabs[0].classList.toggle('timing', !!show && !!timer.since);
    if (show) tabs[0].setAttribute('aria-label', `Home, ${timer.subject} timer ${timer.since ? `at ${fmt(Math.floor(elapsed() / 60000))}` : 'paused'}`); else tabs[0].removeAttribute('aria-label');
  }

  // Names each control by what it does, to find the same one again after the page is rebuilt.
  const controls = () => {
    const seen = {};
    return new Map([...main.querySelectorAll('input,button,form,.editing')].map((el) => {
      const d = el.dataset, f = el.form && el.form.dataset;
      const name = [el.tagName, f ? f.form + f.id : '', el.getAttribute('name'), d.form, d.act, d.id, d.dir, d.n, d.field].join('|');
      seen[name] = (seen[name] || 0) + 1;
      return [`${name}|${seen[name]}`, el];
    }));
  };
  const nameOf = (el) => { const hit = [...controls()].find(([, c]) => c === el); return hit && hit[0]; };
  let drawn = '', token = ''; // the token being typed: kept here until it works, never in the page's HTML
  // auto: nobody asked for this one, so leave the page alone if it would look the same
  function render(auto) {
    const html = (saveFailed ? '<p role="alert">This browser is blocking storage, so changes will be lost when you close the app.</p>' : '') + VIEWS[ui.tab]();
    // the ticking clock is not a change
    const now = data.timer ? html.replace(/(id="timer-now"[^>]*>)[^<]*/, '$1') : html;
    paintClock();
    if (auto === true && now === drawn) return;
    drawn = now;
    const active = main.contains(document.activeElement) ? nameOf(document.activeElement) : '';
    const caret = active && document.activeElement.matches('input[type=text]') ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    // what is typed but not saved yet; fields with a data-field are already kept in ui or saved
    const typed = [...controls()].filter(([, el]) => el.matches('input:not([data-field])') && el.value !== el.defaultValue).map(([name, el]) => [name, el.value]);
    main.className = ui.tab === 'home' ? 'wide' : '';
    main.innerHTML = html;
    if (typed.length || active) {
      const next = controls();
      typed.forEach(([name, value]) => { if (next.has(name)) next.get(name).value = value; });
      if (active) {
        const el = next.get(active) || main;
        el.focus({ preventScroll: true });
        if (caret && el !== main) el.setSelectionRange(...caret);
      }
    }
    const field = main.querySelector('[name=token]');
    if (field && token) field.value = token;
    tabs.forEach((b, i) => (i === current() ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    if (!press || !press.drag) placeLens();
  }
  const commit = () => { save(); render(); };

  /* ---------- notice with undo ---------- */
  const notice = document.getElementById('notice');
  let undo = null, hiding = 0;
  function tell(text, back) {
    undo = back || null;
    notice.innerHTML = `<div class="notice"><span class="grow">${esc(text)}</span>${undo ? '<button class="text-btn" data-act="undo">Undo</button>' : ''}</div>`;
    wait();
  }
  function wait() {
    clearTimeout(hiding);
    hiding = setTimeout(() => {
      // not while a keyboard is on it
      if (notice.contains(document.activeElement)) wait(); else hush();
    }, 5000);
  }
  function hush() {
    clearTimeout(hiding);
    undo = null;
    const el = notice.firstElementChild;
    if (!el) return;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 160);
  }
  const LISTS = { item: 'items', event: 'events', payout: 'payouts' };
  const debt = (before) => (pot() < 0 && pot() < before ? ` Your pot is now ${money(pot())}, because you already took that money out.` : '');
  function remove(kind, id) {
    const list = data[LISTS[kind]], at = list.findIndex((r) => r.id === id), before = pot();
    if (at < 0) return;
    const [record] = list.splice(at, 1);
    if (ui.edit === id) ui.edit = '';
    commit();
    tell(`${kind === 'payout' ? 'Payout' : record.name || 'Item'} removed.${debt(before)}`, () => {
      const now = data[LISTS[kind]];
      if (!now.some((r) => r.id === id)) now.splice(Math.min(at, now.length), 0, record);
    });
  }

  /* ---------- actions ---------- */
  const find = (id) => data.items.find((i) => i.id === id);
  const addDay = () => (ui.tab === 'calendar' ? ui.selected : today());
  // A ticked plan becomes the session itself, so its time is only counted once. run names the
  // timer it came from: the same on both devices, so finishing one timer twice is one session.
  function logSession({ min, parts, day }, planId, run) {
    const t = day <= today() ? day : today(), before = payFor(minutesByDay().get(t) || 0), log = run || uid();
    const session = { type: 'study', name: parts.map((p) => p.s).join(' + '), subject: parts[0].s, min, parts, done: t, log };
    const plan = data.items.find((i) => i.log === log) || (planId && data.items.find((i) => i.id === planId && !i.done));
    if (plan) Object.assign(plan, session);
    else data.items.push({ id: log, ...session, marked: false, latent: false, date: null, time: '' });
    data.last = { min, picked: parts.map((p) => p.s) };
    if (!planId) ui.tab = 'home';
    ui.editing = false;
    commit();
    if (!planId) main.scrollTo(0, 0);
    const dayMin = minutesByDay().get(t) || 0, total = payFor(dayMin), goal = goalFor(t);
    const when = t === today() ? 'today' : t === shiftDay(today(), -1) ? 'yesterday' : `on ${longDate(t)}`;
    return { made: money(total - before), line: `${money(total)} ${when}, ${money(pot())} in your pot`, week: sum(thisWeek()), streak: streaks().now, goal: dayMin >= goal && dayMin - min < goal };
  }
  const middle = (el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  // Closing the log screen goes back to the button that opened it, or to its twin if the page was rebuilt.
  function comeBack(el) {
    const name = nameOf(el);
    return () => { render(); const to = el.isConnected ? el : name && controls().get(name); if (to) to.focus({ preventScroll: true }); };
  }
  function openLog(el, plan, options = {}) {
    const { run } = options;
    LogSheet.open({
      subjects: SUBJECTS, last: plan ? { min: plan.min, picked: [plan.subject] } : data.last,
      origin: middle(el), days: [today(), shiftDay(today(), -1)], ...options,
      onLog: (session) => { if (run && data.timer && data.timer.run === run) setTimer(null); return logSession(session, plan && plan.id, run); },
      onClose: comeBack(el)
    });
  }
  // The same screen, filled in with a session that is already logged.
  function editSession(el, i) {
    const parts = partsOf(i);
    LogSheet.open({
      subjects: SUBJECTS, last: { min: Math.min(779, i.min), picked: parts.map((p) => p.s) }, editing: parts,
      origin: middle(el), days: [today(), shiftDay(today(), -1)], day: i.done,
      onLog: ({ min, parts, day }) => {
        const now = find(i.id), before = pot();
        if (now) {
          const old = copy(now);
          Object.assign(now, { name: parts.map((p) => p.s).join(' + '), subject: parts[0].s, min, parts, done: day });
          save();
          tell(`Session saved.${debt(before)}`, () => { if (find(i.id)) Object.assign(find(i.id), old); });
        }
        return null;
      },
      onClose: comeBack(el)
    });
  }
  // The timer logs itself, unless it clearly ran on by mistake or past midnight: then you check it.
  function finishTimer(el) {
    ui.dropping = false;
    const { subject, min, id, day, run } = data.timer, spent = Math.floor(elapsed() / 60000);
    if (spent < 1) return;
    const forgotten = spent > min + 60;
    if (forgotten || day !== today()) {
      openLog(el, { id, subject, min: Math.min(779, forgotten ? min : spent) }, {
        run, day,
        note: `The timer ran for ${fmt(spent)}. Check the time and the day.`
      });
      return;
    }
    const origin = middle(el), parts = [{ s: subject, m: spent }];
    setTimer(null);
    LogSheet.finish({ parts, min: spent, origin, result: logSession({ min: spent, parts, day: today() }, id, run), onClose: render });
  }
  // Opens the form that made a row, filled in.
  function edit(r) {
    Object.assign(ui, { edit: r.id, planning: false, adding: false, dating: false });
    if (r.subject) ui.subject = r.subject;
    if (r.type === 'study') Object.assign(ui, { min: r.min, time: r.time, dateDay: r.date || '' });
    if (r.kind) Object.assign(ui, { dateKind: r.kind, dateDay: r.date, dateName: r.name === `${r.subject} ${r.kind}` ? '' : r.name });
    render();
    // the keyboard should only jump up where a name is all there is to change
    const form = main.querySelector('[data-form=rename] input, .event-form[data-id]:not([data-id=""]), [data-form=date], .editing');
    form.focus({ preventScroll: true });
    glide(form.closest('form, .editing'), { block: 'nearest' });
  }
  const closeForms = () => Object.assign(ui, { edit: '', time: '', dateName: '', dateDay: '' });
  // Saves an edited row. If it left the day on screen, say where it went.
  function saveEdit(changes) {
    const id = ui.edit, r = find(id) || data.events.find((e) => e.id === id), from = r && r.date;
    closeForms();
    if (r) Object.assign(r, changes);
    commit();
    if (r && r.date !== from && r.date) tell(`Moved to ${longDate(r.date)}.`);
    const row = [...main.querySelectorAll('[data-act=open]')].find((b) => b.dataset.id === id);
    if (row) row.focus({ preventScroll: true });
  }
  const glide = (el, options) => el.scrollIntoView({ behavior: Motion.still() ? 'auto' : 'smooth', ...options });
  const actions = {
    start: (id, el) => {
      if (data.timer) return;
      setTimer({ run: uid(), subject: el.dataset.n, min: Number(el.dataset.min), id, day: today(), since: Date.now(), banked: 0 });
      ui.tab = 'home';
      ui.changing = false;
      render();
      main.scrollTo(0, 0);
    },
    'timer-pause': () => { ui.dropping = false; setTimer({ ...data.timer, banked: elapsed(), since: data.timer.since ? 0 : Date.now() }); render(); },
    // time already studied takes a second tap to throw away
    'timer-drop': () => {
      if (elapsed() < 60000 || ui.dropping) { ui.dropping = false; setTimer(null); } else ui.dropping = true;
      render();
    },
    'timer-finish': (id, el) => finishTimer(el),
    change: () => { ui.changing = !ui.changing; render(); },
    skip: (n) => { data.skip = { date: today(), names: [...skipped(), n] }; commit(); },
    unskip: () => { data.skip = { date: '', names: [] }; ui.changing = false; commit(); },
    dating: () => {
      closeForms();
      ui.dating = !ui.dating;
      render();
      if (ui.dating) glide(main.querySelector('[data-form=date]'), { block: 'nearest' });
    },
    'date-kind': (id) => { ui.dateKind = id; render(); },
    plus: (id, el) => openLog(el, null),
    tab: (id) => { ui.tab = id; ui.editing = false; ui.taking = false; ui.notice = ''; ui.adding = false; ui.planning = false; ui.changing = false; ui.dropping = false; ui.dating = false; ui.replacing = false; closeForms(); if (id === 'calendar') { ui.selected = today(); ui.month = today().slice(0, 7); } render(); main.scrollTo(0, 0); },
    jump: () => glide(document.getElementById('todo')),
    edit: () => { ui.editing = !ui.editing; render(); },
    toggle: (id, el) => {
      const i = find(id);
      if (!i || el.classList.contains('popping')) return;
      // a logged session is never un-ticked, because that would throw its time away
      if (i.done && i.type === 'study') { editSession(el, i); return; }
      // ticking a planned study session asks how long it really took
      const { timer } = data, timed = timer && timer.id === id;
      if (i.type === 'study') { if (timed && elapsed() >= 60000) finishTimer(el); else openLog(el, i, timed ? { run: timer.run } : {}); return; }
      const flip = () => {
        const i = find(id);
        if (!i) return;
        i.done = i.done ? null : today();
        ui.arrived = i.id;
        commit();
        ui.arrived = null;
      };
      if (i.done || Motion.still()) { flip(); return; }
      // let the tick land before the row moves down to Done
      el.classList.add('popping');
      el.setAttribute('aria-checked', 'true');
      setTimeout(flip, 420);
    },
    plan: () => {
      closeForms();
      ui.planning = !ui.planning;
      render();
      // bring the whole planner above the tab bar
      if (ui.planning) glide(main.querySelector('.plan'), { block: 'nearest' });
    },
    add: () => {
      closeForms();
      ui.adding = !ui.adding;
      render();
      if (ui.adding) glide(main.querySelector('.adder'), { block: 'nearest' });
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
    open: (id, el) => {
      const r = find(id) || data.events.find((e) => e.id === id);
      if (r) { if (r.type === 'study' && r.done) editSession(el, r); else edit(r); }
    },
    cancel: () => saveEdit({}),
    // an overdue plan keeps its old day unless another one is chosen
    'plan-save': () => saveEdit({ name: ui.subject, subject: ui.subject, min: ui.min, time: ui.time, date: isDate(ui.dateDay) ? ui.dateDay : null }),
    undo: () => { const back = undo; hush(); if (back) { back(); commit(); } },
    'remove-item': (id) => remove('item', id),
    'remove-payout': (id) => remove('payout', id),
    taking: () => {
      ui.taking = !ui.taking;
      ui.notice = '';
      render();
      if (ui.taking) glide(main.querySelector('[data-form=payout]'), { block: 'nearest' });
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
    'sync-off': () => { Sync.disconnect(); token = ''; render(); },
    'replace-token': () => { ui.replacing = true; ui.syncError = ''; render(); main.querySelector('[name=token]').focus(); },
    'fix-sync': () => { actions.tab('profile'); main.querySelector('#sync').scrollIntoView({ block: 'center' }); },
    'remove-event': (id) => remove('event', id),
    pick: (id) => { closeForms(); ui.selected = id; ui.month = id.slice(0, 7); ui.editing = false; render(); },
    month: (dir) => {
      const [y, m] = ui.month.split('-').map(Number);
      ui.month = key(new Date(y, m - 1 + Number(dir), 1)).slice(0, 7);
      ui.selected = ui.month === today().slice(0, 7) ? today() : `${ui.month}-01`;
      closeForms();
      render();
    },
    step: (what, el) => {
      const dir = Number(el.dataset.dir);
      if (what === 'goal' || what === 'weekend') {
        const k = what === 'goal' ? 'goalMin' : 'weekendMin', past = data.pastGoals[k];
        // days before today keep the goal they had
        if (!past[today()]) past[today()] = data[k];
        data[k] = Math.max(30, Math.min(720, data[k] + dir * 30));
      } else data.targets[what] = Math.max(1, Math.min(40, data.targets[what] + dir));
      commit();
    },
    // the same balance between subjects, in whole hours that add up to the daily goals
    fit: () => {
      const total = Math.floor(perWeek() / 60), old = data.targets, all = NAMES.reduce((a, n) => a + old[n], 0);
      const share = (n) => (old[n] * total) / all, next = Object.fromEntries(NAMES.map((n) => [n, Math.max(1, Math.min(40, Math.round(share(n))))]));
      for (let off; (off = Math.sign(total - NAMES.reduce((a, n) => a + next[n], 0)));) {
        const n = NAMES.filter((x) => (off > 0 ? next[x] < 40 : next[x] > 1)).sort((a, b) => off * (share(b) - next[b] - share(a) + next[a]))[0];
        next[n] += off;
      }
      data.targets = next;
      commit();
      tell(`Targets now add up to ${total}h.`, () => { data.targets = old; });
    },
    restore: () => {
      const old = previous();
      if (old && confirm(`Go back to the data from ${syncedAt(old.at)}?${both()} What you have now is kept in its place.`)) replaceAll(old.data);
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

  /* ---------- backups ---------- */
  const PREVIOUS = 'organisation.previous';
  function previous() {
    try { const p = JSON.parse(localStorage.getItem(PREVIOUS)), d = clean(p.data); return d && { at: num(p.at, 0), data: d }; } catch { return null; }
  }
  const both = () => (Sync.info().on ? ' This replaces the data on this device and, through sync, on your other device.' : ' This replaces the data on this device.');
  function replaceAll(next) {
    try { localStorage.setItem(PREVIOUS, JSON.stringify({ at: Date.now(), data })); } catch { alert('There is no room to keep a copy of your data, so nothing was replaced.'); return; }
    next.gone = { ...data.gone, ...next.gone };
    next.times = data.times;
    next.timer = data.timer;
    // going back to before a session was logged is meant, so the other device must not put it back
    next.items.forEach((i) => { const now = find(i.id); if (now && !i.done) i.log = now.log; });
    data = next;
    closeForms();
    commit();
    tell('Data replaced. The old data is kept under Your data.');
  }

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
      if (f.has('repo')) ui.repo = String(f.get('repo')); else ui.repo = Sync.info().repo;
      token = String(f.get('token'));
      ui.syncError = '';
      ui.connecting = true;
      document.activeElement.blur();
      render();
      Sync.connect(ui.repo, token)
        .then(() => { token = ''; ui.replacing = false; }, (err) => { ui.syncError = err.message; })
        .then(() => { ui.connecting = false; render(); });
      return;
    }
    if (kind === 'date') {
      const label = DATES[ui.dateKind], date = f.has('day') ? String(f.get('day')) : ui.selected;
      if (!isDate(date)) return;
      if (ui.edit) { saveEdit({ date, name: name || `${ui.subject} ${label.toLowerCase()}`, kind: ui.dateKind, subject: ui.subject }); return; }
      data.events.push({ id: uid(), date, time: '', name: name || `${ui.subject} ${label.toLowerCase()}`, kind: ui.dateKind, subject: ui.subject });
      ui.dateName = ui.dateDay = '';
      ui.dating = ui.adding = false;
      commit();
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
    } else if (kind === 'rename') {
      saveEdit({ name });
      return;
    }
    const time = String(f.get('time') || ''), end = String(f.get('end') || '');
    if (end && end <= time || end && !time) {
      form.querySelector('.error').textContent = time ? 'The end must be after the start.' : 'Add a start time too.';
      form.querySelector('[name=end]').focus();
      return;
    }
    if (ui.edit) {
      // the field cannot show midnight at the end of the day, so an untouched one keeps it
      const old = data.events.find((x) => x.id === ui.edit), midnight = old && old.end === '24:00' && !end && old.time === time;
      saveEdit({ name, time, end: midnight ? '24:00' : end, date: isDate(f.get('day')) ? f.get('day') : ui.selected });
      return;
    }
    data.events.push({ id: uid(), date: ui.selected, time, end, name });
    form.reset();
    commit();
  });

  document.addEventListener('input', (e) => { const f = e.target.dataset.field; if (['draft', 'time', 'repo', 'dateName', 'dateDay'].includes(f)) ui[f] = e.target.value; });

  document.addEventListener('change', async (e) => {
    const field = e.target.dataset.field;
    // redrawn a moment later: the tap that left the field may still be landing on a button
    if (field === 'name') { data.name = e.target.value.trim(); save(); late = true; catchUp(); }
    if (field === 'vault') { data.vaultStart = Math.max(0, Math.floor(Number(e.target.value)) || 0); save(); late = true; catchUp(); }
    if (field === 'import' && e.target.files[0]) {
      let next = null;
      try { next = clean(JSON.parse(await e.target.files[0].text())); } catch { next = null; }
      if (!next) { alert('That file is not an Organisation backup.'); e.target.value = ''; return; }
      if (confirm(`Use this backup?${both()} What you have now is kept, and you can go back to it in Profile.`)) replaceAll(next);
      e.target.value = '';
    }
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.edit && main.contains(e.target)) actions.cancel(); });
  // Safari on iPhone only shows a pressed state when the page listens for touches
  document.addEventListener('touchstart', () => {}, { passive: true });

  // Swiping a row to the left removes it. Both edges of the screen stay free for Safari's own swipes.
  Motion.drag(main, 'x', (e) => {
    const row = e.target.closest('[data-key]');
    if (!row || e.pointerType === 'mouse' || e.clientX < 30 || e.clientX > window.innerWidth - 24) return null;
    const width = row.offsetWidth;
    let x = 0, armed = false;
    const draw = (v) => { x = v; row.style.translate = v ? `${v}px 0` : ''; row.classList.toggle('swiped', !!v); row.parentNode.classList.toggle('swiping', !!v); };
    return {
      move: (d) => {
        draw(d < 0 ? d : 24 * Math.tanh(d / 96));
        if (armed !== x < -width / 2) { armed = !armed; row.classList.toggle('armed', armed); Haptics.play('tick'); }
      },
      end: (d, speed, cancelled) => {
        if (cancelled || x > -40 || Motion.rest(x, speed) > -width / 2) { Motion.spring(x, 0, speed, draw); return; }
        Motion.spring(x, -width - 40, Math.min(speed, 0), draw, () => {
          const done = () => { row.parentNode && row.parentNode.classList.remove('swiping'); remove(row.dataset.kind, row.dataset.key); };
          if (Motion.still() || !row.isConnected) { done(); return; }
          row.animate([{ height: `${row.offsetHeight}px`, minHeight: 0 }, { height: 0, minHeight: 0, paddingBlock: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).onfinish = done;
        }, 1);
      }
    };
  });

  // Keeps the page current by itself, but never under a finger or a keyboard: then it waits its turn.
  let held = false, late = false;
  const typing = () => !!document.activeElement && document.activeElement.matches('main input');
  function refresh() {
    if (held || typing()) { late = true; return; }
    late = false;
    // after midnight a calendar left on today moves along, unless something is being added to that day
    if (ui.day !== today() && !ui.adding && !ui.edit) {
      if (ui.selected === ui.day) { ui.selected = today(); ui.month = today().slice(0, 7); }
      ui.day = today();
    }
    render(true);
  }
  const catchUp = () => setTimeout(() => { if (late) refresh(); }, 60);
  window.addEventListener('pointerdown', () => { held = true; }, true);
  ['pointerup', 'pointercancel', 'blur'].forEach((t) => window.addEventListener(t, () => { held = false; catchUp(); }));
  document.addEventListener('focusout', catchUp);
  const reload = () => { if (!saveFailed) { data = load(); saved = copy(data); } refresh(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
  // another window of the app saved something
  window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) reload(); });
  setInterval(refresh, 60000);
  // only the running clock changes every second
  setInterval(() => {
    if (!data.timer || !data.timer.since) return;
    paintClock();
    const now = document.getElementById('timer-now');
    if (!now) return;
    const line = timerLine(), label = document.getElementById('timer-line');
    now.textContent = clock(elapsed());
    if (label.textContent !== line) { label.textContent = line; Haptics.play('thud'); }
    document.getElementById('timer-finish').disabled = elapsed() < 60000;
  }, 1000);

  render();
  // What came in from the other device. If its timer took over from one running here, that time is not lost.
  function receive(next) {
    const { timer } = data;
    data = next;
    write();
    if (!timer || !next.timer || next.timer.run === timer.run || Object.hasOwn(next.gone, Sync.over(timer))) return;
    const min = Math.floor(elapsed(timer) / 60000);
    if (min) openLog(nav.querySelector('.plus'), { subject: timer.subject, min: Math.min(779, min), id: timer.id }, { run: timer.run, day: timer.day, note: `A newer timer on your other device replaced this one after ${fmt(min)}. Log it?` });
  }
  Sync.start({ get: () => data, clean, calendar: setGoogle, set: receive, changed: refresh });
  if ('serviceWorker' in navigator) {
    // A new release is ready: start it as soon as nothing is open or half typed.
    let fresh = false;
    const restart = () => {
      if (!fresh || document.getElementById('sheet') || notice.firstElementChild || ui.connecting || (!document.hidden && ui.tab !== 'home')) return;
      if (token || typing() || [...main.querySelectorAll('input')].some((el) => el.value !== el.defaultValue) || ui.draft || ui.edit) return;
      fresh = false;
      window.location.reload();
    };
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = true; restart(); });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.hidden) restart(); else reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
