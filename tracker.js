(function () {
'use strict';

/* =====================  helpers  ===================== */
const $ = (s, e = document) => e.querySelector(s);
const $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }
};
const pad = n => String(n).padStart(2, '0');
const localISO = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayStr = () => localISO(new Date());
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const fmtDate = s => s ? parseISO(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtH = m => m < 60 ? m + 'm' : (m / 60).toFixed(1).replace(/\.0$/, '') + 'h';
const weekStart = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const slug = s => s.toLowerCase().replace(/\s+/g, '');

const STATUSES = ['Not started', 'In progress', 'Completed', 'Paused', 'Missed'];
const ACTIVE = ['Not started', 'In progress'];
const STATUS_COLOR = { 'Not started': '#8a8a99', 'In progress': 'var(--accent)', 'Completed': 'var(--karthik)', 'Paused': 'var(--amber)', 'Missed': 'var(--rohan)' };
const CATEGORIES = ['Education', 'Career', 'Skill', 'Business', 'Health', 'Relationship', 'Financial', 'Other'];
const PRIORITIES = ['High', 'Medium', 'Low'];

/* =====================  data model  ===================== */
const str = (v, max = 2000) => (typeof v === 'string' ? v : '').slice(0, max);
const isoOrEmpty = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : '';

function normOpp(o) {
  o = o && typeof o === 'object' ? o : {};
  return {
    id: str(o.id, 40) || uid(),
    title: str(o.title, 140) || 'Untitled opportunity',
    category: CATEGORIES.includes(o.category) ? o.category : 'Other',
    priority: PRIORITIES.includes(o.priority) ? o.priority : 'Medium',
    status: STATUSES.includes(o.status) ? o.status : 'Not started',
    source: str(o.source, 140),
    received: isoOrEmpty(o.received),
    target: isoOrEmpty(o.target),
    why: str(o.why), owe: str(o.owe),
    created: isoOrEmpty(o.created) || todayStr(),
    steps: (Array.isArray(o.steps) ? o.steps : []).map(s => ({ id: str(s && s.id, 40) || uid(), text: str(s && s.text, 300), done: !!(s && s.done) })).filter(s => s.text),
    logs: (Array.isArray(o.logs) ? o.logs : []).map(l => ({
      id: str(l && l.id, 40) || uid(), date: isoOrEmpty(l && l.date) || todayStr(),
      minutes: Math.max(0, Math.min(1440, Math.round(Number(l && l.minutes) || 0))),
      action: str(l && l.action, 300), note: str(l && l.note, 1000)
    })),
    notes: (Array.isArray(o.notes) ? o.notes : []).map(n => ({ id: str(n && n.id, 40) || uid(), date: isoOrEmpty(n && n.date) || todayStr(), text: str(n && n.text, 2000) })).filter(n => n.text)
  };
}
const normalize = d => ({ v: 1, opps: (d && Array.isArray(d.opps) ? d.opps : []).map(normOpp) });

const progressOf = o => o.status === 'Completed' ? 100 : (o.steps.length ? Math.round(o.steps.filter(s => s.done).length / o.steps.length * 100) : 0);
const minutesOf = o => o.logs.reduce((a, l) => a + l.minutes, 0);
const lastEffort = o => o.logs.reduce((m, l) => l.date > m ? l.date : m, '');

/* =====================  backends  ===================== */
const b64e = a => btoa(String.fromCharCode(...a));
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(pw, saltB64) {
  if (!(window.crypto && crypto.subtle)) throw new Error('This browser cannot create accounts securely. Please use a modern browser over https.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64d(saltB64), iterations: 150000, hash: 'SHA-256' }, key, 256);
  return b64e(new Uint8Array(bits));
}

/* Demo backend: everything stays in this browser (localStorage). */
const LocalBackend = {
  mode: 'local',
  label: 'Demo mode: accounts and data stay in this browser only. Use "Export my data" to keep a backup.',
  google: false,
  users() { try { return JSON.parse(ls.get('opp_users') || '{}'); } catch { return {}; } },
  async init(cb) {
    this.cb = cb;
    const e = ls.get('opp_session');
    const u = e && this.users()[e];
    cb(u ? { id: e, email: e, name: u.name } : null);
  },
  async signup(name, email, pw) {
    email = email.trim().toLowerCase();
    const us = this.users();
    if (us[email]) throw new Error('An account with this email already exists. Try logging in.');
    const salt = b64e(crypto.getRandomValues(new Uint8Array(16)));
    us[email] = { name, salt, hash: await pbkdf2(pw, salt) };
    if (!ls.set('opp_users', JSON.stringify(us))) throw new Error('Your browser is blocking storage (private mode?). Accounts cannot be saved.');
    ls.set('opp_session', email);
    this.cb({ id: email, email, name });
  },
  async login(email, pw) {
    email = email.trim().toLowerCase();
    const u = this.users()[email];
    if (!u || (await pbkdf2(pw, u.salt)) !== u.hash) throw new Error('Incorrect email or password.');
    ls.set('opp_session', email);
    this.cb({ id: email, email, name: u.name });
  },
  async logout() { ls.set('opp_session', ''); this.cb(null); },
  async load(u) { try { return JSON.parse(ls.get('opp_data_' + u.id) || 'null'); } catch { return null; } },
  async save(u, d) { if (!ls.set('opp_data_' + u.id, JSON.stringify(d))) throw new Error('Could not save to browser storage.'); }
};

/* Cloud backend: Firebase Auth + Firestore (enabled by firebase-config.js). */
async function createFirebase(cfg) {
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [A, Au, F] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  const app = A.initializeApp(cfg), auth = Au.getAuth(app), db = F.getFirestore(app);
  const map = u => u ? { id: u.uid, email: u.email || '', name: u.displayName || (u.email || 'You').split('@')[0] } : null;
  const friendly = e => {
    const m = {
      'auth/email-already-in-use': 'An account with this email already exists. Try logging in.',
      'auth/invalid-credential': 'Incorrect email or password.', 'auth/wrong-password': 'Incorrect email or password.',
      'auth/user-not-found': 'Incorrect email or password.', 'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/invalid-email': 'Please enter a valid email address.', 'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
      'auth/popup-closed-by-user': 'Sign-in was cancelled.', 'auth/network-request-failed': 'Network problem. Check your connection.',
      'auth/unauthorized-domain': 'This site\'s domain is not authorised in your Firebase project (Authentication → Settings → Authorised domains).'
    };
    return new Error(m[e && e.code] || (e && e.message) || 'Something went wrong.');
  };
  const wrap = fn => async (...a) => { try { return await fn(...a); } catch (e) { throw friendly(e); } };
  return {
    mode: 'firebase', label: 'Cloud sync is on: your data follows you across devices.', google: true,
    async init(cb) { this.cb = cb; Au.onAuthStateChanged(auth, u => cb(map(u))); },
    signup: wrap(async function (name, email, pw) {
      const c = await Au.createUserWithEmailAndPassword(auth, email.trim(), pw);
      if (name) { await Au.updateProfile(c.user, { displayName: name }); }
      backendRef.cb(map(auth.currentUser));
    }),
    login: wrap(async (email, pw) => { await Au.signInWithEmailAndPassword(auth, email.trim(), pw); }),
    google: wrap(async () => { await Au.signInWithPopup(auth, new Au.GoogleAuthProvider()); }),
    async logout() { await Au.signOut(auth); },
    async load(u) { const s = await F.getDoc(F.doc(db, 'users', u.id)); return s.exists() ? JSON.parse(s.data().payload) : null; },
    async save(u, d) { await F.setDoc(F.doc(db, 'users', u.id), { payload: JSON.stringify(d), updated: Date.now() }); }
  };
}

/* =====================  state  ===================== */
let backend, backendRef = {};
let user = null, data = null;
let filter = 'All', query = '';
let saveTimer = null, saving = false, dirty = false;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}
function setSave(s) { $('#saveState').textContent = s; }

function persist() {
  dirty = true; setSave('Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 500);
}
async function flush() {
  if (saving) { saveTimer = setTimeout(flush, 300); return; }
  if (!dirty || !user || !data) return;
  saving = true; dirty = false;
  try { await backend.save(user, data); setSave('Saved ✓'); }
  catch (e) { dirty = true; setSave('Not saved'); toast(e.message || 'Could not save your changes.'); }
  saving = false;
}
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

/* =====================  auth flow  ===================== */
function show(id) { ['loadingView', 'errorView', 'authView', 'appView'].forEach(v => $('#' + v).hidden = v !== id); }

async function onUser(u) {
  if (!u) { user = null; data = null; filter = 'All'; query = ''; history.replaceState(null, '', location.pathname + location.search); show('authView'); resetAuthForm(); return; }
  if (user && user.id === u.id) { user = u; renderHeader(); return; }
  user = u; show('loadingView');
  await loadData();
}
async function loadData() {
  try {
    data = normalize(await backend.load(user));
    dirty = false;
    renderHeader(); show('appView'); setSave('');
    const dm = location.hash.match(/^#\/opp\/(.+)$/);
    if (!location.hash || location.hash === '#' || (dm && !data.opps.some(o => o.id === dm[1]))) location.hash = '#/dashboard';
    render();
  } catch (e) {
    console.error(e);
    $('#errorMsg').textContent = 'We could not reach your saved data (' + (e.message || 'unknown error') + '). Your changes were not touched. Check your connection and try again.';
    show('errorView');
  }
}
function renderHeader() {
  $('#userName').textContent = user.name;
  $('#userEmail').textContent = user.email;
  $('#userBtn').textContent = (user.name || '?').trim().charAt(0).toUpperCase() || '?';
}

let authTab = 'login';
function setAuthTab(t) {
  authTab = t;
  $$('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  $('.name-field').hidden = t !== 'signup';
  $('#authSubmit').textContent = t === 'signup' ? 'Create account' : 'Log in';
  $('#authPass').autocomplete = t === 'signup' ? 'new-password' : 'current-password';
  $('#authError').textContent = '';
}
function resetAuthForm() { $('#authForm').reset(); setAuthTab('login'); $('#authError').textContent = ''; }

$('#authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('#authName').value.trim(), email = $('#authEmail').value.trim(), pw = $('#authPass').value;
  const err = $('#authError'); err.textContent = '';
  if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'Please enter a valid email address.'; return; }
  if (pw.length < 6) { err.textContent = 'Password must be at least 6 characters.'; return; }
  if (authTab === 'signup' && !name) { err.textContent = 'Please tell us your name.'; return; }
  const btn = $('#authSubmit'); btn.disabled = true;
  try { authTab === 'signup' ? await backend.signup(name, email, pw) : await backend.login(email, pw); }
  catch (ex) { err.textContent = ex.message || 'Something went wrong.'; }
  btn.disabled = false;
});

/* =====================  analytics  ===================== */
function computeStats(opps) {
  const today = todayStr();
  const logs = []; opps.forEach(o => o.logs.forEach(l => logs.push({ ...l, o })));
  const totalMin = logs.reduce((a, l) => a + l.minutes, 0);
  const days = new Set(logs.filter(l => l.minutes > 0 || l.action).map(l => l.date));
  let streak = 0, d = new Date();
  if (!days.has(localISO(d))) d.setDate(d.getDate() - 1);
  while (days.has(localISO(d))) { streak++; d.setDate(d.getDate() - 1); }

  const ws = weekStart(new Date()), weeks = [];
  for (let i = 7; i >= 0; i--) { const w = new Date(ws); w.setDate(w.getDate() - 7 * i); weeks.push({ key: localISO(w), label: w.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), min: 0 }); }
  const wmap = Object.fromEntries(weeks.map(w => [w.key, w]));
  const byDay = {};
  logs.forEach(l => { byDay[l.date] = (byDay[l.date] || 0) + l.minutes; const w = wmap[localISO(weekStart(parseISO(l.date)))]; if (w) w.min += l.minutes; });

  const active = opps.filter(o => ACTIVE.includes(o.status));
  const attention = [];
  active.forEach(o => {
    const last = lastEffort(o);
    const since = daysBetween(last || o.created, today);
    const overdue = !!o.target && o.target < today;
    if (overdue || since >= 7) attention.push({ o, since, overdue, never: !last });
  });
  attention.sort((a, b) => (b.overdue - a.overdue) || (b.since - a.since));
  const recent = active.filter(o => { const l = lastEffort(o); return l && daysBetween(l, today) < 7; }).length;
  const byCat = {};
  opps.forEach(o => { byCat[o.category] = (byCat[o.category] || 0) + minutesOf(o); });
  const statusCount = Object.fromEntries(STATUSES.map(s => [s, opps.filter(o => o.status === s).length]));
  return {
    totalMin, streak, weeks, byDay, active, attention, statusCount, byCat,
    thisWeek: weeks[7].min, follow: active.length ? Math.round(recent / active.length * 100) : null,
    completed: statusCount['Completed']
  };
}

function insightText(opps, s) {
  if (!opps.length) return '';
  if (!s.active.length) return s.completed ? 'Everything active is done. Time to log your next door.' : 'Nothing is active right now. Set an opportunity back to "In progress" to pick it up.';
  if (s.attention.length) {
    const a = s.attention[0], n = s.attention.length;
    const why = a.overdue ? 'is past its target date' : (a.never ? 'has no effort logged yet' : 'has had no effort for ' + plural(a.since, 'day'));
    return `${plural(n, 'opportunity')} need${n === 1 ? 's' : ''} attention. "${a.o.title}" ${why}. One small step today keeps the door open.`;
  }
  if (s.streak >= 3) return `${plural(s.streak, 'day')} in a row. Every active opportunity has had recent effort. That is what follow-through looks like.`;
  return 'Every active opportunity has had effort this week. Keep the rhythm going.';
}

/* =====================  views  ===================== */
function render() {
  if (!data) return;
  const h = location.hash || '#/dashboard';
  const m = h.match(/^#\/opp\/(.+)$/);
  let html, nav;
  if (m) { const o = data.opps.find(x => x.id === m[1]); html = o ? viewDetail(o) : viewMissing(); nav = 'opps'; }
  else if (h === '#/opps') { html = viewList(); nav = 'opps'; }
  else { html = viewDashboard(); nav = 'dashboard'; }
  $('#view').innerHTML = html;
  $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
  window.scrollTo(0, 0);
}
// re-render keeping scroll (for in-page edits)
function rerender() { const y = scrollY; const f = document.activeElement && document.activeElement.id; render(); scrollTo(0, y); if (f) { const el = document.getElementById(f); el && el.focus(); } }

function emptyState() {
  return `<div class="empty"><h2>No opportunities yet</h2>
  <p class="muted">Think of the last chance you were given: a course, a mentor, a role, a project. Log it, and decide what you owe it.</p>
  <div class="row"><button class="btn" data-action="new">+ Log your first opportunity</button><button class="btn ghost" data-action="sample">Load sample data</button></div></div>`;
}

function viewMissing() { return `<div class="empty"><h2>Opportunity not found</h2><p class="muted">It may have been deleted.</p><div class="row"><a class="btn" href="#/opps">Back to list</a></div></div>`; }

function viewDashboard() {
  const opps = data.opps;
  const head = `<div class="page-head"><h1>Hi ${esc(user.name.split(' ')[0])} 👋</h1><button class="btn" data-action="new">+ Log opportunity</button></div>`;
  if (!opps.length) return head + emptyState();
  const s = computeStats(opps);

  // weekly bars
  const max = Math.max(60, ...s.weeks.map(w => w.min)), W = 420, H = 190, bw = 34, gap = (W - 8 * bw) / 9;
  const bars = s.weeks.map((w, i) => {
    const x = gap + i * (bw + gap), h = Math.round(w.min / max * 130), y = 150 - h;
    return `<rect class="bar ${i === 7 ? 'now' : ''}" x="${x}" y="${y}" width="${bw}" height="${Math.max(h, w.min ? 2 : 0)}" rx="4"><title>${esc(w.label)}: ${fmtH(w.min)}</title></rect>
      <text class="val" x="${x + bw / 2}" y="${y - 5}" text-anchor="middle">${w.min ? fmtH(w.min) : ''}</text>
      <text x="${x + bw / 2}" y="170" text-anchor="middle">${esc(w.label)}</text>`;
  }).join('');
  const weekly = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Effort per week for the last 8 weeks"><line class="axis" x1="0" x2="${W}" y1="150" y2="150"/>${bars}</svg>`;

  // status mix
  const total = opps.length;
  const mix = `<div class="stack">${STATUSES.filter(k => s.statusCount[k]).map(k => `<i style="width:${s.statusCount[k] / total * 100}%;background:${STATUS_COLOR[k]}" title="${k}: ${s.statusCount[k]}"></i>`).join('')}</div>
    <ul class="legend">${STATUSES.map(k => `<li><span class="dot" style="background:${STATUS_COLOR[k]}"></span>${k}<b>${s.statusCount[k]}</b></li>`).join('')}</ul>`;

  // heatmap
  const start = weekStart(new Date()); start.setDate(start.getDate() - 77);
  const today = todayStr(); let cells = '';
  for (let i = 0; i < 84; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i); const k = localISO(d), m = s.byDay[k] || 0;
    const lv = k > today ? 'f' : m === 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4;
    cells += `<i class="h ${lv === 'f' ? 'hf' : 'h' + lv}" title="${fmtDate(k)}: ${m ? fmtH(m) : 'no effort'}"></i>`;
  }
  const heat = `<div class="heat" role="img" aria-label="Daily effort for the last 12 weeks">${cells}</div>
    <div class="heat-legend">Less <i class="h h0"></i><i class="h h1"></i><i class="h h2"></i><i class="h h3"></i><i class="h h4"></i> More</div>`;

  // hours by opportunity / category
  const topOpps = opps.map(o => ({ o, m: minutesOf(o) })).filter(x => x.m > 0).sort((a, b) => b.m - a.m).slice(0, 6);
  const mo = topOpps[0] ? topOpps[0].m : 1;
  const byOpp = topOpps.length ? topOpps.map(x => `<div class="hbar"><span class="name"><a href="#/opp/${esc(x.o.id)}" style="color:inherit;text-decoration:none">${esc(x.o.title)}</a></span><span class="track"><i style="width:${x.m / mo * 100}%"></i></span><span class="v">${fmtH(x.m)}</span></div>`).join('') : '<p class="empty-line">Log effort on an opportunity to see where your time goes.</p>';
  const cats = Object.entries(s.byCat).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
  const mc = cats[0] ? cats[0][1] : 1;
  const byCat = cats.length ? cats.map(([c, m]) => `<div class="hbar"><span class="name">${esc(c)}</span><span class="track"><i style="width:${m / mc * 100}%"></i></span><span class="v">${fmtH(m)}</span></div>`).join('') : '<p class="empty-line">No effort logged yet.</p>';

  const attn = s.attention.length ? `<ul class="attn">${s.attention.map(a => `<li><span><a href="#/opp/${esc(a.o.id)}">${esc(a.o.title)}</a><small>${a.overdue ? 'Past target date (' + fmtDate(a.o.target) + ')' : (a.never ? 'No effort logged yet' : 'No effort for ' + plural(a.since, 'day'))}</small></span><a class="btn small" href="#/opp/${esc(a.o.id)}">Log effort</a></li>`).join('')}</ul>` : `<p class="good">✓ Nothing is slipping. Every active opportunity has had recent effort.</p>`;

  return head + `<p class="insight">${esc(insightText(opps, s))}</p>
  <div class="kpis">
    <div class="kpi"><b>${s.active.length}</b><span>Active now</span></div>
    <div class="kpi"><b>${s.completed}</b><span>Completed</span></div>
    <div class="kpi"><b>${fmtH(s.totalMin)}</b><span>Total effort</span></div>
    <div class="kpi"><b>${fmtH(s.thisWeek)}</b><span>This week</span></div>
    <div class="kpi"><b>${s.streak}</b><span>Day streak</span></div>
    <div class="kpi"><b>${s.follow === null ? '–' : s.follow + '%'}</b><span>Follow-through (7 days)</span></div>
  </div>
  <div class="grid2"><section class="panel"><h3>Effort per week <small>last 8 weeks</small></h3>${weekly}</section>
  <section class="panel"><h3>Status mix</h3>${mix}</section></div>
  <section class="panel" style="margin-top:16px"><h3>Consistency <small>last 12 weeks, one square per day</small></h3>${heat}</section>
  <div class="grid2"><section class="panel"><h3>Where your time goes</h3>${byOpp}</section>
  <section class="panel"><h3>By category</h3>${byCat}</section></div>
  <section class="panel" style="margin-top:16px"><h3>Needs attention <small>active, idle 7+ days or past target</small></h3>${attn}</section>`;
}

function viewList() {
  const opps = data.opps;
  const head = `<div class="page-head"><h1>Opportunities</h1><button class="btn" data-action="new">+ Log opportunity</button></div>`;
  if (!opps.length) return head + emptyState();
  const counts = { All: opps.length, ...Object.fromEntries(STATUSES.map(s => [s, opps.filter(o => o.status === s).length])) };
  const q = query.trim().toLowerCase();
  const list = opps.filter(o => (filter === 'All' || o.status === filter) && (!q || (o.title + ' ' + o.category + ' ' + o.source).toLowerCase().includes(q)))
    .sort((a, b) => ACTIVE.includes(b.status) - ACTIVE.includes(a.status) || (a.target || '9999').localeCompare(b.target || '9999'));
  const today = todayStr();
  const cards = list.map(o => {
    const p = progressOf(o), next = o.steps.find(s => !s.done), last = lastEffort(o);
    const od = o.target && o.target < today && ACTIVE.includes(o.status);
    return `<a class="opp-card" href="#/opp/${esc(o.id)}">
      <div class="card-top"><span class="badge s-${slug(o.status)}">${o.status}</span><span class="meta">${esc(o.priority)} priority</span></div>
      <h3>${esc(o.title)}</h3>
      <div class="meta">${esc(o.category)}${o.source ? ' · from ' + esc(o.source) : ''}</div>
      <div class="progress" aria-label="${p}% of steps done"><i style="width:${p}%"></i></div>
      <div class="meta">${p}% · ${fmtH(minutesOf(o))} invested · ${last ? 'last effort ' + fmtDate(last) : 'no effort yet'}${o.target ? ` · <span class="${od ? 'overdue' : ''}">${od ? 'overdue ' : 'due '}${fmtDate(o.target)}</span>` : ''}</div>
      ${ACTIVE.includes(o.status) ? `<div class="next">${next ? '<b>Next:</b> ' + esc(next.text) : '<span class="muted">No next step planned. Add one.</span>'}</div>` : ''}
    </a>`;
  }).join('');
  return head + `<div class="toolbar"><div class="chips">${['All', ...STATUSES].map(s => `<button class="chip ${filter === s ? 'active' : ''}" data-action="filter" data-v="${s}">${s} (${counts[s]})</button>`).join('')}</div>
    <input class="search" id="search" type="search" placeholder="Search…" value="${esc(query)}" aria-label="Search opportunities"></div>
    ${list.length ? `<div class="cards">${cards}</div>` : '<p class="muted">Nothing matches this filter.</p>'}`;
}

function viewDetail(o) {
  const p = progressOf(o), today = todayStr();
  const od = o.target && o.target < today && ACTIVE.includes(o.status);
  const steps = o.steps.length ? `<ul class="list">${o.steps.map(s => `<li class="${s.done ? 'done' : ''}"><input type="checkbox" data-action="toggle-step" data-id="${esc(s.id)}" ${s.done ? 'checked' : ''} aria-label="Mark done"><span class="grow">${esc(s.text)}</span><button class="link-btn" data-action="del-step" data-id="${esc(s.id)}" aria-label="Delete step">✕</button></li>`).join('')}</ul>` : '<p class="empty-line">No steps yet. What is the very next thing you need to do?</p>';
  const logs = [...o.logs].sort((a, b) => b.date.localeCompare(a.date));
  const logHtml = logs.length ? `<ul class="list">${logs.map(l => `<li><span class="time-chip">${l.minutes ? fmtH(l.minutes) : '–'}</span><span class="grow"><b>${esc(l.action || 'Worked on it')}</b>${l.note ? '<br><span class="muted">' + esc(l.note) + '</span>' : ''}<br><span class="meta">${fmtDate(l.date)}</span></span><button class="link-btn" data-action="del-log" data-id="${esc(l.id)}" aria-label="Delete entry">✕</button></li>`).join('')}</ul>` : '<p class="empty-line">No effort logged yet. Even 10 minutes counts.</p>';
  const notes = [...o.notes].sort((a, b) => b.date.localeCompare(a.date));
  const noteHtml = notes.length ? `<ul class="list">${notes.map(n => `<li><span class="grow">${esc(n.text)}<br><span class="meta">${fmtDate(n.date)}</span></span><button class="link-btn" data-action="del-note" data-id="${esc(n.id)}" aria-label="Delete note">✕</button></li>`).join('')}</ul>` : '<p class="empty-line">How is it going? What did you learn, what is blocking you?</p>';

  return `<a class="crumb" href="#/opps">← All opportunities</a>
  <div class="detail-head">
    <div class="meta">${esc(o.category)} · ${esc(o.priority)} priority${o.source ? ' · from ' + esc(o.source) : ''}${o.received ? ' · received ' + fmtDate(o.received) : ''}${o.target ? ` · <span class="${od ? 'overdue' : ''}">target ${fmtDate(o.target)}${od ? ' (overdue)' : ''}</span>` : ''}</div>
    <h1>${esc(o.title)}</h1>
    <div class="detail-actions">
      <select id="statusSel" aria-label="Status">${STATUSES.map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <button class="btn ghost small" data-action="edit">Edit details</button>
      <button class="btn danger small" data-action="delete">Delete</button>
    </div>
  </div>
  ${o.why ? `<div class="owe"><h4>Why it matters to me</h4><p>${esc(o.why)}</p></div>` : ''}
  ${o.owe ? `<div class="owe"><h4>What I owe it</h4><p>${esc(o.owe)}</p></div>` : ''}
  <div class="big-progress"><b>${p}%</b><div class="progress"><i style="width:${p}%"></i></div><span class="meta">${fmtH(minutesOf(o))} invested</span></div>

  <section class="panel"><h3>What more I need to do <small>${o.steps.filter(s => s.done).length}/${o.steps.length} done</small></h3>${steps}
    <form class="inline-form" data-form="step"><input class="wide" name="text" placeholder="Add the next step…" maxlength="300" required aria-label="New step"><button class="btn small" type="submit">Add step</button></form></section>

  <section class="panel"><h3>Efforts I've made <small>${o.logs.length + (o.logs.length === 1 ? ' entry' : ' entries')}</small></h3>${logHtml}
    <form class="inline-form" data-form="log"><input type="date" name="date" value="${today}" max="${today}" required aria-label="Date"><input class="narrow" type="number" name="minutes" min="0" max="1440" placeholder="Minutes" required aria-label="Minutes spent"><input class="wide" name="action" placeholder="What did you do?" maxlength="300" required aria-label="What you did"><input class="wide" name="note" placeholder="Note (optional)" maxlength="1000" aria-label="Note"><button class="btn small" type="submit">Log effort</button></form></section>

  <section class="panel"><h3>Progress notes &amp; reflections</h3>${noteHtml}
    <form class="inline-form" data-form="note"><input class="wide" name="text" placeholder="Add an update…" maxlength="2000" required aria-label="New note"><button class="btn small" type="submit">Add note</button></form></section>`;
}

/* =====================  modal (add / edit)  ===================== */
function openForm(o) {
  const edit = !!o, d = o || {};
  const opt = (arr, v) => arr.map(x => `<option ${x === v ? 'selected' : ''}>${x}</option>`).join('');
  const dlg = $('#dlg');
  dlg.innerHTML = `<form id="oppForm" novalidate><h2>${edit ? 'Edit opportunity' : 'Log an opportunity'}</h2>
    <p class="muted" style="margin:0 0 6px">${edit ? '' : 'Something you were given a chance at.'}</p>
    <label class="field">What is it?<input name="title" maxlength="140" required value="${esc(d.title)}" placeholder="e.g. Internship at Acme, Scholarship, Mentor's offer"></label>
    <div class="two"><label class="field">Category<select name="category">${opt(CATEGORIES, d.category)}</select></label>
    <label class="field">Priority<select name="priority">${opt(PRIORITIES, d.priority || 'Medium')}</select></label></div>
    <div class="two"><label class="field">Status<select name="status">${opt(STATUSES, d.status)}</select></label>
    <label class="field">Who / what gave it to you?<input name="source" maxlength="140" value="${esc(d.source)}" placeholder="Person, company, program"></label></div>
    <div class="two"><label class="field">Received on<input type="date" name="received" value="${esc(d.received || (edit ? '' : todayStr()))}"></label>
    <label class="field">Target date<input type="date" name="target" value="${esc(d.target)}"></label></div>
    <label class="field">Why does it matter to me?<textarea name="why" maxlength="2000">${esc(d.why)}</textarea></label>
    <label class="field">What do I owe it? <span class="muted">(my commitment)</span><textarea name="owe" maxlength="2000" placeholder="e.g. Show up prepared, finish what I start, thank the person who believed in me">${esc(d.owe)}</textarea></label>
    ${edit ? '' : '<label class="field">First steps <span class="muted">(one per line, optional)</span><textarea name="steps" placeholder="Email the mentor&#10;Block 3 hours this week"></textarea></label>'}
    <p class="form-error" id="oppErr" role="alert"></p>
    <div class="dlg-actions"><button type="button" class="btn ghost" data-action="close-dlg">Cancel</button><button type="submit" class="btn">${edit ? 'Save changes' : 'Add opportunity'}</button></div></form>`;
  dlg.showModal();
  $('#oppForm [name=title]').focus();
  $('#oppForm').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = new FormData(ev.target), g = k => String(f.get(k) || '').trim();
    if (!g('title')) { $('#oppErr').textContent = 'Please give it a name.'; return; }
    if (g('received') && g('target') && g('target') < g('received')) { $('#oppErr').textContent = 'Target date cannot be before the received date.'; return; }
    const fields = { title: g('title'), category: g('category'), priority: g('priority'), status: g('status'), source: g('source'), received: g('received'), target: g('target'), why: g('why'), owe: g('owe') };
    if (edit) { Object.assign(o, normOpp({ ...o, ...fields })); }
    else {
      const steps = g('steps').split('\n').map(t => t.trim()).filter(Boolean).slice(0, 30).map(text => ({ id: uid(), text, done: false }));
      const n = normOpp({ ...fields, id: uid(), created: todayStr(), steps });
      data.opps.push(n); o = n;
    }
    persist(); dlg.close();
    if (edit) rerender(); else location.hash = '#/opp/' + o.id;
    toast(edit ? 'Changes saved' : 'Opportunity added');
  });
}

