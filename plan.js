'use strict';
// Works out what to study today. Nothing is stored: the same data always gives the same
// plan, so iPhone and Mac agree, and it shrinks by itself as sessions are logged.
const Planner = (() => {
  const BLOCK = 60, STEP = 15, SMALLEST = 15, BREAK = 20;

  // How much harder a date pulls on its subject the closer it gets.
  const pull = (days, from, most) => (days >= 1 && days <= from ? 1 + (most - 1) * (from - days + 1) / from : 1);

  // Splits the day's goal into even blocks of whole quarter hours.
  function sizes(goal) {
    const n = Math.max(1, Math.round(goal / BLOCK)), steps = Math.round(goal / STEP);
    return Array.from({ length: n }, (_, i) => (Math.floor(steps / n) + (i < steps % n ? 1 : 0)) * STEP).filter(Boolean);
  }

  // The same subject twice in a row only when there is nothing else to put in between.
  function mix(plan) {
    const rest = [...plan], out = [];
    while (rest.length) {
      const last = out.length && out[out.length - 1].n, count = (n) => rest.filter((b) => b.n === n).length;
      const next = rest.filter((b) => b.n !== last).sort((a, b) => count(b.n) - count(a.n))[0] || rest[0];
      out.push(...rest.splice(rest.indexOf(next), 1));
    }
    return out;
  }
  // Gives each session a start time in minutes: a break after each, never over anything in busy.
  // One that would run past midnight gets null.
  function schedule(plan, start, busy) {
    let t = start;
    plan.forEach((b) => {
      for (let hit; (hit = busy.find((e) => e.from < t + b.min && e.to > t));) t = hit.to + BREAK;
      b.at = t + b.min <= 1440 ? t : null;
      t += b.min + BREAK;
    });
    return plan;
  }

  // start, busy: when study begins, and [{ from, to }] that is taken, in minutes of the day.
  // subjects: [{ n, target, before, exam, deadline }] with minutes for this week's target and
  // what was done before today, and days until the next exam and deadline (or null).
  // share: today's part of the study time left this week. covered: minutes today that are
  // already logged or planned by hand, per subject.
  function today({ start, busy, goal, share, subjects, covered }) {
    if (!subjects.length) return [];
    const behind = subjects.map((s) => Math.max(0, s.target - s.before) * share);
    const met = !behind.some((m) => m > 0);
    const need = new Map(subjects.map((s, i) => {
      const urgent = Math.max(pull(s.exam, 14, 3), pull(s.deadline, 7, 2));
      // a subject with a date coming up is never dropped just because its week is done
      const base = met ? s.target / 7 : urgent > 1 ? Math.max(behind[i], SMALLEST) : behind[i];
      return [s.n, base * urgent];
    }));
    const total = [...need.values()].reduce((a, b) => a + b, 0);
    need.forEach((m, n) => need.set(n, (m / total) * goal));

    const blocks = sizes(goal).map((min) => {
      const [n] = [...need].reduce((best, s) => (s[1] > best[1] ? s : best));
      need.set(n, need.get(n) - min);
      return { n, min };
    });

    // times come before anything is taken off, so logging a session never moves the others
    const plan = schedule(mix(blocks), start, busy);

    // take off what today already has: first from its own subject, then from the end of the plan
    const left = { ...covered };
    plan.forEach((b) => { const cut = Math.min(b.min, left[b.n] || 0); b.min -= cut; left[b.n] -= cut; });
    let extra = Object.values(left).reduce((a, m) => a + (m || 0), 0);
    [...plan].reverse().forEach((b) => { const cut = Math.min(b.min, extra); b.min -= cut; extra -= cut; });

    // a few leftover minutes join the next block instead of being a session of their own
    const out = plan.filter((b) => b.min);
    for (let i = 0; i < out.length && out.length > 1;) {
      if (out[i].min >= SMALLEST) { i++; continue; }
      out[i + 1 < out.length ? i + 1 : i - 1].min += out[i].min;
      out.splice(i, 1);
    }
    return out;
  }

  return { today };
})();
