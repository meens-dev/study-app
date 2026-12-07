// Pure logic: no DOM, no network. Tested with node.
import { PLAN } from './plan.js';
import { LINKS } from './links.js';

export const TRACKS = {
  dsa: { name: 'DSA', long: 'DSA practice' },
  theory: { name: 'Theory', long: 'Theory' },
  build: { name: 'Build', long: 'Build / project' },
  flex: { name: 'Flex', long: 'Flex day' },
  review: { name: 'Review', long: 'Weekly review' },
};
export const STUDY = ['dsa', 'theory', 'build'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ALL3 = ['dsa', 'theory', 'build'];

export function defaultState() {
  return {
    v: 2,
    start: '2026-12-07',
    perDay: 1,
    rot1: { 0: ['review'], 1: ['dsa'], 2: ['theory'], 3: ['build'], 4: ['dsa'], 5: ['flex'], 6: ['theory'] },
    rot2: { 0: ['review'], 1: ['dsa', 'theory'], 2: ['dsa', 'build'], 3: ['theory', 'build'], 4: ['dsa', 'theory'], 5: ['flex'], 6: ['build', 'dsa'] },
    rot3: { 0: ['review'], 1: ALL3, 2: ALL3, 3: ALL3, 4: ALL3, 5: ['flex'], 6: ALL3 },
    times: ['10:30', '15:00', '18:00'],
    dur: 120,
    alarms: [
      { id: 'a1', time: '10:20', label: 'Session in 10 minutes: water, phone away, notes open', days: [0, 1, 2, 3, 4, 5, 6], on: true },
      { id: 'a2', time: '10:30', label: 'Start your session', days: [0, 1, 2, 3, 4, 5, 6], on: true },
      { id: 'a3', time: '12:10', label: 'Stop and write your 5 lines', days: [0, 1, 2, 3, 4, 5, 6], on: true },
    ],
    ticks: {},  // topic id (plan, syllabus "syl.", doc checklist "doc:") -> date ticked
    cards: {},  // flashcard key -> { box, due }
    edits: { names: {}, hidden: {}, added: {}, order: {} },
    jobs: [],   // { id, company, role, link, source, status, applied, next, follow, notes }
    rag: {},    // syllabus subject code -> 'red' | 'amber' | 'green'
    log: [],    // sessions: { id, date, track, block, status, note, ticked, ts }
    rev: 0,
  };
}

// Bring older saved data (v1: one item per session) up to date.
export function migrate(raw) {
  const S = Object.assign(defaultState(), raw || {});
  if (!raw) return S;
  S.rot3 = S.rot3 || defaultState().rot3;
  if (S.times.length < 3) S.times = [...S.times, ...defaultState().times.slice(S.times.length)];
  S.ticks = S.ticks || {}; S.cards = S.cards || {}; S.jobs = S.jobs || []; S.rag = S.rag || {};
  S.edits = Object.assign({ names: {}, hidden: {}, added: {}, order: {} }, S.edits || {});
  setEdits(S.edits);
  if ((raw.v || 1) < 2) {
    for (const e of S.log) {
      if (e.block == null && e.idx != null) e.block = e.idx;
      if (e.status === 'done' && STUDY.includes(e.track)) topicIds(e.track, e.block).forEach((id) => { S.ticks[id] = S.ticks[id] || e.date; });
    }
  }
  S.v = 2;
  return S;
}

// ---------- dates (always local time) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
export const diffDays = (a, b) => Math.round((parse(key(b)) - parse(key(a))) / 864e5);
export const dayNum = (S, d) => diffDays(parse(S.start), d) + 1;
export const fmt = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => d.toLocaleDateString('en-IN', o);
export function addMin(hhmm, m) { const [h, mi] = hhmm.split(':').map(Number); const t = h * 60 + mi + m; return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; }

// ---------- your edits (rename, reorder, add, remove) ----------
// E = { names: {id: text}, hidden: {id: true}, added: {listKey: [{id, name}]}, order: {listKey: [ids]} }
let E = { names: {}, hidden: {}, added: {}, order: {} };
export function setEdits(e) { E = Object.assign({ names: {}, hidden: {}, added: {}, order: {} }, e || {}); }
// Any list of topics (a plan session or a syllabus unit) with your edits applied.
export function applyEdits(listKey, base) {
  let items = base.concat(E.added[listKey] || []).filter((x) => !E.hidden[x.id]);
  const ord = E.order[listKey];
  if (ord) items.sort((a, b) => { const i = ord.indexOf(a.id), j = ord.indexOf(b.id); return (i < 0 ? 1e6 : i) - (j < 0 ? 1e6 : j); });
  return items.map((x) => ({ ...x, name: E.names[x.id] || x.name, base: x.name }));
}

// ---------- plan ----------
export const topicId = (t, b, n) => `${t}.${b}.${n}`;
const baseTopics = (t, b) => (PLAN[t][b]?.k || []).map((name, n) => ({ id: topicId(t, b, n), name }));
export const topicsOf = (t, b) => applyEdits(`${t}.${b}`, baseTopics(t, b));
export const topicIds = (t, b) => topicsOf(t, b).map((x) => x.id);
export function topicById(id) {
  const [t, b] = id.split('.');
  const blk = PLAN[t]?.[+b];
  if (!blk) return null;
  const x = topicsOf(t, +b).find((y) => y.id === id) || baseTopics(t, +b).find((y) => y.id === id);
  return x ? { id, track: t, block: +b, name: E.names[id] || x.name, subject: blk.s, res: blk.r } : null;
}
export function block(t, b) {
  const x = PLAN[t]?.[b];
  if (!x) return null;
  return { track: t, idx: b, week: x.w, phase: x.ph || 1, subject: x.s, line: x.t, res: x.r || '', syl: x.syl || '', topics: topicsOf(t, b) };
}
export const blockTitle = (blk) => blk ? `${blk.subject}: ${blk.topics.map((x) => x.name).join(', ')}` : '';
export const blockDone = (S, t, b) => topicIds(t, b).every((id) => S.ticks[id]);
export const blocksDone = (S, t) => PLAN[t].filter((_, b) => blockDone(S, t, b)).length;
export const topicsDone = (S, t) => PLAN[t].reduce((n, _, b) => n + topicIds(t, b).filter((id) => S.ticks[id]).length, 0);
export const topicsTotal = (t) => PLAN[t].reduce((n, _, b) => n + topicIds(t, b).length, 0);
export function nextBlock(S, t, from = 0) { let b = from; while (b < PLAN[t].length && blockDone(S, t, b)) b++; return b; }

export function current(S, t) {
  const idx = nextBlock(S, t);
  const blk = block(t, idx);
  const ticked = blk ? blk.topics.filter((x) => S.ticks[x.id]).length : 0;
  const last = [...S.log].reverse().find((e) => e.track === t && e.block === idx && e.note) || null;
  return { idx, blk, total: PLAN[t].length, ticked, started: ticked > 0 || !!last, last };
}

export const rotation = (S, d) => (S.perDay === 3 ? S.rot3 : S.perDay === 2 ? S.rot2 : S.rot1)[d.getDay()] || [];
export const entriesOn = (S, k) => S.log.filter((e) => e.date === k);

export function todaySlots(S, d = new Date()) {
  const k = key(d), rot = rotation(S, d), logged = entriesOn(S, k);
  return rot.map((t, i) => ({ planned: t, entry: logged[i] || null }))
    .concat(logged.slice(rot.length).map((e) => ({ planned: e.track, entry: e, extra: true })));
}

// Day-by-day schedule. Past days show the log; today shows log + what is left; future is projected.
export function project(S, from, days, today = new Date()) {
  const tk = key(today), pos = {};
  STUDY.forEach((t) => (pos[t] = nextBlock(S, t)));
  const out = [];
  for (let n = 0; n < days; n++) {
    const d = addDays(from, n), k = key(d);
    if (k < S.start) { out.push({ d, k, before: true, slots: [] }); continue; }
    const rot = rotation(S, d);
    if (k < tk) {
      out.push({ d, k, past: true, slots: entriesOn(S, k).map((e) => ({ track: e.track, blk: block(e.track, e.block), entry: e })) });
      continue;
    }
    const logged = k === tk ? entriesOn(S, k) : [];
    const slots = logged.map((e) => ({ track: e.track, blk: block(e.track, e.block), entry: e }));
    for (let i = logged.length; i < rot.length; i++) {
      const t = rot[i];
      if (STUDY.includes(t)) {
        const b = pos[t];
        slots.push({ track: t, blk: block(t, b), slot: i });
        pos[t] = nextBlock(S, t, b + 1);
      } else slots.push({ track: t, slot: i });
    }
    out.push({ d, k, slots, today: k === tk });
  }
  return out;
}

// What a past (or today's) day planned, rebuilt from tick dates, and what happened to each topic.
// A topic's tick date says when it was really done, so "done that day", "done later" and "still to do" are exact.
export function dayReport(S, k) {
  const d = parse(k), rot = rotation(S, d), entries = entriesOn(S, k);
  const before = (id) => !!S.ticks[id] && S.ticks[id] < k;
  const skip = (t, b) => { while (b < PLAN[t].length && topicIds(t, b).every(before)) b++; return b; };
  const pos = {}; STUDY.forEach((t) => (pos[t] = skip(t, 0)));
  const planned = rot.map((t) => {
    if (!STUDY.includes(t)) return { track: t, entry: entries.find((e) => e.track === t) || null };
    const b = pos[t], blk = block(t, b); pos[t] = skip(t, b + 1);
    if (!blk) return { track: t };
    const topics = blk.topics.filter((x) => !before(x.id)).map((x) => ({ ...x, done: S.ticks[x.id] || null }));
    return { track: t, blk, topics };
  });
  const seen = new Set(planned.flatMap((p) => (p.topics || []).map((x) => x.id)));
  const extra = Object.entries(S.ticks).filter(([id, v]) => v === k && !seen.has(id) && STUDY.includes(id.split('.')[0]))
    .map(([id]) => topicById(id)).filter(Boolean);
  const study = planned.flatMap((p) => p.topics || []);
  const sameDay = study.filter((x) => x.done === k).length;
  const restDay = rot.every((t) => t === 'flex');
  return { k, d, planned, entries, extra, total: study.length, sameDay, later: study.filter((x) => x.done && x.done > k).length,
    open: study.filter((x) => !x.done).length, restDay };
}

// When each remaining block is expected, and when each track finishes.
export function forecast(S, today = new Date()) {
  const when = { dsa: {}, theory: {}, build: {} }, finish = {};
  for (const day of project(S, today, 1000, today)) for (const s of day.slots) {
    if (STUDY.includes(s.track) && s.blk && !s.entry && when[s.track][s.blk.idx] === undefined) {
      when[s.track][s.blk.idx] = day.k;
      finish[s.track] = day.k;
    }
  }
  return { when, finish };
}

export function streak(S, today = new Date()) {
  let d = parse(key(today)), n = 0, guard = 0;
  if (entriesOn(S, key(d)).length) n++;
  d = addDays(d, -1);
  while (key(d) >= S.start && guard++ < 2000) {
    if (entriesOn(S, key(d)).length) n++;
    else if (rotation(S, d).some((t) => t !== 'flex')) break;
    d = addDays(d, -1);
  }
  return n;
}

export function weekDots(S, today = new Date()) {
  const mon = addDays(today, -((today.getDay() + 6) % 7));
  return [...Array(7)].map((_, i) => {
    const d = addDays(mon, i), k = key(d), e = entriesOn(S, k), need = rotation(S, d).length || 1;
    let st = 'empty';
    if (k < S.start) st = 'before';
    else if (e.length >= need) st = 'full';
    else if (e.length) st = 'half';
    else if (k < key(today)) st = 'missed';
    return { d, k, st, today: k === key(today) };
  });
}

// Subjects with every topic listed on its own.
export function subjects(t) {
  const groups = [];
  PLAN[t].forEach((b, bi) => {
    let g = groups.find((g) => g.name === b.s);
    if (!g) groups.push((g = { name: b.s, phase: b.ph || 1, blocks: [] }));
    g.blocks.push({ idx: bi, week: b.w, line: b.t, topics: topicsOf(t, bi) });
  });
  return groups;
}

// ---------- flashcards: simple Leitner boxes ----------
const GAPS = [0, 1, 2, 4, 8, 16];
export function gradeCard(S, ck, ok, today = new Date()) {
  const c = S.cards[ck] || { box: 0 };
  const box = ok ? Math.min(5, (c.box || 0) + 1) : 1;
  S.cards[ck] = { box, due: key(addDays(today, GAPS[box])), seen: (c.seen || 0) + 1 };
}
export const isDue = (S, ck, today = new Date()) => !S.cards[ck] || S.cards[ck].due <= key(today);

// ---------- calendar export (.ics) ----------
const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDT = (k, hhmm) => `${k.replace(/-/g, '')}T${hhmm.replace(':', '')}00`;
function fold(line) { const out = []; while (line.length > 74) { out.push(line.slice(0, 74)); line = ' ' + line.slice(74); } out.push(line); return out.join('\r\n'); }

export function makeICS(S, { sessions = true, alarms = true, weeks = 8 } = {}, today = new Date()) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Study Tracker//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Study'];
  if (sessions) {
    for (const day of project(S, today, weeks * 7, today)) {
      day.slots.forEach((s, i) => {
        if (s.entry) return;
        const start = S.times[s.slot ?? i] || S.times[0];
        const len = (s.track === 'review' || s.track === 'flex') ? 60 : S.dur;
        const title = s.blk ? `${TRACKS[s.track].name}: ${s.blk.subject}` : TRACKS[s.track].long;
        const desc = s.blk ? `${s.blk.topics.map((x) => '- ' + x.name).join('\n')}\n\n10 min recall, 90 min work, 20 min write 5 lines in your own words.`
          : s.track === 'review' ? 'Flashcards, explain 3 topics aloud without looking, export notes for checking, plan next week.'
            : 'Catch up anything left unticked, or rest. Does not break your streak.';
        L.push('BEGIN:VEVENT', `UID:${day.k}-${i}-session@study-tracker`, `DTSTAMP:${stamp}`,
          `DTSTART:${icsDT(day.k, start)}`, `DTEND:${icsDT(day.k, addMin(start, len))}`,
          fold(`SUMMARY:${icsEsc(title)}`), fold(`DESCRIPTION:${icsEsc(desc)}`),
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Session in 10 minutes', 'TRIGGER:-PT10M', 'END:VALARM',
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Session starts now', 'TRIGGER:PT0M', 'END:VALARM',
          'END:VEVENT');
      });
    }
  }
  if (alarms) {
    const by = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    for (const a of S.alarms.filter((a) => a.on && a.days.length)) {
      const first = [...Array(7)].map((_, n) => addDays(today, n)).find((d) => a.days.includes(d.getDay()));
      const k = key(first);
      L.push('BEGIN:VEVENT', `UID:alarm-${a.id}@study-tracker`, `DTSTAMP:${stamp}`,
        `DTSTART:${icsDT(k, a.time)}`, `DTEND:${icsDT(k, addMin(a.time, 5))}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${a.days.map((x) => by[x]).join(',')}`,
        fold(`SUMMARY:${icsEsc(a.label)}`),
        'BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${icsEsc(a.label)}`), 'TRIGGER:PT0M', 'END:VALARM',
        'END:VEVENT');
    }
  }
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}