/* =====================  actions  ===================== */
const cur = () => { const m = location.hash.match(/^#\/opp\/(.+)$/); return m && data.opps.find(o => o.id === m[1]); };

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const a = el.dataset.action, id = el.dataset.id, o = data && cur();
  switch (a) {
    case 'auth-tab': setAuthTab(el.dataset.tab); break;
    case 'google': try { await backend.google(); } catch (ex) { $('#authError').textContent = ex.message; } break;
    case 'logout': try { await flushNow(); await backend.logout(); } catch (ex) { toast(ex.message); } break;
    case 'retry': show('loadingView'); loadData(); break;
    case 'theme': { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; applyTheme(t); break; }
    case 'new': openForm(null); break;
    case 'close-dlg': $('#dlg').close(); break;
    case 'edit': o && openForm(o); break;
    case 'delete': if (o && confirm('Delete "' + o.title + '" and all its logs? This cannot be undone.')) { data.opps = data.opps.filter(x => x !== o); persist(); location.hash = '#/opps'; toast('Deleted'); } break;
    case 'filter': filter = el.dataset.v; rerender(); break;
    case 'toggle-step': if (o) { const s = o.steps.find(x => x.id === id); if (s) { s.done = el.checked; if (o.status === 'Not started' && s.done) o.status = 'In progress'; persist(); rerender(); } } break;
    case 'del-step': if (o) { o.steps = o.steps.filter(x => x.id !== id); persist(); rerender(); } break;
    case 'del-log': if (o && confirm('Delete this effort entry?')) { o.logs = o.logs.filter(x => x.id !== id); persist(); rerender(); } break;
    case 'del-note': if (o) { o.notes = o.notes.filter(x => x.id !== id); persist(); rerender(); } break;
    case 'sample': data.opps.push(...sampleData()); persist(); render(); toast('Sample data loaded. Delete it anytime.'); break;
    case 'export': exportData(); break;
    case 'import': $('#importFile').click(); break;
  }
  if (a === 'export' || a === 'import' || a === 'logout') { const d = $('.user-menu'); d && d.removeAttribute('open'); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'statusSel') { const o = cur(); if (o) { o.status = e.target.value; persist(); rerender(); toast('Status: ' + o.status); } }
});
document.addEventListener('input', e => { if (e.target.id === 'search') { query = e.target.value; const pos = e.target.selectionStart; rerender(); const s = $('#search'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } } });
document.addEventListener('submit', e => {
  const form = e.target.closest('[data-form]'); if (!form) return;
  e.preventDefault();
  const o = cur(); if (!o) return;
  const f = new FormData(form), g = k => String(f.get(k) || '').trim();
  switch (form.dataset.form) {
    case 'step': if (g('text')) { o.steps.push({ id: uid(), text: g('text'), done: false }); } break;
    case 'log': {
      const minutes = Math.round(Number(g('minutes')));
      if (!(minutes >= 0) || minutes > 1440) { toast('Minutes must be between 0 and 1440.'); return; }
      if (!g('action')) return;
      o.logs.push({ id: uid(), date: g('date') || todayStr(), minutes, action: g('action'), note: g('note') });
      if (o.status === 'Not started') o.status = 'In progress';
      toast('Effort logged. Well done.'); break;
    }
    case 'note': if (g('text')) o.notes.push({ id: uid(), date: todayStr(), text: g('text') }); break;
  }
  persist(); rerender();
});
addEventListener('hashchange', render);
$('#dlg').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

