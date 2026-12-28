// Copies your Google Calendar into calendar.json in your private data repository, where the
// app reads it. Runs in your own Google account, so it works with every other device off.
// It only reads the calendar. The GitHub token lives in this project's script properties
// (GITHUB_TOKEN, and REPO as owner/name). Never paste it into this file.
// Set up: run install() once. To stop: run uninstall().

const FILE = 'calendar.json';
const DAYS_BACK = 7, DAYS_AHEAD = 60;

function install() {
  uninstall();
  sync();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(15).create();
}

function uninstall() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
}

function sync() {
  const text = JSON.stringify({ v: 1, events: readEvents() });
  // another device may save at the same moment, so a refused write is tried again
  for (let tries = 0; tries < 3; tries++) {
    if (tries) Utilities.sleep(2000);
    if (save(text)) return;
  }
  throw new Error('The repository stayed busy. The next run will try again.');
}

// One entry per day an event covers. Times are the calendar's own local times.
function readEvents() {
  const zone = CalendarApp.getDefaultCalendar().getTimeZone();
  const day = (d) => Utilities.formatDate(d, zone, 'yyyy-MM-dd');
  const time = (d) => Utilities.formatDate(d, zone, 'HH:mm');
  const now = Date.now(), DAY = 86400000;
  const from = new Date(now - DAYS_BACK * DAY), to = new Date(now + DAYS_AHEAD * DAY);
  const first = day(from), last = day(to);
  const out = [];
  CalendarApp.getAllCalendars().filter((c) => c.isSelected() && !c.isHidden()).forEach((c) => {
    c.getEvents(from, to).forEach((e) => {
      if (e.getMyStatus() === CalendarApp.GuestStatus.NO) return;
      const name = e.getTitle() || 'Busy', allDay = e.isAllDayEvent();
      // all-day dates are read in the script's zone, as Google documents them; their end is the day after
      const start = allDay ? localDay(e.getAllDayStartDate()) : day(e.getStartTime());
      const end = allDay ? shift(localDay(e.getAllDayEndDate()), -1) : day(e.getEndTime());
      const startTime = allDay ? '' : time(e.getStartTime()), endTime = allDay ? '' : time(e.getEndTime());
      for (let k = start; k <= end && k <= last; k = shift(k, 1)) {
        // ending at midnight does not reach into the next day
        if (k < first || (!allDay && k > start && k === end && endTime === '00:00')) continue;
        const t = allDay ? '' : k === start ? startTime : '00:00';
        const until = allDay ? '' : k === end ? endTime : '24:00';
        out.push({ date: k, time: t, end: until === t ? '' : until, name });
      }
    });
  });
  const order = (e) => `${e.date} ${e.time} ${e.name} ${e.end}`;
  return out.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

const localDay = (d) => Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
function shift(k, n) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Returns false when the file changed in between. Writes nothing when the events are the same.
function save(text) {
  const info = github('');
  if (info.code !== 200) throw new Error(`GitHub answered ${info.code}. Check GITHUB_TOKEN and REPO.`);
  if (!info.body.private) throw new Error('That repository is public. Use a private one.');
  const old = github(`/contents/${FILE}`);
  if (old.code !== 200 && old.code !== 404) throw new Error(`GitHub answered ${old.code}.`);
  const sha = old.code === 200 ? old.body.sha : undefined;
  if (sha && Utilities.newBlob(Utilities.base64Decode(old.body.content.replace(/\s/g, ''))).getDataAsString('UTF-8') === text) return true;
  const put = github(`/contents/${FILE}`, {
    message: 'Calendar', content: Utilities.base64Encode(text, Utilities.Charset.UTF_8), sha
  });
  if (put.code === 200 || put.code === 201) return true;
  if (put.code === 409 || put.code === 422) return false;
  throw new Error(`GitHub answered ${put.code}. The token needs Contents: Read and write.`);
}

function github(path, body) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('GITHUB_TOKEN'), repo = props.getProperty('REPO');
  if (!token || !repo) throw new Error('Add GITHUB_TOKEN and REPO in Project Settings, Script properties.');
  const res = UrlFetchApp.fetch(`https://api.github.com/repos/${repo}${path}`, {
    method: body ? 'put' : 'get', muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    ...(body ? { contentType: 'application/json', payload: JSON.stringify(body) } : {})
  });
  let parsed = {};
  try { parsed = JSON.parse(res.getContentText()); } catch (e) { parsed = {}; }
  return { code: res.getResponseCode(), body: parsed };
}
