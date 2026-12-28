'use strict';
// Keeps iPhone and Mac the same through one JSON file in a private GitHub repository.
// The access token is typed into the app and stays on the device; backups never include it.
const Sync = (() => {
  const KEY = 'organisation.sync';
  const FILE = 'organisation.json';
  const CALENDAR = 'calendar.json'; // written by google/calendar.gs, only read here
  const LISTS = ['items', 'events', 'payouts'];
  const SETTINGS = ['name', 'goalMin', 'weekendMin', 'vaultStart', 'targets', 'skip'];
  const SYNCED = 'organisation.synced'; // when this device last managed to sync
  // refused: GitHub will keep saying no until the token is replaced
  const state = { at: 0, error: '', refused: false };
  let config = null, hooks = null, timer = 0, running = null;
  const configure = () => { try { config = JSON.parse(localStorage.getItem(KEY)); } catch { config = null; } };
  configure();
  const synced = (t) => { state.at = t; try { localStorage.setItem(SYNCED, t); } catch { /* only used for a warning */ } };
  try { state.at = Number(localStorage.getItem(SYNCED)) || 0; } catch { /* starts at 0 */ }

  // Newest copy of each record wins, and a deletion beats anything older than itself.
  function merge(mine, theirs) {
    const out = { ...mine, gone: { ...theirs.gone } };
    Object.entries(mine.gone).forEach(([id, t]) => { out.gone[id] = Math.max(t, out.gone[id] || 0); });
    LISTS.forEach((k) => {
      const byId = new Map(mine[k].map((r) => [r.id, r]));
      theirs[k].forEach((r) => {
        const have = byId.get(r.id);
        if (!have) { byId.set(r.id, r); return; }
        const [older, newer] = r.at > have.at ? [have, r] : [r, have];
        // log says which session a record holds: studied time is never lost to an edit of its own plan
        if (older.done && older.log && older.log !== newer.log) {
          if (!newer.done) { byId.set(r.id, { ...older, at: newer.at + 1 }); return; }
          // two different sessions were logged on one plan, so the older one becomes its own record
          if (newer.log && !byId.has(older.log)) byId.set(older.log, { ...older, id: older.log });
        }
        byId.set(r.id, newer);
      });
      out[k] = [...byId.values()];
    });
    // one timer finished on both devices is still one session
    const logs = new Map();
    out.items.filter((i) => i.done && i.log).sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1))
      .forEach((i) => { if (logs.has(i.log)) out.gone[i.id] = Math.max(i.at, out.gone[i.id] || 0); else logs.set(i.log, i.id); });
    LISTS.forEach((k) => { out[k] = out[k].filter((r) => !Object.hasOwn(out.gone, r.id) || out.gone[r.id] < r.at); });

    // each setting has its own time, so changing one never undoes another
    out.times = { ...mine.times };
    SETTINGS.forEach((k) => { if (theirs.times[k] > mine.times[k]) { out[k] = theirs[k]; out.times[k] = theirs.times[k]; } });
    out.setAt = Math.max(mine.setAt, theirs.setAt);
    // both devices' goal history; if they disagree on a day, the lower goal cannot break a streak
    out.pastGoals = {};
    Object.keys(mine.pastGoals).forEach((k) => {
      out.pastGoals[k] = { ...theirs.pastGoals[k] };
      Object.entries(mine.pastGoals[k]).forEach(([day, min]) => { out.pastGoals[k][day] = Math.min(min, out.pastGoals[k][day] || min); });
    });
    // a timer that was finished or discarded anywhere is over for good; otherwise the last change to it counts
    out.timer = [mine.timer, theirs.timer].filter((t) => t && !Object.hasOwn(out.gone, over(t))).sort((a, b) => b.at - a.at)[0] || null;
    return out;
  }
  const over = (t) => `over-${t.run}`;
  // The same information always gives the same text, whatever order it arrived in.
  function shared(d) {
    const s = { v: 1 };
    LISTS.forEach((k) => { s[k] = [...d[k]].sort((a, b) => (a.id < b.id ? -1 : 1)); });
    s.gone = Object.fromEntries(Object.entries(d.gone).sort());
    [...SETTINGS, 'setAt', 'times', 'pastGoals', 'timer'].forEach((k) => { s[k] = d[k]; });
    return JSON.stringify(s);
  }

  const toBase64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(''));
  const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  // trying again later cannot help with these, only a different token or repository
  const refusal = (message) => Object.assign(new Error(message), { refused: true });
  async function call(path, options = {}, use = config) {
    try {
      return await fetch(`https://api.github.com/repos/${use.repo}${path}`, {
        ...options, cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
        headers: { Authorization: `Bearer ${use.token}`, Accept: 'application/vnd.github+json' }
      });
    } catch { throw new Error('No connection to GitHub.'); }
  }
  function refuse(res) {
    if (res.status === 401) return refusal('GitHub did not accept the token. It may have expired.');
    const busy = res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')));
    if (!busy && (res.status === 403 || res.status === 404)) return refusal('The token needs Contents: Read and write on that repository.');
    return new Error(busy ? 'GitHub is limiting requests for now.' : `GitHub answered ${res.status}.`);
  }
  async function read(name) {
    const res = await call(`/contents/${name}`);
    if (res.status === 404) return null;
    if (!res.ok) throw refuse(res);
    const file = await res.json();
    let content = file.content;
    if (!content && file.size) content = (await (await call(`/git/blobs/${file.sha}`)).json()).content;
    try { return { sha: file.sha, json: JSON.parse(fromBase64(content)) }; } catch { return { sha: file.sha, json: null }; }
  }
  async function pull() {
    const file = await read(FILE);
    if (!file) return null;
    const data = hooks.clean(file.json);
    // never write over a file this app cannot read
    if (!data) throw new Error(`${FILE} in the repository is not Organisation data.`);
    return { sha: file.sha, data };
  }
  async function exchange() {
    for (let tries = 0; tries < 3; tries++) {
      const remote = await pull();
      // read after the download, so nothing typed meanwhile is lost
      const mine = hooks.get();
      const merged = hooks.clean(remote ? merge(mine, remote.data) : mine);
      if (remote && shared(merged) !== shared(hooks.clean(mine))) hooks.set(merged);
      if (remote && shared(merged) === shared(remote.data)) return;
      const res = await call(`/contents/${FILE}`, {
        method: 'PUT',
        body: JSON.stringify({ message: 'Sync', content: toBase64(JSON.stringify(merged)), ...(remote ? { sha: remote.sha } : {}) })
      });
      if (res.ok) return;
      if (res.status !== 409 && res.status !== 422) throw refuse(res);
    }
    throw new Error('The other device is saving.');
  }

  // Google Calendar events travel one way, so they stay out of the merged data.
  async function calendar() {
    const file = await read(CALENDAR);
    if (!config) return;
    if (!file) hooks.calendar(null);
    else if (!file.json || !hooks.calendar(file.json)) throw new Error(`${CALENDAR} in the repository could not be read.`);
  }

  function run() {
    clearTimeout(timer);
    timer = 0;
    if (!config || !hooks) return Promise.resolve();
    if (running) { soon(); return running; }
    running = exchange()
      .then(calendar)
      .then(() => { if (config) synced(Date.now()); state.error = ''; state.refused = false; }, (e) => {
        state.error = e.refused ? e.message : `${e.message} It will try again.`;
        state.refused = !!e.refused;
        // without a past success, the day of patience starts at the first failure
        if (config && !state.at) synced(Date.now());
      })
      .then(() => { running = null; hooks.changed(); });
    return running;
  }
  function soon() {
    if (!config) return;
    clearTimeout(timer);
    timer = setTimeout(run, 2500);
  }

  async function connect(repo, token) {
    repo = repo.trim().replace(/^https:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Write the repository as name/repository.');
    // tried out before it is used, so a bad token never replaces a working one
    const next = { repo, token: token.trim() };
    try {
      const res = await call('', {}, next);
      if (res.status === 401) throw refusal('GitHub did not accept that token. Check it, or make a new one.');
      if (res.status === 404) throw refusal('That token cannot see that repository.');
      if (!res.ok) throw refuse(res);
      if (!(await res.json()).private) throw refusal('That repository is public. Use a private one.');
    } catch (e) { throw e.refused ? e : new Error(`${e.message} The token is still filled in. Tap ${config ? 'Save' : 'Connect'} to try again.`); }
    config = next;
    localStorage.setItem(KEY, JSON.stringify(config));
    state.error = '';
    state.refused = false;
    await running;
    await run();
  }
  function disconnect() {
    clearTimeout(timer);
    config = null;
    state.at = 0;
    state.error = '';
    state.refused = false;
    localStorage.removeItem(KEY);
    localStorage.removeItem(SYNCED);
    hooks.calendar(null);
  }

  function start(h) {
    hooks = h;
    run();
    window.addEventListener('online', run);
    window.addEventListener('storage', (e) => { if (e.key === KEY) configure(); });
    // send a waiting change before the phone puts the app to sleep
    document.addEventListener('visibilitychange', () => { if (!document.hidden || timer) run(); });
    setInterval(() => { if (!document.hidden) run(); }, 60000);
  }

  return { SETTINGS, over, start, run, soon, connect, disconnect, info: () => ({ on: !!config, repo: config ? config.repo : '', ...state }) };
})();
