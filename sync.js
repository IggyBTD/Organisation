'use strict';
// Keeps iPhone and Mac the same through one JSON file in a private GitHub repository.
// The access token is typed into the app and stays on the device; backups never include it.
const Sync = (() => {
  const KEY = 'organisation.sync';
  const FILE = 'organisation.json';
  const CALENDAR = 'calendar.json'; // written by google/calendar.gs, only read here
  const LISTS = ['items', 'events', 'payouts'];
  const SETTINGS = ['name', 'goalMin', 'weekendMin', 'vaultStart', 'targets', 'skip', 'setAt'];
  const state = { at: 0, error: '' };
  let config = null, hooks = null, timer = 0, running = null;
  try { config = JSON.parse(localStorage.getItem(KEY)); } catch { config = null; }

  // Newest copy of each record wins, and a deletion beats anything older than itself.
  function merge(mine, theirs) {
    const out = { ...mine, gone: { ...theirs.gone } };
    Object.entries(mine.gone).forEach(([id, t]) => { out.gone[id] = Math.max(t, out.gone[id] || 0); });
    LISTS.forEach((k) => {
      const byId = new Map(mine[k].map((r) => [r.id, r]));
      theirs[k].forEach((r) => { const have = byId.get(r.id); if (!have || r.at > have.at) byId.set(r.id, r); });
      out[k] = [...byId.values()].filter((r) => !Object.hasOwn(out.gone, r.id) || out.gone[r.id] < r.at);
    });
    if (theirs.setAt > mine.setAt) SETTINGS.forEach((k) => { out[k] = theirs[k]; });
    return out;
  }
  // The same information always gives the same text, whatever order it arrived in.
  function shared(d) {
    const s = { v: 1 };
    LISTS.forEach((k) => { s[k] = [...d[k]].sort((a, b) => (a.id < b.id ? -1 : 1)); });
    s.gone = Object.fromEntries(Object.entries(d.gone).sort());
    SETTINGS.forEach((k) => { s[k] = d[k]; });
    return JSON.stringify(s);
  }

  const toBase64 = (text) => btoa(Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b)).join(''));
  const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  async function call(path, options = {}) {
    try {
      return await fetch(`https://api.github.com/repos/${config.repo}${path}`, {
        ...options, cache: 'no-store',
        headers: { Authorization: `Bearer ${config.token}`, Accept: 'application/vnd.github+json' }
      });
    } catch { throw new Error('No connection. It will try again.'); }
  }
  function refuse(res) {
    if (res.status === 401) return new Error('GitHub did not accept the token. It may have expired.');
    if (res.status === 403 || res.status === 404) return new Error('The token needs Contents: Read and write on that repository.');
    return new Error(`GitHub answered ${res.status}. It will try again.`);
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
    throw new Error('The other device is saving. It will try again.');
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
      .then(() => { state.at = Date.now(); state.error = ''; }, (e) => { state.error = e.message; })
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
    config = { repo, token: token.trim() };
    try {
      const res = await call('');
      if (res.status === 401) throw new Error('GitHub did not accept that token.');
      if (res.status === 404) throw new Error('That token cannot see that repository.');
      if (!res.ok) throw refuse(res);
      if (!(await res.json()).private) throw new Error('That repository is public. Use a private one.');
    } catch (e) { config = null; throw e; }
    localStorage.setItem(KEY, JSON.stringify(config));
    await run();
  }
  function disconnect() {
    clearTimeout(timer);
    config = null;
    state.at = 0;
    state.error = '';
    localStorage.removeItem(KEY);
    hooks.calendar(null);
  }

  function start(h) {
    hooks = h;
    run();
    window.addEventListener('online', run);
    // send a waiting change before the phone puts the app to sleep
    document.addEventListener('visibilitychange', () => { if (!document.hidden || timer) run(); });
    setInterval(() => { if (!document.hidden) run(); }, 60000);
  }

  return { start, run, soon, connect, disconnect, info: () => ({ on: !!config, repo: config ? config.repo : '', ...state }) };
})();
