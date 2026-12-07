import { PLAN } from './plan.js';
import { SYLLABUS } from './syllabus.js';
import { DOCS } from './docs.js';
import {
  TRACKS, STUDY, DAYS, defaultState, migrate, setEdits, applyEdits, key, parse, addDays, dayNum, fmt, addMin,
  rotation, entriesOn, current, todaySlots, project, forecast, streak, weekDots, subjects, block, blockTitle,
  topicsOf, topicById, topicsDone, topicsTotal, dayReport, setTick, syncLinked, planFor, sylFor, gradeCard, isDue, makeICS, notesExport, uid, pad,
} from './logic.js';
import * as store from './store.js';

// ================= state =================
let S = migrate(store.loadLocal());
setEdits(S.edits); syncLinked(S);
const ui = {
  pick: null, extra: false, sched: 'week', subj: 'dsa', open: new Set(), edit: false,
  rev: 'study', scope: 'week', card: null, flip: false, sylTab: '1', sylOpen: null,
  doc: null, revList: false, projN: 1, ptab: 'steps', jobFilter: 'all', jobEdit: null, importArmed: false, syncCode: 'local', syncDetail: '',
};
const $ = (s) => document.querySelector(s);
const view = $('#view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tagOf = (t) => `<span class="tag" style="--c:var(--${t})">${esc(TRACKS[t].name)}</span>`;
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const LSget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const LSset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const draftKey = () => `study-draft-${key(new Date())}`;

function commit(fn, msg) {
  fn(S);
  S.rev = Date.now();
  setEdits(S.edits);
  store.saveLocal(S);
  store.pushState(S);
  render();
  if (msg) toast(msg);
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Select the text and copy it'); }
}

// ================= sync =================
const SYNC = {
  local: ['This phone', ''], signedout: ['Sign in to sync', ''], connecting: ['Connecting', 'wait'],
  pending: ['Saving', 'wait'], offline: ['Offline, saved here', 'wait'], synced: ['Synced', 'ok'],
  error: ['Sync problem', 'bad'], noload: ['Offline', 'wait'],
};
function onStatus(code, detail) {
  const [txt, cls] = SYNC[code] || SYNC.local;
  $('#syncTxt').textContent = txt; $('#syncDot').className = 'dot ' + cls;
  ui.syncCode = code; ui.syncDetail = detail || '';
  if (!$('#sheet').hidden) renderSheet();
}
function onRemote(remote) {
  if (!remote) { store.pushState(S); return; }
  if ((remote.rev || 0) > (S.rev || 0)) { S = migrate(remote); setEdits(S.edits); syncLinked(S); store.saveLocal(S); render(); }
  else if ((remote.rev || 0) < (S.rev || 0)) store.pushState(S);
}

// ================= revision packs =================
// Packs live in the app's own revision/ folder. A weekly Claude task adds new ones to your GitHub repo.
let PACKS = LSget('study-packs', { list: [], topics: {}, fixes: [] });
async function loadPacks() {
  try {
    const idx = await (await fetch('revision/index.json', { cache: 'no-cache' })).json();
    const topics = {}, fixes = [];
    for (const p of idx.packs || []) {
      const pack = await (await fetch('revision/' + p.file, { cache: 'no-cache' })).json();
      Object.assign(topics, pack.topics || {});
      (pack.noteFixes || []).forEach((f) => fixes.push({ ...f, pack: p.title }));
    }
    PACKS = { list: idx.packs || [], topics, fixes };
    LSset('study-packs', PACKS);
    if (route() === 'revise') render();
  } catch { /* offline: keep the saved copy */ }
}

// ================= markdown (for the guide pages) =================
function inline(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
function mdRender(md, docKey, tickable, h2init = '') {
  const lines = md.split('\n'); let html = '', i = 0, h2 = h2init, h3 = '';
  const sect = [];
  while (i < lines.length) {
    const l = lines[i];
    if (/^#{1,3} /.test(l)) {
      const lv = l.match(/^#+/)[0].length, text = l.replace(/^#+ /, '');
      if (lv === 1) { i++; continue; }
      if (lv === 2) { h2 = text; h3 = ''; const id = 's-' + hash(text); sect.push([id, text]); html += `<h2 class="md-h2" id="${id}">${inline(text)}</h2>`; }
      else { h3 = text; html += `<h3 class="md-h3">${inline(text)}</h3>`; }
      i++; continue;
    }
    if (l.startsWith('| ')) {
      const rows = []; while (i < lines.length && lines[i].startsWith('|')) { if (!/^\|[\s-|]+\|$/.test(lines[i])) rows.push(lines[i].slice(1, -1).split(' | ').map((c) => c.trim())); i++; }
      const [head, ...body] = rows;
      html += `<div class="scroll"><table class="md-table"><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      continue;
    }
    if (l.startsWith('- ')) {
      let items = ''; while (i < lines.length && lines[i].startsWith('- ')) {
        const text = lines[i].slice(2);
        if (tickable && !/^(How hiring works|Overview)/.test(h2)) {
          const id = `doc:${docKey}:${hash(h2 + '|' + text)}`, on = !!S.ticks[id];
          items += `<li class="tick-li"><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${id}" aria-pressed="${on}" aria-label="Done">${on ? '✓' : ''}</button><span>${inline(text)}</span></li>`;
        } else items += `<li>${inline(text)}</li>`;
        i++;
      }
      html += `<ul class="md-ul${tickable ? ' ticks' : ''}">${items}</ul>`; continue;
    }
    if (/^\d+\. /.test(l)) {
      let items = ''; while (i < lines.length && /^\d+\. /.test(lines[i])) { items += `<li>${inline(lines[i].replace(/^\d+\. /, ''))}</li>`; i++; }
      html += `<ol class="md-ol">${items}</ol>`; continue;
    }
    if (l.startsWith('> ')) { html += `<blockquote class="md-q">${inline(l.slice(2))}<button class="btn" style="margin-top:8px" data-act="copy" data-text="${esc(l.slice(2))}">Copy</button></blockquote>`; i++; continue; }
    if (l.startsWith('    ')) { let code = ''; while (i < lines.length && lines[i].startsWith('    ')) { code += lines[i].slice(4) + '\n'; i++; } html += `<pre class="code">${esc(code)}</pre>`; continue; }
    if (l.trim()) html += `<p>${inline(l)}</p>`;
    i++;
  }
  return { html, sect };
}

// ================= routing =================
const TITLES = {
  today: 'Today', schedule: 'Schedule', subjects: 'Subjects', revise: 'Revise', more: 'More', timetable: 'Timetable',
  alarms: 'Alarms', syllabus: 'Syllabus', guide: 'Study guide', projects: 'Projects', interview: 'Interview prep',
  jobs: 'Job search', timeline: 'Timeline', history: 'History', project: 'Project',
};
const TAB_OF = { timetable: 'more', alarms: 'more', syllabus: 'more', guide: 'more', projects: 'more', interview: 'more', jobs: 'more', timeline: 'more', history: 'more', project: 'more' };
const route = () => { const h = location.hash.slice(1), m = h.match(/^project-(\d)$/); if (m) { ui.projN = +m[1]; return 'project'; } return TITLES[h] ? h : 'today'; };
const VIEWS = {};
function render() {
  const v = route(), now = new Date();
  $('#topTitle').textContent = TITLES[v];
  const dn = dayNum(S, now);
  $('#topDate').textContent = fmt(now, { weekday: 'long', day: 'numeric', month: 'long' }) + (dn >= 1 ? ` · Day ${dn}` : '');
  const tab = TAB_OF[v] || v;
  document.querySelectorAll('.tabs a').forEach((a) => { if (a.dataset.v === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const back = v === 'project' ? `<a class="back" href="#projects">‹ Projects</a>` : TAB_OF[v] ? `<a class="back" href="#more">‹ More</a>` : '';
  view.innerHTML = back + VIEWS[v]();
  if (v === 'today') tickTimer();
}

// ================= TODAY =================
function sessionShape(start) {
  return `<div class="shape">
    <b>${start}</b><span>Recall: re-read your last note (10 min)</span>
    <b>${addMin(start, 10)}</b><span>Work through the topics below (90 min)</span>
    <b>${addMin(start, 100)}</b><span>Write 5 lines in your own words (20 min)</span></div>`;
}
const timerBlock = () => `<div class="timer"><span class="t" id="timerT">2:00:00</span>
  <span class="row"><button class="btn ghost" data-act="timer" id="timerBtn">Start</button><button class="btn ghost" data-act="timerReset">Reset</button></span></div>`;
function switchChips(except, label = 'Want to do something else today?') {
  return `<div class="switch"><div class="small" style="opacity:.85;margin-bottom:6px">${label}</div><div class="chips">
    ${STUDY.filter((t) => t !== except).map((t) => `<button class="chip" data-act="pick" data-t="${t}">${TRACKS[t].name}</button>`).join('')}
    ${ui.pick ? '<button class="chip" data-act="pick" data-t="">Back to plan</button>' : ''}</div></div>`;
}
function topicChecklist(blk, onHero) {
  return `<ul class="checklist${onHero ? ' on-hero' : ''}">${blk.topics.map((x) => {
    const on = !!S.ticks[x.id];
    return `<li><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${esc(x.id)}" aria-pressed="${on}" aria-label="Mark done">${on ? '✓' : ''}</button><span class="${on ? 'struck' : ''}">${esc(x.name)}</span></li>`;
  }).join('')}</ul>`;
}
function studyHero(t, slotNo, slotTotal, start) {
  const c = current(S, t);
  if (!c.blk) return `<div class="hero"><span class="tag">${TRACKS[t].long}</span><h2>Every ${TRACKS[t].name} session is done.</h2>${switchChips(t)}</div>`;
  const b = c.blk, done = b.topics.filter((x) => S.ticks[x.id]).length;
  const last = c.last?.note ? `<div class="note on-hero">Last time: ${esc(c.last.note)}</div>` : '';
  const pm = t === 'build' && b.subject.match(/^Project (\d)/);
  const syl = pm ? `<a class="hero-link" href="#project-${pm[1]}">Open Project ${pm[1]}: features, steps, interview prep ›</a>` : b.syl ? `<a class="hero-link" href="#syllabus" data-act="openSyl" data-code="${esc(b.syl)}">Syllabus ${esc(b.syl)} ›</a>` : '';
  return `<div class="hero">
    <div class="row"><span class="tag">Session ${slotNo} of ${slotTotal}</span><span class="tag">${TRACKS[t].long}</span>${b.phase === 2 ? '<span class="tag">Months 5–8</span>' : ''}</div>
    <h2>${esc(b.subject)}</h2>
    <div class="sub">Session ${c.idx + 1} of ${c.total} · ${done}/${b.topics.length} topics ticked${c.started ? ' · continuing' : ''}</div>
    ${topicChecklist(b, true)}
    ${b.res ? `<p class="res">Use: ${esc(b.res)}</p>` : ''}${syl}
    ${last}${sessionShape(start)}${timerBlock()}
    <label class="small" for="note" style="display:block;margin-bottom:6px;opacity:.9">Your 5 lines: what is it, why does it work, where would you use it?</label>
    <textarea id="note" placeholder="Explain it like you would to a friend. This becomes a revision card.">${esc(LSget(draftKey(), ''))}</textarea>
    <button class="btn primary block" data-act="log" data-t="${t}" data-s="win">Log the win</button>
    <p class="small" style="opacity:.85;margin:8px 0 0">${done === b.topics.length ? 'Every topic ticked. Log it.' : `Tick only what you finished. ${done ? `${b.topics.length - done} unticked` : 'Unticked'} topic${b.topics.length - done === 1 ? '' : 's'} move to your next ${TRACKS[t].name} session.`}</p>
    ${switchChips(t)}</div>`;
}
// Topics started but not finished, and when they come back.
function leftOver() {
  const when = forecast(S).when;
  const rows = STUDY.map((t) => {
    const c = current(S, t); if (!c.blk || !c.ticked) return '';
    const left = c.blk.topics.filter((x) => !S.ticks[x.id]), w = when[t][c.idx];
    return `<div class="left-box"><div class="small"><b>Left for your next ${esc(TRACKS[t].name)} session${w ? ', ' + esc(fmt(parse(w))) : ''}</b></div>
      <ul class="checklist">${left.map((x) => `<li><button class="tk" data-act="tick" data-id="${esc(x.id)}" aria-label="Mark done"></button><span>${esc(x.name)}</span></li>`).join('')}</ul></div>`;
  }).join('');
  return rows ? `<div style="text-align:left;margin:12px 0">${rows}</div>` : '';
}
const weekNotes = () => { const from = key(addDays(new Date(), -7)); return S.log.filter((e) => e.note && e.date >= from && STUDY.includes(e.track)); };
const entryTitle = (e) => (STUDY.includes(e.track) && block(e.track, e.block)) ? blockTitle(block(e.track, e.block)) : TRACKS[e.track]?.long || '';

VIEWS.today = () => {
  const now = new Date(), k = key(now);
  if (k < S.start) {
    const s = project(S, parse(S.start), 1, parse(S.start))[0].slots[0];
    return `<section><div class="hero"><span class="tag">Starts ${esc(fmt(parse(S.start)))}</span>
      <h2>Day 1: ${s?.blk ? esc(TRACKS[s.track].long) + ', ' + esc(s.blk.subject) : 'ready'}.</h2>
      ${s?.blk ? topicChecklist(s.blk, true) : ''}
      <p class="sub">One 2-hour session. The goal is only to start.</p>${sessionShape(S.times[0])}
      <button class="btn primary block" data-act="startToday">Start today instead</button></div></section>${statsBlock()}`;
  }
  const slots = todaySlots(S, now), idx = slots.findIndex((s) => !s.entry);
  let hero;
  if (idx === -1 && !ui.extra) {
    const st = streak(S, now), tm = project(S, addDays(now, 1), 1, now)[0];
    const next = tm.slots.map((s) => s.blk ? `${TRACKS[s.track].name}: ${s.blk.subject}` : TRACKS[s.track].long).join(' · ') || 'Free day';
    hero = `<div class="card won"><div class="big">${st} day${st === 1 ? '' : 's'}</div><h2 style="margin:10px 0 6px">Today's win is in.</h2>
      <p class="muted">Tomorrow: ${esc(next)}</p>${leftOver()}<div class="row" style="justify-content:center"><button class="btn" data-act="extra">Do an extra session</button><a class="btn" href="#revise" style="display:grid;place-items:center">Revise</a></div></div>`;
  } else {
    const slot = idx === -1 ? null : slots[idx];
    const no = idx === -1 ? slots.length + 1 : idx + 1, total = Math.max(slots.length, no);
    const start = S.times[idx === -1 ? 0 : idx] || S.times[0];
    const t = ui.pick || slot?.planned;
    if (!t) hero = `<div class="hero"><span class="tag">Extra session</span><h2>Pick a subject</h2>${switchChips(null, 'What do you want to do?')}</div>`;
    else if (STUDY.includes(t)) hero = studyHero(t, no, total, start);
    else if (t === 'flex') {
      const started = STUDY.filter((x) => current(S, x).started);
      hero = `<div class="hero"><span class="tag">Flex day</span><h2>Catch up, or rest. Both count.</h2>
        <p class="sub">${started.length ? 'Unfinished: ' + started.map((x) => TRACKS[x].name).join(', ') + '.' : 'Nothing pending. A rest day keeps your streak.'}</p>
        ${switchChips(null, 'Do a session:')}<button class="btn ghost block" style="margin-top:14px" data-act="log" data-t="flex" data-s="flex">I rested today</button></div>`;
    } else {
      const notes = weekNotes();
      hero = `<div class="hero"><span class="tag">Weekly review · about 1 hour</span><h2>Look back, then plan the week.</h2>
        <div class="shape"><b>1</b><span>Do your due flashcards (Revise tab).</span><b>2</b><span>Explain 3 topics out loud without looking.</span><b>3</b><span>Export this week's notes and paste them to Claude to check.</span><b>4</b><span>Look at next week in Schedule.</span></div>
        ${notes.map((e) => `<div class="note on-hero"><b>${esc(entryTitle(e))}</b><br>${esc(e.note)}</div>`).join('') || '<p class="sub">No notes this week yet. Write 3 lines on what you remember.</p>'}
        <div class="row" style="margin-top:12px"><a class="btn ghost" href="#revise" data-act="revMode" data-v="cards" style="display:grid;place-items:center">Flashcards</a><button class="btn ghost" data-act="exportNotes">Copy notes for Claude</button></div>
        <button class="btn primary block" style="margin-top:12px" data-act="log" data-t="review" data-s="review">Review done</button></div>`;
    }
  }
  const todays = entriesOn(S, k);
  const logList = todays.length ? `<section><div class="label">Logged today</div><div class="list">${todays.map((e) => `
    <div class="card logrow"><span>${tagOf(e.track)} ${e.status === 'partly' ? '<span class="muted small">partly</span>' : '<span class="ok">✓</span>'} <span class="small">${esc(entryTitle(e))}${e.block != null && block(e.track, e.block) ? ` · ${e.ticked?.length || 0}/${block(e.track, e.block).topics.length} topics` : ''}</span></span>
    <button class="btn" data-act="undo" data-id="${esc(e.id)}">Undo</button></div>`).join('')}</div></section>` : '';
  return `<section>${hero}</section>${logList}${jobsNudge()}${statsBlock()}`;
};
function jobsNudge() {
  const n = jobsThisWeek();
  return `<section><a class="card spread linkcard" href="#jobs"><span><b>Job search this week</b><br><span class="small muted">${n} of 10 applications · aim for 2 a day</span></span><span class="bar" style="width:90px;--c:var(--win)"><i style="width:${Math.min(100, n * 10)}%"></i></span></a></section>`;
}
function statsBlock() {
  const now = new Date(), dots = weekDots(S, now), wins = S.log.filter((e) => e.status !== 'flex').length;
  const wk = dots.filter((d) => d.st === 'full' || d.st === 'half').length;
  const done = S.log.filter((e) => e.status === 'done').length;
  const step = S.perDay < 3 && done >= (S.perDay === 1 ? 12 : 30)
    ? `<section><div class="card"><h3>${done} sessions done. Ready for ${S.perDay + 1} a day?</h3><p class="muted small">You can switch back any time in Timetable.</p><button class="btn primary" data-act="perDay" data-n="${S.perDay + 1}">Switch to ${S.perDay + 1} sessions a day</button></div></section>` : '';
  const f = forecast(S, now).finish;
  const fin = STUDY.map((t) => `<div class="spread small"><span>${tagOf(t)} <span class="muted">${topicsDone(S, t)}/${topicsTotal(t)} topics</span></span><span>${f[t] ? esc(fmt(parse(f[t]), { month: 'short', year: 'numeric' })) : 'done'}</span></div>`).join('');
  return `<section><div class="stats">
      <div class="stat"><b>${streak(S, now)}</b><span>day streak</span></div>
      <div class="stat"><b>${wins}</b><span>sessions</span></div>
      <div class="stat"><b>${wk}/7</b><span>this week</span></div></div></section>
    <section><div class="label">This week</div><div class="stamps">${dots.map((d) => `<div><div class="stamp ${d.st}${d.today ? ' today' : ''}">${d.d.getDate()}</div><div class="stamp-d">${DAYS[d.d.getDay()][0]}</div></div>`).join('')}</div></section>
    ${step}<section><div class="card stack"><div class="spread"><h3>At this pace you finish</h3><a class="small" href="#timetable">Change pace</a></div>${fin}</div></section>`;
}

// timer: stored as an end time, so it survives closing the app
const TK = 'study-timer';
const getT = () => LSget(TK, null), setT = (v) => (v ? LSset(TK, v) : localStorage.removeItem(TK));
const timeLeft = () => { const t = getT(); return !t ? S.dur * 60000 : t.paused != null ? t.paused : Math.max(0, t.end - Date.now()); };
function tickTimer() {
  const el = $('#timerT'), btn = $('#timerBtn'); if (!el) return;
  const s = Math.ceil(timeLeft() / 1000), t = getT();
  el.textContent = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  btn.textContent = !t ? 'Start' : t.paused != null ? 'Resume' : 'Pause';
}
setInterval(() => {
  tickTimer();
  const t = getT();
  if (t && t.paused == null && t.end <= Date.now() && !t.rang) { setT({ ...t, rang: true }); ring('Session time is up. Write your 5 lines and log the win.'); }
}, 1000);

// ================= SCHEDULE =================
function slotTopics(s) {
  const all = s.blk.topics;
  if (s.entry) {
    const did = all.filter((x) => (s.entry.ticked || []).includes(x.id)), left = all.filter((x) => !(s.entry.ticked || []).includes(x.id) && !(S.ticks[x.id] && S.ticks[x.id] <= s.entry.date));
    return `${did.length ? `<p><span class="ok">Did:</span> ${did.map((x) => esc(x.name)).join(' · ')}</p>` : ''}${left.length ? `<p class="muted">Left: ${left.map((x) => esc(x.name) + (S.ticks[x.id] ? ` (done ${esc(fmt(parse(S.ticks[x.id]), { day: 'numeric', month: 'short' }))})` : '')).join(' · ')}</p>` : ''}`;
  }
  const rest = all.filter((x) => !S.ticks[x.id]), carried = rest.length < all.length;
  return `<p>${carried ? '<span class="tag" style="--c:var(--alert)">carried over</span> ' : ''}${rest.slice(0, 6).map((x) => esc(x.name)).join(' · ')}${rest.length > 6 ? ` · +${rest.length - 6} more` : ''}</p>`;
}
function dayCard(day) {
  const dn = dayNum(S, day.d);
  const head = `<div class="day-h"><span>${esc(fmt(day.d))}${dn >= 1 ? ` · Day ${dn}` : ''}</span>${day.today ? '<span class="tag" style="--c:var(--pop)">Today</span>' : ''}</div>`;
  if (day.before) return `<div class="day">${head}<p class="muted small" style="margin:0">Before your plan starts.</p></div>`;
  if (day.past && !day.slots.length) {
    const r = dayReport(S, day.k), miss = r.planned.filter((p) => p.blk).map((p) => `${TRACKS[p.track].name}: ${p.blk.subject}`).join(', ');
    return `<div class="day">${head}<p class="muted small" style="margin:0">${r.restDay ? 'Flex day.' : `Not done${miss ? ` (${esc(miss)})` : ''}. It moved forward, nothing is lost.`} <a href="#history">History ›</a></p></div>`;
  }
  const rows = day.slots.map((s, i) => {
    const time = S.times[s.slot ?? i] || S.times[0];
    const mark = s.entry ? (s.entry.status === 'partly' ? ' <span class="muted small">partly</span>' : ' <span class="ok">✓</span>') : '';
    const pm = s.track === 'build' && s.blk?.subject.match(/^Project (\d)/);
    const what = s.blk ? `<b>${pm ? `<a href="#project-${pm[1]}">${esc(s.blk.subject)} ›</a>` : esc(s.blk.subject)}</b>${slotTopics(s)}`
      : `<b>${esc(TRACKS[s.track].long)}</b><p class="muted">${s.track === 'flex' ? 'Catch up or rest.' : 'Flashcards, explain 3 aloud, plan next week.'}</p>`;
    return `<div class="slot"><time>${s.entry ? '' : time}</time><div>${tagOf(s.track)}${mark}<div style="margin-top:4px">${what}</div></div></div>`;
  }).join('');
  return `<div class="day${day.today ? ' is-today' : ''}">${head}${rows || '<p class="muted small" style="margin:0">Free.</p>'}</div>`;
}
VIEWS.schedule = () => {
  const now = new Date(), base = key(now) < S.start ? parse(S.start) : now;
  const seg = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['month', '4 weeks']].map(([v, l]) => `<button data-act="sched" data-v="${v}" aria-pressed="${ui.sched === v}">${l}</button>`).join('');
  const days = ui.sched === 'today' ? project(S, now, 1, now) : ui.sched === 'tomorrow' ? project(S, addDays(now, 1), 1, now)
    : ui.sched === 'week' ? project(S, addDays(base, -((base.getDay() + 6) % 7)), 7, now) : project(S, base, 28, now);
  return `<section><div class="seg">${seg}</div></section><section class="list">${days.map(dayCard).join('')}</section>
    <section><a class="card spread linkcard" href="#history"><span><b>History</b><br><span class="small muted">What you planned each day, what you did, what moved</span></span><span>›</span></a></section>`;
};

// ================= SUBJECTS (your plan, every topic separately) =================
function editRow(x, listKey) {
  return `<li class="edit-li"><input type="text" value="${esc(x.name)}" data-act="rename" data-id="${esc(x.id)}" aria-label="Topic name">
    <button class="ic-btn" data-act="mv" data-key="${esc(listKey)}" data-id="${esc(x.id)}" data-d="-1" aria-label="Move up">↑</button>
    <button class="ic-btn" data-act="mv" data-key="${esc(listKey)}" data-id="${esc(x.id)}" data-d="1" aria-label="Move down">↓</button>
    <button class="ic-btn" data-act="hide" data-id="${esc(x.id)}" aria-label="Remove">✕</button></li>`;
}
function topicList(items, listKey, metaFn) {
  if (ui.edit) {
    const hidden = Object.keys(S.edits.hidden).filter((id) => S.edits.hidden[id] && (id.startsWith(listKey + '.'))).length;
    return `<ul class="checklist">${items.map((x) => editRow(x, listKey)).join('')}</ul>
      <div class="row" style="padding:0 14px 12px"><button class="btn" data-act="add" data-key="${esc(listKey)}">+ Add topic</button>${hidden ? `<button class="btn" data-act="restore" data-key="${esc(listKey)}">Restore ${hidden} removed</button>` : ''}</div>`;
  }
  return `<ul class="checklist">${items.map((x) => {
    const on = S.ticks[x.id];
    return `<li><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${esc(x.id)}" aria-pressed="${!!on}" aria-label="Mark done">${on ? '✓' : ''}</button><span><span class="${on ? 'struck' : ''}">${esc(x.name)}</span>${metaFn ? `<span class="meta">${metaFn(x, on)}</span>` : ''}</span></li>`;
  }).join('')}</ul>`;
}
VIEWS.subjects = () => {
  const t = ui.subj, when = forecast(S).when[t], cur = current(S, t);
  const seg = STUDY.map((x) => `<button data-act="subj" data-v="${x}" aria-pressed="${t === x}">${TRACKS[x].name}</button>`).join('');
  const groups = subjects(t).map((g) => {
    const all = g.blocks.flatMap((b) => b.topics), done = all.filter((x) => S.ticks[x.id]).length, pct = all.length ? Math.round(done / all.length * 100) : 0;
    const open = ui.open.has(t + g.name);
    const inner = open ? g.blocks.map((b) => `<div class="blk"><div class="blk-h">Session ${b.idx + 1}${b.idx === cur.idx ? ' · <b>next up</b>' : when[b.idx] ? ' · ' + esc(fmt(parse(when[b.idx]))) : ''}${b.week ? ` · old plan week ${b.week}` : ''}</div>
      ${topicList(b.topics, `${t}.${b.idx}`, (x, on) => on ? 'Done ' + esc(fmt(parse(on))) : '')}</div>`).join('') : '';
    return `<details class="subj" data-g="${esc(g.name)}"${open ? ' open' : ''}><summary><div class="spread"><b>${esc(g.name)}</b><span class="small muted">${g.phase === 2 ? 'months 5–8 · ' : ''}${done}/${all.length}</span></div>
      <div class="bar" style="--c:var(--${t});margin-top:8px"><i style="width:${pct}%"></i></div></summary>${inner}</details>`;
  }).join('');
  return `<section><div class="seg">${seg}</div></section>
    <section><div class="card"><div class="spread"><h3>${TRACKS[t].long}</h3><b>${topicsDone(S, t)} / ${topicsTotal(t)} topics</b></div>
      <div class="bar" style="--c:var(--${t});margin:10px 0"><i style="width:${Math.round(topicsDone(S, t) / topicsTotal(t) * 100)}%"></i></div>
      <div class="spread"><span class="small muted">${cur.blk ? 'Next: ' + esc(cur.blk.subject) : 'All done.'}</span><button class="btn" data-act="edit">${ui.edit ? 'Done editing' : 'Edit topics'}</button></div>
      ${ui.edit ? '<p class="small muted" style="margin:8px 0 0">Rename, reorder, add or remove topics. Changes sync and update your schedule.</p>' : ''}</div></section>
    <section class="list">${groups}</section>`;
};

// ================= SYLLABUS (all five units) =================
function sylMeta(x) {
  const ps = planFor(x.id); if (!ps.length) return '';
  const done = ps.filter((p) => S.ticks[p]).length;
  return `In your plan: ${done}/${ps.length} done${done === ps.length ? '' : ', ticks itself when all are done'}`;
}
const sylKey = (code, n) => `syl.${code}.${n}`;
const sylTopics = (code, u) => applyEdits(sylKey(code, u.n), u.topics.map((name, i) => ({ id: `${sylKey(code, u.n)}.${i}`, name })));
VIEWS.syllabus = () => {
  const tab = SYLLABUS.find((t) => t.n === ui.sylTab) || SYLLABUS[0];
  const chips = SYLLABUS.map((t) => `<button class="chip" data-act="sylTab" data-v="${t.n}" aria-pressed="${ui.sylTab === t.n}">${t.n} ${esc(t.title.replace(/ \(.*\)/, ''))}</button>`).join('');
  const subs = tab.subjects.map((s) => {
    const all = s.units.flatMap((u) => sylTopics(s.code, u)), done = all.filter((x) => S.ticks[x.id]).length;
    const core = s.units.filter((u) => u.core).flatMap((u) => sylTopics(s.code, u)), coreDone = core.filter((x) => S.ticks[x.id]).length;
    const open = ui.sylOpen === s.code, rag = S.rag[s.code] || '';
    const inner = open ? `<div class="pad"><p class="small">${inline(s.ref)}</p>
      <div class="row small"><span class="muted">How well can you explain it?</span>${['red', 'amber', 'green'].map((c) => `<button class="chip rag ${c}" data-act="rag" data-code="${s.code}" data-v="${c}" aria-pressed="${rag === c}">${c}</button>`).join('')}</div></div>
      ${s.units.map((u) => `<div class="blk"><div class="blk-h"><b>Unit ${u.n}: ${esc(u.name)}</b> ${u.core ? '<span class="tag" style="--c:var(--cobalt)">Core</span>' : '<span class="tag">Depth</span>'}</div>
        ${u.use ? `<p class="small muted" style="margin:4px 14px 6px">${inline(u.use)}</p>` : ''}${topicList(sylTopics(s.code, u), sylKey(s.code, u.n), sylMeta)}</div>`).join('')}` : '';
    return `<details class="subj" data-syl="${s.code}"${open ? ' open' : ''}><summary><div class="spread"><b>${s.code} ${esc(s.name)}</b><span class="small muted">${done}/${all.length}</span></div>
      <div class="bar" style="margin-top:8px"><i style="width:${all.length ? done / all.length * 100 : 0}%"></i></div>
      <div class="small muted" style="margin-top:6px">Core ${coreDone}/${core.length}${rag ? ` · <span class="rag-dot ${rag}"></span>${rag}` : ''}</div></summary>${inner}</details>`;
  }).join('');
  const allT = SYLLABUS.flatMap((t) => t.subjects.flatMap((s) => s.units.flatMap((u) => sylTopics(s.code, u)))), allDone = allT.filter((x) => S.ticks[x.id]).length;
  return `<section><div class="card"><div class="spread"><h3>Complete syllabus</h3><b>${allDone} / ${allT.length}</b></div>
      <p class="small muted" style="margin:6px 0 10px">Core units = months 1–4. Depth units = months 5–8. A topic is done when you can explain it without notes and have used it once.</p>
      <button class="btn" data-act="edit">${ui.edit ? 'Done editing' : 'Edit topics'}</button></div></section>
    <section><div class="chips">${chips}</div></section>
    <section><p class="small muted" style="margin:0 4px 10px">${esc(tab.intro)}</p><div class="list">${subs}</div></section>`;
};

// ================= REVISE =================
const PY_KW = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
const PY_FN = new Set('print len range abs sum min max sorted list dict set tuple str int float enumerate zip map filter isinstance super open next iter reversed any all round'.split(' '));
function pyHighlight(code) {
  const re = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|[rbfu]?"(?:\\.|[^"\\\n])*"|[rbfu]?'(?:\\.|[^'\\\n])*')|(@[A-Za-z_][\w.]*)|\b(\d+(?:\.\d+)?(?:e-?\d+)?)\b|\b([A-Za-z_]\w*)\b/g;
  let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index)); last = re.lastIndex;
    const [t, com, str, dec, num, word] = m;
    if (com) out += `<span class="py-c">${esc(t)}</span>`;
    else if (str) out += `<span class="py-s">${esc(t)}</span>`;
    else if (dec) out += `<span class="py-d">${esc(t)}</span>`;
    else if (num) out += `<span class="py-n">${esc(t)}</span>`;
    else if (PY_KW.has(word)) out += `<span class="py-k">${esc(t)}</span>`;
    else if (PY_FN.has(word) || /^(self|cls)$/.test(word)) out += `<span class="py-b">${esc(t)}</span>`;
    else out += esc(t);
  }
  return out + esc(code.slice(last));
}
const pyBlock = (code) => `<div class="pyblock"><div class="py-h"><span>Python</span><button class="btn mini" data-act="copy" data-text="${esc(code)}">Copy</button></div><pre class="code">${pyHighlight(code)}</pre></div>`;
function scopeTopics() {
  const ids = new Set(), now = new Date();
  if (ui.scope === 'studied' || ui.scope === 'week') {
    const from = ui.scope === 'week' ? key(addDays(now, -7)) : '0';
    Object.entries(S.ticks).forEach(([id, d]) => { if (!id.startsWith('syl.') && !id.startsWith('doc:') && d >= from) ids.add(id); });
  }
  if (ui.scope === 'week') project(S, now, 7, now).forEach((day) => day.slots.forEach((s) => s.blk && s.blk.topics.forEach((x) => ids.add(x.id))));
  if (ui.scope === 'all') Object.keys(PACKS.topics).forEach((id) => ids.add(id));
  return [...ids].filter((id) => PACKS.topics[id] || ui.scope === 'studied');
}
function deck(kind) {
  const out = [];
  scopeTopics().forEach((id) => {
    const p = PACKS.topics[id]; if (!p) return;
    const name = topicById(id)?.name || id;
    (kind === 'cards' ? p.cards : p.qa || []).forEach((c, i) => out.push({ ck: `${kind === 'cards' ? 'c' : 'q'}:${id}:${i}`, topic: name, track: id.split('.')[0], q: c.q, a: c.a, code: c.code || '' }));
  });
  if (kind === 'cards') S.log.filter((e) => e.note && STUDY.includes(e.track)).forEach((e) => out.push({ ck: `n:${e.id}`, topic: 'Your note', track: e.track, q: 'Explain: ' + entryTitle(e), a: e.note }));
  return out;
}
function pickCard(list) {
  const due = list.filter((c) => isDue(S, c.ck));
  const pool = due.length ? due : [];
  pool.sort((a, b) => ((S.cards[a.ck]?.box || 0) - (S.cards[b.ck]?.box || 0)) || (Math.random() - 0.5));
  return pool[0] || null;
}
const viewSwitch = () => `<div class="seg" style="margin-bottom:12px"><button data-act="revList" data-v="0" aria-pressed="${!ui.revList}">One at a time</button><button data-act="revList" data-v="1" aria-pressed="${ui.revList}">See all as a list</button></div>`;
VIEWS.revise = () => {
  const modes = [['study', 'Study'], ['cards', 'Flashcards'], ['qa', 'Q&A'], ['notes', 'My notes']].map(([v, l]) => `<button data-act="revMode" data-v="${v}" aria-pressed="${ui.rev === v}">${l}</button>`).join('');
  const scopes = [['week', 'This week'], ['studied', 'Everything I studied'], ['all', 'All packs']].map(([v, l]) => `<button class="chip" data-act="scope" data-v="${v}" aria-pressed="${ui.scope === v}">${l}</button>`).join('');
  const packLine = PACKS.list.length ? `${PACKS.list.length} revision pack${PACKS.list.length > 1 ? 's' : ''} · latest: ${esc(PACKS.list[PACKS.list.length - 1].title)}` : 'No revision packs yet. They load when you are online.';
  let body = '';
  if (ui.rev === 'study') {
    const ids = scopeTopics().filter((id) => PACKS.topics[id]);
    body = ids.length ? ids.map((id) => {
      const p = PACKS.topics[id], tp = topicById(id), fixes = PACKS.fixes.filter((f) => f.topic === id);
      return `<details class="subj rev"><summary><div>${tagOf(id.split('.')[0])} <span class="small muted">${esc(tp?.subject || '')}</span></div><b>${esc(tp?.name || id)}</b>${S.ticks[id] ? ' <span class="ok">✓</span>' : ''}</summary><div class="pad">
        ${fixes.map((f) => `<div class="fix"><b>Correction to your note:</b> ${esc(f.fix)}</div>`).join('')}
        <h4>Key facts</h4><ul class="md-ul">${p.facts.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>
        <h4>Revision points</h4><ul class="md-ul">${p.points.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>
        ${p.code ? `<h4>Code</h4>${pyBlock(p.code)}` : ''}
        <p class="small muted">${p.cards.length} flashcards · ${(p.qa || []).length} interview questions</p></div></details>`;
    }).join('') : `<p class="hint">Nothing here yet for this filter. Packs cover topics you've studied or are about to study; try "All packs".</p>`;
  } else if ((ui.rev === 'cards' || ui.rev === 'qa') && ui.revList) {
    const list = deck(ui.rev), groups = [];
    list.forEach((c) => { let g = groups[groups.length - 1]; if (!g || g.topic !== c.topic) groups.push((g = { topic: c.topic, track: c.track, items: [] })); g.items.push(c); });
    let n = 0;
    body = viewSwitch() + (!list.length ? `<p class="hint">No ${ui.rev === 'qa' ? 'questions' : 'cards'} for this filter yet. Try "All packs".</p>`
      : `<p class="small muted" style="margin:0 4px 10px">${list.length} ${ui.rev === 'qa' ? 'questions' : 'cards'}. Tap one to see the answer.</p>` + groups.map((g) => `<div class="card qgroup"><div class="row">${tagOf(g.track)}<b class="small">${esc(g.topic)}</b></div>
        <ol class="qlist">${g.items.map((c) => `<li value="${++n}"><details><summary>${inline(c.q)}</summary><div class="note">${inline(c.a)}</div>${c.code ? pyBlock(c.code) : ''}</details></li>`).join('')}</ol></div>`).join(''));
  } else if (ui.rev === 'cards' || ui.rev === 'qa') {
    const list = deck(ui.rev), dueN = list.filter((c) => isDue(S, c.ck)).length;
    if (!ui.card || !list.find((c) => c.ck === ui.card)) { const c = ui.practice ? list[Math.floor(Math.random() * list.length)] : pickCard(list); ui.card = c?.ck || null; ui.flip = false; }
    const c = list.find((x) => x.ck === ui.card);
    body = viewSwitch() + (!list.length ? `<p class="hint">No ${ui.rev === 'qa' ? 'questions' : 'cards'} for this filter yet. Try "All packs".</p>`
      : !c ? `<div class="card won"><div class="big">0 due</div><h3>All caught up.</h3><p class="muted small">${list.length} in this deck. Cards come back on a schedule: 1, 2, 4, 8 and 16 days.</p><button class="btn" data-act="practice">Practise anyway</button></div>`
      : `<div class="card flash"><div><div class="row">${tagOf(c.track)}<span class="small muted">${esc(c.topic)}</span></div>
          <p class="muted small" style="margin:14px 0 6px">${ui.rev === 'qa' ? 'Answer out loud, then check:' : 'Recall, then flip:'}</p><h2>${inline(c.q)}</h2></div>
          ${ui.flip ? `<div class="note">${inline(c.a)}</div>${c.code ? pyBlock(c.code) : ''}<div class="row"><button class="btn primary" data-act="grade" data-v="1" style="flex:1">I knew it</button><button class="btn" data-act="grade" data-v="0" style="flex:1">Not yet</button></div>`
          : `<button class="btn primary block" data-act="flip">Show answer</button>`}</div>
        <p class="small muted" style="margin:8px 4px">${dueN} due · ${list.length} in deck</p>`);
  } else {
    const txt = notesExport(S, 7);
    const fixes = PACKS.fixes;
    body = `<div class="card stack"><h3>Get this week's notes checked</h3><p class="small muted" style="margin:0">Copy, paste into Claude and ask for a check. Corrections come back inside the next revision pack.</p>
        ${txt ? `<textarea readonly id="exportTxt" style="min-height:140px">${esc(txt)}</textarea><button class="btn primary" data-act="exportNotes">Copy notes</button>` : '<p class="hint">No notes this week yet.</p>'}</div>
      ${fixes.length ? `<section><div class="label">Corrections from Claude</div><div class="list">${fixes.map((f) => `<div class="card"><span class="small muted">${esc(f.pack || '')} · ${esc(topicById(f.topic)?.name || f.topic)}</span><p style="margin:6px 0 0">${esc(f.fix)}</p></div>`).join('')}</div></section>` : ''}
      <section><div class="label">All my notes</div><div class="list">${[...S.log].reverse().filter((e) => e.note).map((e) => `<div class="card"><div class="spread">${tagOf(e.track)}<span class="small muted">${esc(fmt(parse(e.date)))}</span></div>
        <b style="display:block;margin:8px 0 4px">${esc(entryTitle(e))}</b>
        ${ui.editNote === e.id ? `<textarea data-id="${e.id}" id="noteEdit">${esc(e.note)}</textarea><button class="btn" style="margin-top:8px" data-act="noteSave" data-id="${e.id}">Save</button>`
          : `<div class="note">${esc(e.note)}</div><button class="btn" style="margin-top:8px" data-act="noteOpen" data-id="${e.id}">Edit</button>`}</div>`).join('') || '<p class="hint">Your 5-line notes from each session appear here.</p>'}</div></section>`;
  }
  return `<section><div class="seg">${modes}</div></section>${ui.rev !== 'notes' ? `<section><div class="chips">${scopes}</div></section>` : ''}
    <section>${body}</section><p class="small muted" style="margin:16px 4px 0">${packLine}</p>`;
};

// ================= MORE hub =================
VIEWS.more = () => {
  const items = [
    ['history', 'History', 'Each day: planned, done, left, done later'], ['timetable', 'Timetable', 'Sessions per day, times, weekly rotation'], ['alarms', 'Alarms', 'Ring in the app, or add to iPhone Calendar'],
    ['syllabus', 'Syllabus', 'All 5 units, every topic, Core vs depth'], ['guide', 'Study guide', 'How to study, routine, platforms'],
    ['projects', 'Projects', 'Projects 1–6, features, how to present'], ['interview', 'Interview prep', 'Question banks, STAR stories, HR'],
    ['jobs', 'Job search', 'Application tracker, weekly target'], ['timeline', 'Timeline', '8 months, week by week, checkpoints'],
  ];
  return `<section class="hub">${items.map(([h, t, d]) => `<a class="card hub-item" href="#${h}"><b>${t}</b><span class="small muted">${d}</span></a>`).join('')}</section>
    <section><div class="card stack"><h3>Account and backup</h3><p class="small muted" style="margin:0">${esc(SYNC[ui.syncCode]?.[0] || '')}</p><button class="btn" data-act="openSheet">Open account and sync</button></div></section>`;
};

// ================= HISTORY =================
const short = (k) => fmt(parse(k), { day: 'numeric', month: 'short' });
function historyDay(r, today) {
  const isToday = r.k === today, study = r.planned.filter((p) => p.blk);
  let badge;
  if (r.restDay && !r.entries.length) badge = '<span class="tag">Rest day</span>';
  else if (isToday && r.total && r.sameDay < r.total) badge = `<span class="tag" style="--c:var(--pop)">Today · ${r.sameDay}/${r.total}</span>`;
  else if (r.total && r.sameDay === r.total) badge = '<span class="tag" style="--c:var(--done)">All done</span>';
  else if (r.total && !r.entries.length && !r.sameDay && r.extra.length) badge = '<span class="tag" style="--c:var(--theory)">Other work</span>';
  else if (r.total && !r.entries.length && !r.sameDay) badge = '<span class="tag" style="--c:var(--alert)">Missed</span>';
  else if (r.total) badge = `<span class="tag" style="--c:var(--theory)">${r.sameDay}/${r.total} done</span>`;
  else badge = r.entries.length ? '<span class="tag" style="--c:var(--build)">Done</span>' : '';
  const dn = dayNum(S, r.d);
  const mark = (x) => x.done === r.k ? '<span class="hx ok">✓</span>'
    : x.done ? `<span class="hx late">✓</span>` : '<span class="hx open">○</span>';
  const note = (x) => x.done === r.k ? '' : x.done ? `<span class="meta">done later, ${esc(short(x.done))}</span>` : `<span class="meta">still to do${isToday ? '' : ', it moved forward'}</span>`;
  const plan = r.planned.map((p) => {
    if (!p.blk) {
      const label = p.track === 'flex' ? (p.entry ? 'Rested ✓' : 'Flex day') : p.track === 'review' ? (p.entry ? 'Review done ✓' : 'Weekly review, not done') : 'Nothing left in this track';
      return `<div class="hrow">${tagOf(p.track)} <span class="small${p.entry ? '' : ' muted'}">${label}</span></div>`;
    }
    return `<div class="hrow">${tagOf(p.track)} <b class="small">${esc(p.blk.subject)}</b> <span class="small muted">session ${p.blk.idx + 1}</span>
      <ul class="hlist">${p.topics.map((x) => `<li>${mark(x)}<span>${esc(x.name)}${note(x)}</span></li>`).join('')}</ul></div>`;
  }).join('');
  const extra = r.extra.length ? `<div class="hrow"><span class="small"><b>Also done this day</b> (not planned for it)</span>
    <ul class="hlist">${r.extra.map((x) => `<li><span class="hx ok">✓</span><span>${esc(x.name)}<span class="meta">${esc(TRACKS[x.track].name)}, session ${x.block + 1}</span></span></li>`).join('')}</ul></div>` : '';
  const notes = r.entries.filter((e) => e.note).map((e) => `<div class="note">${tagOf(e.track)} ${esc(e.note)}</div>`).join('');
  return `<div class="day${isToday ? ' is-today' : ''}"><div class="day-h"><span>${esc(fmt(r.d))}${dn >= 1 ? ` · Day ${dn}` : ''}</span>${badge}</div>
    ${study.length || r.planned.length ? `<div class="small muted" style="margin:2px 0 4px">Planned</div>${plan}` : ''}${extra}${notes}</div>`;
}
VIEWS.history = () => {
  const today = key(new Date());
  if (today < S.start) return `<section><div class="card"><p class="muted" style="margin:0">History starts on ${esc(fmt(parse(S.start)))}.</p></div></section>`;
  const days = [];
  for (let d = parse(today); key(d) >= S.start && days.length < 400; d = addDays(d, -1)) days.push(dayReport(S, key(d)));
  const past = days.filter((r) => r.k < today && r.total);
  const full = past.filter((r) => r.sameDay === r.total).length, missed = past.filter((r) => !r.entries.length && !r.sameDay).length;
  const tot = days.reduce((n, r) => n + r.total, 0), same = days.reduce((n, r) => n + r.sameDay, 0), later = days.reduce((n, r) => n + r.later, 0), open = days.filter((r) => r.k < today).reduce((n, r) => n + r.open, 0);
  return `<section><div class="stats">
      <div class="stat"><b>${same}/${tot}</b><span>topics on the day</span></div>
      <div class="stat"><b>${later}</b><span>done later</span></div>
      <div class="stat"><b>${open}</b><span>moved forward</span></div></div>
    <p class="small muted" style="margin:10px 4px 0">${past.length ? `${full} of ${past.length} past study days fully done${missed ? `, ${missed} missed` : ''}. ` : ''}<span class="hx ok">✓</span> done that day · <span class="hx late">✓</span> done later · <span class="hx open">○</span> still to do. Nothing is ever lost: unfinished topics move to your next session.</p></section>
    <section class="list">${days.map((r) => historyDay(r, today)).join('')}</section>`;
};

// ================= DOC pages: collapsible sections, no sideways scrolling =================
function splitDoc(md) {
  const top = { intro: [], secs: [] }; let cur = null, sub = null;
  for (const l of md.split('\n')) {
    if (/^# /.test(l)) continue;
    if (/^## /.test(l)) { cur = { title: l.slice(3).trim(), intro: [], subs: [] }; top.secs.push(cur); sub = null; continue; }
    if (/^### /.test(l) && cur) { sub = { title: l.slice(4).trim(), lines: [] }; cur.subs.push(sub); continue; }
    (sub ? sub.lines : cur ? cur.intro : top.intro).push(l);
  }
  return top;
}
const docTickId = (docKey, h2, text) => `doc:${docKey}:${hash(h2 + '|' + text)}`;
const tickIdsOf = (lines, docKey, h2) => lines.filter((l) => l.startsWith('- ')).map((l) => docTickId(docKey, h2, l.slice(2)));
const progPill = (ids) => { if (!ids.length) return ''; const n = ids.filter((i) => S.ticks[i]).length; return `<span class="sec-prog${n === ids.length ? ' all' : ''}">${n}/${ids.length}</span>`; };
function docSections(docKey, tickable, secs) {
  const canTick = (h2) => tickable && !/^(How hiring works|Overview)/.test(h2);
  const body = (lines, h2) => mdRender(lines.join('\n'), docKey, canTick(h2), h2).html;
  return secs.map((s) => {
    const sid = `${docKey}|${s.title}`, open = ui.open.has(sid);
    const ids = canTick(s.title) ? [...tickIdsOf(s.intro, docKey, s.title), ...s.subs.flatMap((u) => tickIdsOf(u.lines, docKey, s.title))] : [];
    let inner = '';
    if (open) {
      const intro = s.intro.some((l) => l.trim()) ? `<div class="md">${body(s.intro, s.title)}</div>` : '';
      const subs = s.subs.map((u) => {
        const uid = `${sid}|${u.title}`, uo = ui.open.has(uid) || s.subs.length === 1;
        return `<details class="dsub" data-sec="${esc(uid)}"${uo ? ' open' : ''}><summary><span>${inline(u.title)}</span>${progPill(canTick(s.title) ? tickIdsOf(u.lines, docKey, s.title) : [])}</summary>${uo ? `<div class="md">${body(u.lines, s.title)}</div>` : ''}</details>`;
      }).join('');
      inner = `<div class="dsec-body">${intro}${subs}</div>`;
    }
    return `<details class="dsec" data-sec="${esc(sid)}"${open ? ' open' : ''}><summary><span class="dsec-t">${inline(s.title)}</span>${progPill(ids)}<span class="chev">›</span></summary>${inner}</details>`;
  }).join('');
}
function docPage(docKey, tickable) {
  const D = splitDoc(DOCS[docKey]);
  const intro = D.intro.some((l) => l.trim()) ? `<article class="md card" style="margin-bottom:12px">${mdRender(D.intro.join('\n'), docKey, false).html}</article>` : '';
  const anyOpen = D.secs.some((s) => ui.open.has(`${docKey}|${s.title}`));
  return `<section><div class="spread" style="margin:0 4px 10px"><span class="small muted">${D.secs.length} sections. Tap one to open it.${tickable ? ' Tick items as you finish them.' : ''}</span>
      ${anyOpen ? `<button class="btn mini-l" data-act="closeAll" data-doc="${docKey}">Close all</button>` : ''}</div>
    ${intro}<div class="dsecs">${docSections(docKey, tickable, D.secs)}</div></section>`;
}
VIEWS.guide = () => docPage('guide', false);
VIEWS.interview = () => docPage('interview', true);
VIEWS.timeline = () => docPage('timeline', true);

// ================= PROJECTS: a hub, and a page per project =================
let PROJ = null;
const cap = (x) => x ? x[0].toUpperCase() + x.slice(1) : x;
const fmtY = (k) => { const d = parse(k); return fmt(d, d.getFullYear() === new Date().getFullYear() ? undefined : { day: 'numeric', month: 'short', year: 'numeric' }); };
function projects() {
  if (PROJ) return PROJ;
  const D = splitDoc(DOCS.projects);
  const ov = D.secs.find((s) => s.title === 'Overview');
  const rows = ov.intro.filter((l) => /^\| \d/.test(l)).map((l) => l.slice(1, -1).split(' | ').map((c) => c.trim()));
  const rules = ov.intro.filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, ''));
  const list = D.secs.filter((s) => /^Project \d/.test(s.title)).map((s) => {
    const n = +s.title.match(/^Project (\d)/)[1], all = s.intro.concat(...s.subs.map((u) => u.lines));
    const field = (lab) => (all.find((x) => x.startsWith(`**${lab}:**`)) || '').replace(`**${lab}:**`, '').trim();
    const sub = (t) => s.subs.find((u) => u.title === t)?.lines || [];
    const row = rows.find((r) => r[0] === String(n)) || [];
    return {
      n, h2: s.title, name: s.title.replace(/^Project \d: /, '').replace(/ \(.*\)$/, ''), stretch: /stretch/i.test(s.title),
      goal: cap(field('Goal')), proves: cap(field('What it proves')), tech: field('Tech'), hooks: field('Interview hooks'),
      covers: row[3] || '', when: row[4] || '',
      features: sub('Features').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)),
      milestones: sub('Build steps').filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. /, '')),
      blocks: PLAN.build.map((b, i) => (b.s === `Project ${n}` ? i : -1)).filter((i) => i >= 0),
    };
  });
  const mini = D.secs.find((s) => /^Mini projects/.test(s.title));
  const miniRows = (mini?.intro || []).filter((l) => l.startsWith('| ') && !/^\| (Subject|---)/.test(l)).map((l) => l.slice(1, -1).split(' | ').map((c) => c.trim()));
  const present = D.secs.find((s) => /^How to present/.test(s.title));
  return (PROJ = { list, rules, miniRows, miniTitle: mini?.title, present });
}
const SHIP = ['Public GitHub repo', 'README with an architecture diagram', 'Tests', 'CI on every push (GitHub Actions)', 'One measured number (accuracy, latency, cost or recall)', 'Live demo or a 2-minute video', 'LinkedIn post about one decision or problem'];
function projStats(p) {
  const ids = p.blocks.flatMap((b) => topicsOf('build', b).map((x) => x.id));
  const done = ids.filter((i) => S.ticks[i]).length;
  const next = p.blocks.find((b) => !topicsOf('build', b).every((x) => S.ticks[x.id]));
  const when = next != null ? forecast(S).when.build[next] : null;
  const ship = SHIP.filter((_, i) => S.ticks[`proj:${p.n}:ship:${i}`]).length;
  const status = done === ids.length && ids.length ? (ship === SHIP.length ? 'Shipped' : 'Built, ship it') : done ? 'In progress' : 'Not started';
  return { ids, done, total: ids.length, next, when, ship, status };
}
const statusTag = (st) => `<span class="tag" style="--c:${st === 'Shipped' ? 'var(--done)' : st === 'In progress' || st === 'Built, ship it' ? 'var(--pop)' : 'var(--mute)'}">${st}</span>`;
VIEWS.projects = () => {
  const P = projects();
  const cards = P.list.map((p) => {
    const st = projStats(p), pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    return `<a class="card proj-card" href="#project-${p.n}">
      <div class="spread"><span class="proj-n">Project ${p.n}</span><span class="row">${p.stretch ? '<span class="tag">Stretch</span>' : '<span class="tag" style="--c:var(--build)">Core</span>'}${statusTag(st.status)}</span></div>
      <h3>${esc(p.name)}</h3><p class="small muted" style="margin:4px 0 10px">${esc(p.proves)}</p>
      <div class="bar" style="--c:var(--build)"><i style="width:${pct}%"></i></div>
      <div class="spread small" style="margin-top:8px"><span>${st.done}/${st.total} build steps${p.when ? ` · ${esc(p.when)}` : ''}</span><span class="muted">${st.when ? 'Next: ' + esc(fmtY(st.when)) : st.next == null && st.total ? 'All steps done' : ''}</span></div></a>`;
  }).join('');
  const miniIds = P.miniRows.map((r) => docTickId('projects', P.miniTitle, r[0]));
  const mini = `<details class="dsec" data-sec="proj|mini"${ui.open.has('proj|mini') ? ' open' : ''}><summary><span class="dsec-t">Mini projects (1–3 days each)</span>${progPill(miniIds)}<span class="chev">›</span></summary>
    ${ui.open.has('proj|mini') ? `<div class="dsec-body"><p class="small muted" style="margin:0 0 8px">Do one at the end of each syllabus subject. No polished README needed.</p><ul class="checklist">${P.miniRows.map((r, i) => {
      const id = miniIds[i], on = !!S.ticks[id];
      return `<li><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${esc(id)}" aria-label="Done">${on ? '✓' : ''}</button><span><b class="small">${inline(r[0])}</b><span class="meta">${inline(r[1])}</span></span></li>`;
    }).join('')}</ul></div>` : ''}</details>`;
  const rules = `<details class="dsec" data-sec="proj|rules"${ui.open.has('proj|rules') ? ' open' : ''}><summary><span class="dsec-t">Rules for every project</span><span class="chev">›</span></summary>
    ${ui.open.has('proj|rules') ? `<div class="dsec-body md"><ol class="md-ol">${P.rules.map((r) => `<li>${inline(r)}</li>`).join('')}</ol></div>` : ''}</details>`;
  return `<section><div class="card" style="margin-bottom:12px"><p class="small" style="margin:0">Your <b>Build</b> sessions in the schedule work through these projects in order. Tick steps in Today, or here on each project's page. Both stay in sync.</p></div>
    <div class="list">${cards}</div></section>
    <section><div class="dsecs">${rules}${mini}${P.present ? docSections('projects', false, [P.present]) : ''}</div></section>`;
};
VIEWS.project = () => {
  const P = projects(), p = P.list.find((x) => x.n === ui.projN);
  if (!p) return '<p class="hint">Project not found.</p>';
  const st = projStats(p), tab = ui.ptab || 'steps';
  const tabs = [['steps', 'Steps'], ['features', 'Features'], ['about', 'About'], ['present', 'Interview']].map(([v, l]) => `<button data-act="ptab" data-v="${v}" aria-pressed="${tab === v}">${l}</button>`).join('');
  const featIds = p.features.map((f) => docTickId('projects', p.h2, f));
  let body = '';
  if (tab === 'steps') {
    const sessions = p.blocks.map((b, k) => {
      const blk = block('build', b), done = blk.topics.every((x) => S.ticks[x.id]), isNext = b === st.next, w = forecast(S).when.build[b];
      const label = done ? '<span class="ok">Done ✓</span>' : isNext ? `<span class="tag" style="--c:var(--pop)">Next up${w ? ' · ' + esc(fmtY(w)) : ''}</span>` : w ? `<span class="small muted">${esc(fmtY(w))}</span>` : '';
      return `<div class="card step${isNext ? ' is-next' : ''}${done ? ' is-done' : ''}"><div class="spread"><b class="small">Step ${k + 1} of ${p.blocks.length}</b>${label}</div>${topicList(blk.topics, `build.${b}`)}</div>`;
    }).join('');
    const shipIds = SHIP.map((_, i) => `proj:${p.n}:ship:${i}`);
    body = `${p.milestones.length ? `<div class="card"><h3 style="margin:0 0 6px">Milestones</h3><ol class="md-ol small" style="margin:0">${p.milestones.map((m) => `<li>${inline(m)}</li>`).join('')}</ol></div>` : ''}
      <div class="label" style="margin-top:14px">Build sessions (each is one 2-hour Build session)</div><div class="list">${sessions}</div>
      <div class="card" style="margin-top:12px"><div class="spread"><h3 style="margin:0">Ship checklist</h3>${progPill(shipIds)}</div><p class="small muted" style="margin:4px 0 0">A project counts once it's public and someone can try it.</p>
        <ul class="checklist">${SHIP.map((s, i) => { const id = shipIds[i], on = !!S.ticks[id]; return `<li><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${id}" aria-label="Done">${on ? '✓' : ''}</button><span class="${on ? 'struck' : ''}">${esc(s)}</span></li>`; }).join('')}</ul></div>`;
  } else if (tab === 'features') {
    body = p.features.length ? `<div class="card"><div class="spread"><h3 style="margin:0">Features</h3>${progPill(featIds)}</div><p class="small muted" style="margin:4px 0 0">Build the MVP ones first. Tick a feature when it works in the demo.</p>
      <ul class="checklist">${p.features.map((f, i) => {
        const id = featIds[i], on = !!S.ticks[id], m = f.match(/^(MVP|Stretch):\s*/i), kind = m ? m[1] : '';
        return `<li><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${esc(id)}" aria-label="Done">${on ? '✓' : ''}</button><span>${kind ? `<span class="tag" style="--c:${/mvp/i.test(kind) ? 'var(--alert)' : 'var(--mute)'}">${esc(kind)}</span> ` : ''}<span class="${on ? 'struck' : ''}">${inline(cap(m ? f.slice(m[0].length) : f))}</span></span></li>`;
      }).join('')}</ul></div>` : '<p class="hint">No feature list for this project yet.</p>';
  } else if (tab === 'about') {
    body = `<div class="card md">${p.goal ? `<h4>Goal</h4><p>${inline(p.goal)}</p>` : ''}${p.proves ? `<h4>What it proves</h4><p>${inline(p.proves)}</p>` : ''}
      ${p.covers ? `<h4>Syllabus subjects it covers</h4><p>${inline(p.covers)}</p>` : ''}${p.when ? `<h4>When</h4><p>${inline(p.when)}</p>` : ''}
      ${p.tech ? `<h4>Tech</h4><div class="chips wrap">${p.tech.replace(/\.$/, '').split(/,\s+(?![^()]*\))/).map((t) => `<span class="chip static">${inline(cap(t.trim()))}</span>`).join('')}</div>` : ''}</div>`;
  } else {
    const hooks = p.hooks.replace(/\.$/, '').split(/,\s+(?![^()]*\))/).map((h) => h.trim()).filter(Boolean);
    const ids = hooks.map((_, i) => `proj:${p.n}:hook:${i}`);
    body = `<div class="card"><div class="spread"><h3 style="margin:0">Be ready to explain</h3>${progPill(ids)}</div><p class="small muted" style="margin:4px 0 0">Interviewers ask about these. Tick one when you can explain it out loud in under 2 minutes.</p>
      <ul class="checklist">${hooks.map((h, i) => { const id = ids[i], on = !!S.ticks[id]; return `<li><button class="tk${on ? ' on' : ''}" data-act="tick" data-id="${id}" aria-label="Done">${on ? '✓' : ''}</button><span>${inline(h[0].toUpperCase() + h.slice(1))}</span></li>`; }).join('')}</ul></div>
      <div class="list" style="margin-top:12px"><a class="card spread linkcard" href="#interview"><span><b>Project deep dives</b><br><span class="small muted">Interview prep: 3-minute walkthrough and questions for every project</span></span><span>›</span></a>
      <a class="card spread linkcard" href="#projects"><span><b>How to present projects</b><br><span class="small muted">README template, resume bullets, demo</span></span><span>›</span></a></div>`;
  }
  return `<section><div class="hero"><div class="row"><span class="tag">Project ${p.n}</span><span class="tag">${p.stretch ? 'Stretch' : 'Core'}</span>${p.when ? `<span class="tag">${esc(p.when)}</span>` : ''}</div>
      <h2>${esc(p.name)}</h2><p class="sub">${st.done}/${st.total} build steps · ${st.status}</p>
      <div class="bar" style="--c:#fff;background:#ffffff30"><i style="width:${st.total ? st.done / st.total * 100 : 0}%"></i></div></div></section>
    <section><div class="seg">${tabs}</div></section><section>${body}</section>`;
};


// ================= JOBS =================
const STATUSES = ['Wishlist', 'Applied', 'Online test', 'Interview', 'Offer', 'Rejected'];
function jobsThisWeek() {
  const mon = key(addDays(new Date(), -((new Date().getDay() + 6) % 7)));
  return S.jobs.filter((j) => j.applied && j.applied >= mon).length;
}
VIEWS.jobs = () => {
  const n = jobsThisWeek();
  const chips = ['all', ...STATUSES].map((s) => `<button class="chip" data-act="jobFilter" data-v="${s}" aria-pressed="${ui.jobFilter === s}">${s === 'all' ? 'All' : s} ${s === 'all' ? S.jobs.length : S.jobs.filter((j) => j.status === s).length}</button>`).join('');
  const list = S.jobs.filter((j) => ui.jobFilter === 'all' || j.status === ui.jobFilter).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const form = (j) => `<form class="card stack" data-act="jobForm" data-id="${esc(j.id || '')}">
      <input type="text" name="company" placeholder="Company" value="${esc(j.company || '')}" required>
      <input type="text" name="role" placeholder="Role" value="${esc(j.role || '')}">
      <input type="text" name="link" placeholder="Job link (https://...)" value="${esc(j.link || '')}">
      <div class="row"><select name="status" style="flex:1">${STATUSES.map((s) => `<option${(j.status || 'Applied') === s ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <select name="source" style="flex:1">${['Referral', 'Portal', 'Campus', 'Direct message', 'Other'].map((s) => `<option${j.source === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="row"><label class="small" style="flex:1">Applied<input type="date" name="applied" value="${esc(j.applied || key(new Date()))}"></label><label class="small" style="flex:1">Follow up<input type="date" name="follow" value="${esc(j.follow || '')}"></label></div>
      <input type="text" name="next" placeholder="Next step" value="${esc(j.next || '')}">
      <textarea name="notes" placeholder="Notes" style="min-height:70px">${esc(j.notes || '')}</textarea>
      <div class="row"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" data-act="jobCancel">Cancel</button>${j.id ? `<button class="btn" type="button" data-act="jobDel" data-id="${esc(j.id)}">Delete</button>` : ''}</div></form>`;
  const today = key(new Date());
  return `<section><div class="card"><div class="spread"><h3>This week</h3><b>${n} / 10 applications</b></div>
      <div class="bar" style="--c:var(--win);margin:10px 0"><i style="width:${Math.min(100, n * 10)}%"></i></div>
      <p class="small muted" style="margin:0">Your plan: 2 a weekday, 3 on Saturday, a referral message on Mondays. Quality over volume.</p></div></section>
    <section>${ui.jobEdit === 'new' ? form({}) : '<button class="btn primary block" data-act="jobNew">+ Add application</button>'}</section>
    <section><div class="chips">${chips}</div></section>
    <section class="list">${list.map((j) => ui.jobEdit === j.id ? form(j) : `<div class="card job"><div class="spread"><b>${esc(j.company)}</b><span class="tag st-${STATUSES.indexOf(j.status)}">${esc(j.status)}</span></div>
      <div class="small">${esc(j.role || '')}${j.source ? ' · ' + esc(j.source) : ''}${j.applied ? ' · applied ' + esc(fmt(parse(j.applied))) : ''}</div>
      ${j.next ? `<div class="small" style="margin-top:4px">Next: ${esc(j.next)}</div>` : ''}${j.follow ? `<div class="small ${j.follow <= today ? 'due' : 'muted'}">Follow up ${esc(fmt(parse(j.follow)))}${j.follow <= today ? ' · due' : ''}</div>` : ''}
      <div class="row" style="margin-top:8px">${j.link && /^https:\/\//.test(j.link) ? `<a class="btn" href="${esc(j.link)}" target="_blank" rel="noopener" style="display:grid;place-items:center">Open</a>` : ''}<button class="btn" data-act="jobEdit" data-id="${esc(j.id)}">Edit</button></div></div>`).join('') || '<p class="hint">Add your first application. The interview prep and referral template live under More › Interview prep.</p>'}</section>`;
};

// ================= TIMETABLE =================
VIEWS.timetable = () => {
  const rot = S.perDay === 3 ? S.rot3 : S.perDay === 2 ? S.rot2 : S.rot1;
  const opts = (v) => ['dsa', 'theory', 'build', 'flex', 'review', ''].map((t) => `<option value="${t}"${t === (v || '') ? ' selected' : ''}>${t ? TRACKS[t].long : 'Nothing'}</option>`).join('');
  const rows = [1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="tt-row"><b>${DAYS[d]}</b><div class="tt-slots">${[...Array(S.perDay)].map((_, i) =>
    `<select data-act="rot" data-d="${d}" data-i="${i}" style="--c:var(--${rot[d]?.[i] || 'line'})" aria-label="${DAYS[d]} session ${i + 1}">${opts(rot[d]?.[i])}</select>`).join('')}</div></div>`).join('');
  return `<section><div class="label">Sessions a day</div><div class="seg">${[1, 2, 3].map((n) => `<button data-act="perDay" data-n="${n}" aria-pressed="${S.perDay === n}">${n} session${n > 1 ? 's' : ''}</button>`).join('')}</div>
      <p class="small muted" style="margin:8px 4px 0">${S.perDay === 3 ? 'Three sessions is the full original plan: about 6 hours a day.' : S.perDay === 2 ? 'About 4 hours a day.' : 'About 2 hours a day. Small, steady wins.'}</p></section>
    <section><div class="card stack">${[...Array(S.perDay)].map((_, i) => `<div class="spread"><label for="t${i}"><b>Session ${i + 1} starts</b></label><input type="time" id="t${i}" data-act="time" data-i="${i}" value="${S.times[i]}" style="max-width:150px"></div>`).join('')}
      <div class="spread"><label for="dur"><b>Session length</b></label><select id="dur" data-act="dur" style="max-width:150px">${[60, 90, 120, 150].map((m) => `<option value="${m}"${S.dur === m ? ' selected' : ''}>${m / 60} hr${m === 60 ? '' : 's'}</option>`).join('')}</select></div>
      <div class="spread"><label for="start"><b>Day 1 of the plan</b></label><input type="date" id="start" data-act="start" value="${S.start}" style="max-width:170px"></div></div></section>
    <section><div class="label">Weekly timetable</div><div class="tt">${rows}</div>
      <p class="hint" style="margin-top:12px">Changes update your Schedule straight away. If you added sessions to your iPhone Calendar, add them again from Alarms.</p></section>`;
};

// ================= ALARMS =================
let audio = null;
function unlockAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {} }
document.addEventListener('pointerdown', unlockAudio, { once: true });
let beepH = null;
function beep() {
  if (!audio) return;
  const play = () => [0, 0.25, 0.5].forEach((o) => {
    const osc = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + o;
    osc.frequency.value = 880; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    osc.connect(g).connect(audio.destination); osc.start(t0); osc.stop(t0 + 0.2);
  });
  play(); clearInterval(beepH); beepH = setInterval(play, 1500);
}
function ring(text) {
  const now = new Date();
  $('#ringTime').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  $('#ringTxt').textContent = text; $('#ring').hidden = false; beep();
  if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker) {
    navigator.serviceWorker.ready.then((r) => r.showNotification('Study', { body: text, icon: 'icons/icon-192.png', tag: 'study-alarm' })).catch(() => {});
  }
}
$('#ringOk').addEventListener('click', () => { $('#ring').hidden = true; clearInterval(beepH); });
setInterval(() => {
  const now = new Date(), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`, k = key(now);
  let fired = LSget('study-fired', {}); if (fired.day !== k) fired = { day: k, ids: [] };
  for (const a of S.alarms) if (a.on && a.time === hm && a.days.includes(now.getDay()) && !fired.ids.includes(a.id)) { fired.ids.push(a.id); ring(a.label); }
  LSset('study-fired', fired);
}, 15000);
VIEWS.alarms = () => {
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const list = S.alarms.map((a) => `<div class="card"><div class="alarm">
      <input type="time" class="when" data-act="aTime" data-id="${a.id}" value="${a.time}" aria-label="Alarm time">
      <button class="toggle" data-act="aOn" data-id="${a.id}" aria-pressed="${a.on}" aria-label="Alarm on"></button></div>
      <input type="text" data-act="aLabel" data-id="${a.id}" value="${esc(a.label)}" aria-label="Alarm label" style="margin-top:8px">
      <div class="spread" style="margin-top:4px"><div class="days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button data-act="aDay" data-id="${a.id}" data-d="${d}" aria-pressed="${a.days.includes(d)}">${DAYS[d].slice(0, 2)}</button>`).join('')}</div>
      <button class="btn" data-act="aDel" data-id="${a.id}">Delete</button></div></div>`).join('');
  return `<section><div class="card stack"><h3>Study calendar (recommended)</h3>
      <p class="small muted" style="margin:0">Subscribe once and your weekly sessions appear in the iPhone Calendar with alerts 10 minutes before, at the start, and when it's time to write your 5 lines. When subscribing, turn <b>Remove Alerts</b> off.</p>
      <a class="btn primary block" href="webcal://meens-dev.github.io/study-app/calendar/study.ics" style="display:grid;place-items:center">Subscribe to Study calendar</a>
      <p class="small muted" style="margin:0">It shows your weekly pattern (DSA, Theory, Build, Flex, Review at 10:30). Open the app for each day's topics.</p></div></section>
    <section><div class="card stack"><h3>One-off calendar file</h3>
      <p class="small muted" style="margin:0">An iPhone web app can't ring by itself while closed, so these go into your iPhone Calendar, which alerts you on the lock screen. Each session gets an alert 10 minutes before and at the start.</p>
      <label class="row small"><input type="checkbox" id="icsS" checked> Sessions for the next 8 weeks</label>
      <label class="row small"><input type="checkbox" id="icsA" checked> My alarms below (repeating)</label>
      <button class="btn primary block" data-act="ics">Add to iPhone Calendar</button><button class="btn block" data-act="icsDl">Download calendar file instead</button>
      <p class="small muted" style="margin:0">On iPhone a share sheet opens: choose <b>Calendar</b> if you see it; otherwise choose <b>Save to Files</b>, then open the file in the Files app and tap <b>Add All</b>.</p>
      <p class="small muted" style="margin:0">Changed your timetable? Delete the old "Study" events in Calendar, then add again. For loud alarms that ring on silent, the Clock app is still the best.</p></div></section>
    <section><div class="card stack"><h3>While the app is open</h3><p class="small muted" style="margin:0">These alarms also ring in the app with sound, and your session timer rings when it ends.</p>
      <div class="row"><button class="btn" data-act="sound">${audio ? 'Sound on' : 'Turn on sound'}</button>
        ${notif === 'default' ? '<button class="btn" data-act="notif">Allow notifications</button>' : notif === 'granted' ? '<span class="small ok">Notifications allowed</span>' : ''}
        <button class="btn" data-act="test">Test alarm</button></div>
      <p class="small muted" style="margin:0">Your morning reminder at 9:16 comes from the Claude app.</p></div></section>
    <section><div class="spread" style="margin-bottom:8px"><div class="label" style="margin:0 4px">My alarms</div><button class="btn" data-act="aAdd">Add alarm</button></div><div class="list">${list || '<p class="hint">No alarms yet.</p>'}</div></section>`;
};
// iPhone Safari blocks opening calendar data directly, so the calendar file goes
// through the share sheet (Calendar, or Save to Files and open it from Files).
async function exportICS(download) {
  const ics = makeICS(S, { sessions: $('#icsS')?.checked ?? true, alarms: $('#icsA')?.checked ?? true, weeks: 8 });
  const file = new File([ics], 'study-sessions.ics', { type: 'text/calendar' });
  if (!download && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Study sessions' }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = 'study-sessions.ics';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('Calendar file saved. Open it from Downloads or Files and tap Add All.');
}

// ================= account sheet =================
let pendingImport = null;
function renderSheet() {
  const b = $('#sheetBody'), u = store.currentUser();
  const backup = `<div class="stack" style="margin-top:18px"><div class="label">Backup</div><button class="btn" data-act="backup">Download a backup</button>
    <label class="btn" style="display:grid;place-items:center">Restore from a backup<input type="file" accept="application/json,.json" id="restore" hidden></label>
    ${ui.importArmed ? '<button class="btn primary" data-act="restoreYes">Replace everything on this phone</button>' : ''}</div>`;
  if (!store.syncAvailable()) b.innerHTML = `<p class="muted">Sync isn't set up yet, so everything is saved on this phone only. Follow step 2 in the README to connect your free Firebase project. Your progress uploads when you first sign in.</p>${backup}`;
  else if (!u) b.innerHTML = `<form id="authForm" class="stack"><p class="muted small" style="margin:0">Sign in to back up your progress and use it on your laptop too. Works offline and syncs when you're back online.</p>
      <input type="email" id="em" autocomplete="email" placeholder="Email" required><input type="password" id="pw" autocomplete="current-password" placeholder="Password (6+ characters)" required minlength="6">
      <button class="btn primary" type="submit">Sign in</button><button class="btn" type="button" data-act="signup">Create account</button><button class="btn" type="button" data-act="reset">Forgot password</button>
      <p class="small" id="authMsg" style="margin:0" role="status"></p></form>${backup}`;
  else b.innerHTML = `<div class="card stack"><b>${esc(u.email)}</b><div class="small muted">${esc(SYNC[ui.syncCode]?.[0] || '')}${ui.syncCode === 'error' ? ': ' + esc(ui.syncDetail) : ''}</div><button class="btn" data-act="signout">Sign out</button></div>${backup}`;
}
const openSheet = () => { renderSheet(); $('#sheet').hidden = false; };
$('#syncBtn').addEventListener('click', openSheet);
$('#sheetClose').addEventListener('click', () => { $('#sheet').hidden = true; ui.importArmed = false; });
function friendly(e) {
  const c = e?.code || '';
  if (/invalid-credential|wrong-password|user-not-found/.test(c)) return 'Email or password is wrong.';
  if (c.includes('email-already-in-use')) return 'That email already has an account. Sign in instead.';
  if (c.includes('weak-password')) return 'Use at least 6 characters.';
  if (c.includes('network')) return 'No internet right now. Try again when online.';
  return e?.message || 'Something went wrong.';
}
$('#sheet').addEventListener('click', async (ev) => {
  if (ev.target.id === 'sheet') { $('#sheet').hidden = true; return; }
  const a = ev.target.closest('[data-act]')?.dataset.act, msg = (t) => { const m = $('#authMsg'); if (m) m.textContent = t; };
  try {
    if (a === 'signup') await store.signIn($('#em').value.trim(), $('#pw').value, true);
    else if (a === 'reset') { await store.resetPw($('#em').value.trim()); msg('Reset email sent.'); }
    else if (a === 'signout') await store.signOut();
    else if (a === 'backup') { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); l.download = `study-backup-${key(new Date())}.json`; document.body.appendChild(l); l.click(); l.remove(); }
    else if (a === 'restoreYes' && pendingImport) { commit((s) => Object.assign(s, migrate(pendingImport)), 'Backup restored'); ui.importArmed = false; pendingImport = null; renderSheet(); }
  } catch (e) { msg(friendly(e)); }
});
$('#sheet').addEventListener('submit', async (ev) => { ev.preventDefault(); try { await store.signIn($('#em').value.trim(), $('#pw').value, false); } catch (e) { const m = $('#authMsg'); if (m) m.textContent = friendly(e); } });
$('#sheet').addEventListener('change', async (ev) => {
  if (ev.target.id !== 'restore' || !ev.target.files[0]) return;
  try { const d = JSON.parse(await ev.target.files[0].text()); if (!Array.isArray(d.log)) throw 0; pendingImport = d; ui.importArmed = true; renderSheet(); } catch { toast('That file is not a Study backup'); }
});

// ================= events =================
const alarmById = (s, id) => s.alarms.find((a) => a.id === id);
function listKeyOf(id) { const p = id.split('.'); return p.slice(0, p[0] === 'syl' ? 3 : 2).join('.'); }
view.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || ['SELECT', 'INPUT', 'TEXTAREA', 'FORM'].includes(el.tagName)) return;
  const d = el.dataset, now = new Date(), k = key(now);
  switch (d.act) {
    case 'startToday': commit((s) => { s.start = k; }, 'Day 1 is today. Go.'); break;
    case 'pick': ui.pick = d.t || null; render(); break;
    case 'extra': ui.extra = true; ui.pick = null; render(); break;
    case 'tick': {
      let n = 0; const on = !S.ticks[d.id], fromSyl = d.id.startsWith('syl.');
      commit((s) => { n = setTick(s, d.id, on, k); });
      if (n) toast(fromSyl ? `Your plan updated too (${n} linked topic${n === 1 ? '' : 's'})` : 'Syllabus updated too');
      break;
    }
    case 'log': {
      const t = d.t, note = ($('#note')?.value || '').trim();
      const c = STUDY.includes(t) ? current(S, t) : null;
      let left = 0;
      commit((s) => {
        let ticked = [], status = d.s;
        if (c?.blk) {
          ticked = c.blk.topics.filter((x) => s.ticks[x.id] === k).map((x) => x.id);
          left = c.blk.topics.filter((x) => !s.ticks[x.id]).length;
          status = left ? 'partly' : 'done';
        }
        s.log.push({ id: uid(), date: k, track: t, block: c ? c.idx : null, status, note, ticked, ts: Date.now() });
      });
      localStorage.removeItem(draftKey()); setT(null); ui.pick = null; ui.extra = false;
      toast(c?.blk ? (left ? `Win logged. ${left} topic${left === 1 ? '' : 's'} moved to your next ${TRACKS[t].name} session.` : `Win logged. ${streak(S, now)}-day streak.`) : 'Logged. Streak kept.');
      break;
    }
    case 'undo': commit((s) => { s.log = s.log.filter((e) => e.id !== d.id); }, 'Removed'); break;
    case 'timer': { const t = getT(); if (!t) setT({ end: Date.now() + S.dur * 60000 }); else if (t.paused != null) setT({ end: Date.now() + t.paused }); else setT({ end: t.end, paused: Math.max(0, t.end - Date.now()) }); tickTimer(); break; }
    case 'timerReset': setT(null); tickTimer(); break;
    case 'sched': ui.sched = d.v; render(); break;
    case 'subj': ui.subj = d.v; ui.edit = false; render(); break;
    case 'edit': ui.edit = !ui.edit; render(); break;
    case 'hide': commit((s) => { s.edits.hidden[d.id] = true; }, 'Topic removed'); break;
    case 'restore': commit((s) => { Object.keys(s.edits.hidden).forEach((id) => { if (id.startsWith(d.key + '.')) delete s.edits.hidden[id]; }); }, 'Restored'); break;
    case 'add': commit((s) => { (s.edits.added[d.key] = s.edits.added[d.key] || []).push({ id: `${d.key}.c${uid()}`, name: 'New topic' }); }, 'Added. Rename it above.'); break;
    case 'mv': {
      const key2 = d.key;
      const cur = [...view.querySelectorAll(`[data-act="rename"]`)].map((i) => i.dataset.id).filter((id) => listKeyOf(id) === key2);
      const i = cur.indexOf(d.id), j = i + Number(d.d);
      if (i < 0 || j < 0 || j >= cur.length) break;
      [cur[i], cur[j]] = [cur[j], cur[i]];
      commit((s) => { s.edits.order[key2] = cur; });
      break;
    }
    case 'openSyl': ui.sylOpen = d.code; ui.sylTab = d.code.split('.')[0]; break;
    case 'sylTab': ui.sylTab = d.v; ui.sylOpen = null; render(); break;
    case 'rag': commit((s) => { s.rag[d.code] = s.rag[d.code] === d.v ? undefined : d.v; }); break;
    case 'perDay': commit((s) => { s.perDay = Number(d.n); }, `${d.n} session${d.n > 1 ? 's' : ''} a day`); break;
    case 'ptab': ui.ptab = d.v; render(); break;
    case 'closeAll': [...ui.open].filter((x) => x.startsWith(d.doc + '|')).forEach((x) => ui.open.delete(x)); render(); break;
    case 'revList': ui.revList = d.v === '1'; render(); break;
    case 'revMode': ui.rev = d.v; ui.card = null; ui.practice = false; if (route() !== 'revise') { location.hash = 'revise'; } else render(); break;
    case 'scope': ui.scope = d.v; ui.card = null; render(); break;
    case 'flip': ui.flip = true; render(); break;
    case 'grade': commit((s) => gradeCard(s, ui.card, d.v === '1')); ui.card = null; ui.flip = false; render(); break;
    case 'practice': ui.practice = true; ui.card = null; render(); break;
    case 'exportNotes': { const t = notesExport(S, 7); if (t) copyText(t); else toast('No notes this week yet'); break; }
    case 'noteOpen': ui.editNote = d.id; render(); break;
    case 'noteSave': { const v = $('#noteEdit').value.trim(); ui.editNote = null; commit((s) => { s.log.find((x) => x.id === d.id).note = v; }, 'Note saved'); break; }
    case 'jump': document.getElementById(d.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
    case 'copy': copyText(d.text); break;
    case 'openSheet': openSheet(); break;
    case 'jobFilter': ui.jobFilter = d.v; render(); break;
    case 'jobNew': ui.jobEdit = 'new'; render(); break;
    case 'jobEdit': ui.jobEdit = d.id; render(); break;
    case 'jobCancel': ui.jobEdit = null; render(); break;
    case 'jobDel': ui.jobEdit = null; commit((s) => { s.jobs = s.jobs.filter((j) => j.id !== d.id); }, 'Deleted'); break;
    case 'ics': exportICS(false); break;
    case 'icsDl': exportICS(true); break;
    case 'sound': unlockAudio(); toast('Sound on while the app is open'); render(); break;
    case 'notif': Notification.requestPermission().then(render); break;
    case 'test': unlockAudio(); ring('Test alarm. This is how it looks and sounds.'); break;
    case 'aAdd': commit((s) => s.alarms.push({ id: uid(), time: S.times[0], label: 'Study time', days: [1, 2, 3, 4, 5, 6, 0], on: true })); break;
    case 'aDel': commit((s) => { s.alarms = s.alarms.filter((a) => a.id !== d.id); }, 'Alarm deleted'); break;
    case 'aOn': commit((s) => { const a = alarmById(s, d.id); a.on = !a.on; }); break;
    case 'aDay': commit((s) => { const a = alarmById(s, d.id), n = Number(d.d); a.days = a.days.includes(n) ? a.days.filter((x) => x !== n) : [...a.days, n]; }); break;
  }
});
view.addEventListener('submit', (ev) => {
  const f = ev.target; if (f.dataset.act !== 'jobForm') return;
  ev.preventDefault();
  const v = Object.fromEntries(new FormData(f).entries()), id = f.dataset.id;
  commit((s) => {
    if (id) Object.assign(s.jobs.find((j) => j.id === id), v, { updated: Date.now() });
    else s.jobs.push({ id: uid(), ...v, updated: Date.now() });
  }, 'Saved');
  ui.jobEdit = null; render();
});
view.addEventListener('change', (ev) => {
  const d = ev.target.dataset, v = ev.target.value;
  switch (d.act) {
    case 'rot': commit((s) => { const r = s.perDay === 3 ? s.rot3 : s.perDay === 2 ? s.rot2 : s.rot1, arr = [...(r[d.d] || [])]; arr[Number(d.i)] = v; r[d.d] = arr.filter(Boolean); }); break;
    case 'time': if (v) commit((s) => { s.times[Number(d.i)] = v; }); break;
    case 'dur': commit((s) => { s.dur = Number(v); }); break;
    case 'start': if (v) commit((s) => { s.start = v; }); break;
    case 'aTime': if (v) commit((s) => { alarmById(s, d.id).time = v; }); break;
    case 'aLabel': commit((s) => { alarmById(s, d.id).label = v.trim() || 'Study time'; }); break;
    case 'rename': commit((s) => { const name = v.trim(); if (name) s.edits.names[d.id] = name; else delete s.edits.names[d.id]; }); break;
  }
});
view.addEventListener('input', (ev) => { if (ev.target.id === 'note') LSset(draftKey(), ev.target.value); });
view.addEventListener('toggle', (ev) => {
  const t = ev.target;
  // only re-render when the state really changed (a re-rendered open <details> fires toggle again)
  if (t.dataset?.sec != null) {
    const id = t.dataset.sec;
    if (t.open && !ui.open.has(id)) { ui.open.add(id); render(); } else if (!t.open && ui.open.has(id)) { ui.open.delete(id); render(); }
  } else if (t.dataset?.g != null) {
    const id = ui.subj + t.dataset.g;
    if (t.open && !ui.open.has(id)) { ui.open.add(id); render(); } else if (!t.open && ui.open.has(id)) ui.open.delete(id);
  } else if (t.dataset?.syl != null) {
    const c = t.dataset.syl;
    if (t.open && ui.sylOpen !== c) { ui.sylOpen = c; render(); } else if (!t.open && ui.sylOpen === c) ui.sylOpen = null;
  }
}, true);
window.addEventListener('hashchange', () => { ui.pick = null; ui.edit = false; render(); window.scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); loadPacks(); } });

setEdits(S.edits);
render();
loadPacks();
store.initSync(onRemote, onStatus);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