function flushNow() { clearTimeout(saveTimer); return flush(); }

/* export / import */
function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'opportunity-tracker', exported: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'opportunities-' + todayStr() + '.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Backup downloaded');
}
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    if (file.size > 5e6) throw new Error('File too large.');
    const j = JSON.parse(await file.text()); const src = j.data || j;
    if (!src || !Array.isArray(src.opps)) throw new Error('This does not look like an Opportunity Tracker backup.');
    const incoming = normalize(src).opps;
    if (!confirm(`Import ${plural(incoming.length, 'opportunity')}? This REPLACES your ${plural(data.opps.length, 'current opportunity')}.`)) return;
    data.opps = incoming; persist(); render(); toast('Import complete');
  } catch (ex) { toast(ex.message || 'Could not read that file.'); }
});

/* sample data */
function sampleData() {
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
  const mk = (title, category, status, source, why, owe, steps, logs, target) => normOpp({
    id: uid(), title, category, status, source, why, owe, priority: 'High', created: ago(60), received: ago(60), target,
    steps: steps.map(([text, done]) => ({ id: uid(), text, done })),
    logs: logs.map(([d, minutes, action, note]) => ({ id: uid(), date: ago(d), minutes, action, note: note || '' }))
  });
  return [
    mk('Data analytics scholarship', 'Education', 'In progress', 'University merit board', 'It cost my family real sacrifice to get this seat.', 'Show up prepared every week and finish the capstone.',
      [['Finish SQL module', true], ['Complete Python assignment', true], ['Start capstone proposal', false], ['Meet advisor for feedback', false]],
      [[0, 90, 'Python assignment'], [1, 60, 'SQL practice'], [2, 75, 'SQL module'], [4, 120, 'Lecture + notes'], [8, 45, 'Reading'], [9, 100, 'Practice set'], [15, 80, 'Lecture'], [22, 60, 'Study group'], [30, 90, 'Orientation tasks']], ago(-30)),
    mk("Mentor's offer to review my work", 'Career', 'In progress', 'Priya (senior designer)', 'Rare access to someone three steps ahead of me.', 'Arrive with questions and return with results.',
      [['Prepare portfolio draft', true], ['Send questions in advance', false], ['Apply her feedback', false]],
      [[3, 50, 'Portfolio draft'], [10, 40, 'Selected case studies'], [18, 30, 'Wrote questions']], ago(-10)),
    mk('Free cloud certification course', 'Skill', 'Not started', 'Company learning fund', 'Could open the door to the platform team.', 'Finish it within a month.',
      [['Block a weekly slot', false], ['Complete module 1', false]], [], ago(-20)),
    mk('Volunteer to lead onboarding project', 'Career', 'Completed', 'My manager', 'Visibility, and a chance to prove I can own something.', 'Deliver it properly.',
      [['Plan', true], ['Run pilot', true], ['Present results', true]],
      [[35, 120, 'Plan'], [28, 180, 'Pilot'], [21, 90, 'Presentation prep'], [20, 60, 'Presented results']], '')
  ];
}

/* =====================  theme  ===================== */
function applyTheme(t) {
  document.documentElement.dataset.theme = t; $('#themeBtn').textContent = t === 'dark' ? '☀️' : '🌙'; ls.set('theme', t);
}

/* =====================  boot  ===================== */
(async function boot() {
  applyTheme(ls.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const cfg = window.FIREBASE_CONFIG;
  if (cfg && cfg.apiKey) {
    try { backend = await createFirebase(cfg); }
    catch (e) { console.error(e); backend = LocalBackend; toast('Cloud sync unavailable. Running in demo mode.'); }
  } else backend = LocalBackend;
  backendRef = backend;
  $('#modeNote').textContent = backend.label;
  $('#googleBtn').hidden = !backend.google;
  await backend.init(onUser);
})();

})();