// Text of a week's notes, ready to paste to Claude for checking.
export function notesExport(S, days = 7, today = new Date()) {
  const from = key(addDays(today, -days + 1));
  const rows = S.log.filter((e) => e.note && e.date >= from && STUDY.includes(e.track));
  if (!rows.length) return '';
  return `Please proofread my study notes for factual mistakes (week ending ${key(today)}).\n\n` + rows.map((e) => {
    const blk = block(e.track, e.block);
    const topics = (e.ticked && e.ticked.length ? e.ticked.map((id) => topicById(id)?.name) : blk?.topics.map((x) => x.name) || []).filter(Boolean);
    return `[${e.date}] ${TRACKS[e.track].name} · ${blk?.subject || ''} · topics: ${topics.join(', ')} · block ${e.track}.${e.block}\n${e.note}`;
  }).join('\n\n');
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- ticks shared between your plan and the Syllabus ----------
// A Syllabus topic is ticked when every plan topic that teaches it is ticked.
// Ticking a Syllabus topic yourself ticks (or unticks) those plan topics too.
const REV = {};
Object.entries(LINKS).forEach(([pid, sids]) => sids.forEach((sid) => (REV[sid] = REV[sid] || []).push(pid)));
export const planFor = (sid) => (REV[sid] || []).filter((pid) => !E.hidden[pid]);
export const sylFor = (pid) => LINKS[pid] || [];
function recompute(S, sid) {
  const ps = planFor(sid); if (!ps.length) return 0;
  const all = ps.every((p) => S.ticks[p]);
  if (all && !S.ticks[sid]) { S.ticks[sid] = ps.map((p) => S.ticks[p]).sort().pop(); return 1; }
  if (!all && S.ticks[sid]) { delete S.ticks[sid]; return 1; }
  return 0;
}
// Returns how many linked topics changed as well.
export function setTick(S, id, on, date) {
  if (on) S.ticks[id] = date; else delete S.ticks[id];
  let n = 0;
  if (REV[id]) {
    const touched = new Set();
    planFor(id).forEach((p) => {
      if (!!S.ticks[p] !== on) { if (on) S.ticks[p] = date; else delete S.ticks[p]; n++; }
      sylFor(p).forEach((x) => x !== id && touched.add(x));
    });
    touched.forEach((x) => (n += recompute(S, x)));
  } else sylFor(id).forEach((x) => (n += recompute(S, x)));
  return n;
}
// On load: tick Syllabus topics whose plan topics are all done (only adds, never removes).
export function syncLinked(S) {
  let n = 0;
  Object.keys(REV).forEach((sid) => { const ps = planFor(sid); if (ps.length && !S.ticks[sid] && ps.every((p) => S.ticks[p])) { S.ticks[sid] = ps.map((p) => S.ticks[p]).sort().pop(); n++; } });
  return n;
}
