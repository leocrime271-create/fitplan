'use strict';
/* FitPlan – persönlicher Trainings- und Ernährungsplan.
   Läuft komplett im Browser. Alle Daten bleiben im localStorage dieses Geräts. */

const STORE_KEY = 'fitplan.v1';
const APP_VERSION = '1.1.0';
const $ = sel => document.querySelector(sel);

/* ================= Datum ================= */
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const weekday = s => parseISO(s).getDay();
const mondayOf = s => addDays(s, -((weekday(s) + 6) % 7));
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const fmtLong = s => { const d = parseISO(s); return `${WD_LONG[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
const fmtDay = s => { const d = parseISO(s); return `${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
const fmtShort = s => { const d = parseISO(s); return `${d.getDate()}.${d.getMonth() + 1}.`; };

/* ================= Zahlen & Text ================= */
function fmtNum(n, dec = 1) {
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString('de-DE', { maximumFractionDigits: dec }) : '';
}
const fmtKg = n => `${fmtNum(n)} kg`;
function parseNum(v) {
  if (v == null) return null;
  const s = String(v).trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtClock = sec => { const s = Math.max(0, Math.ceil(sec)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };

/* ================= Der Plan ================= */
const DAY_TYPES = ['pause', 'kraft', 'laufband', 'kraft', 'ergometer', 'kraft', 'lang']; // Index = getDay()
const TYPES = {
  kraft: { name: 'Krafttraining', icon: '🏋️' },
  laufband: { name: 'Laufband', icon: '🚶' },
  ergometer: { name: 'Ergometer', icon: '🚴' },
  lang: { name: 'Lange Ausdauer', icon: '⏱️' },
  pause: { name: 'Pause', icon: '😴' },
};
const MODE_NAME = { laufband: 'Laufband', ergometer: 'Ergometer', draussen: 'Draußen' };

const EXERCISES = [
  { id: 'squat', name: 'Goblet Squat', base: 12, max: 15, weighted: true, unit: '',
    tip: 'Eine Hantel mit beiden Händen senkrecht vor der Brust halten und tief in die Hocke gehen. Fersen bleiben am Boden, die Brust bleibt oben.' },
  { id: 'pushup', name: 'Liegestütze', base: 10, max: null, unit: '',
    tip: 'Körper gerade wie ein Brett, Hände etwa schulterbreit. Brust bis kurz über den Boden senken, dann kräftig hochdrücken.' },
  { id: 'row', name: 'Kurzhantel-Rudern', base: 10, max: 15, weighted: true, unit: 'pro Arm',
    tip: 'Eine Hand und ein Knie auf einem Stuhl oder einer Bank abstützen. Die Hantel zur Hüfte ziehen, der Rücken bleibt gerade.' },
  { id: 'press', name: 'Schulterdrücken', base: 10, max: 15, weighted: true, unit: '',
    tip: 'Hanteln auf Schulterhöhe halten und gerade nach oben drücken. Bauch anspannen, kein Hohlkreuz.' },
  { id: 'lunge', name: 'Ausfallschritte', base: 8, max: 12, weighted: true, optionalWeight: true, unit: 'pro Bein',
    tip: 'Großer Schritt nach vorn, das hintere Knie Richtung Boden senken. Das vordere Knie bleibt über dem Fuß. Erst ohne Gewicht, später mit leichten Hanteln.' },
  { id: 'plank', name: 'Plank', base: 20, max: 60, step: 5, timed: true, unit: 'Sek.',
    tip: 'Auf den Unterarmen abstützen, Körper gerade von Kopf bis Fuß. Bauch und Po anspannen – und ruhig weiteratmen!' },
];
const EX = Object.fromEntries(EXERCISES.map(e => [e.id, e]));

const FOOD = [
  { id: 'fruehstueck', text: 'Frühstück ohne Nutella-Gebäck', sub: 'z. B. Vollkornbrot, Haferflocken oder Schoko-Quark' },
  { id: 'gemuese', text: 'Gemüse zum Mittagessen', sub: 'Salat, Rohkost oder eine Gemüsebeilage' },
  { id: 'teller', text: 'Ein Teller, kein Nachschlag', sub: '10 Minuten warten – oft bist du dann schon satt' },
  { id: 'abendessen', text: 'Abendessen ohne Nutella-Gebäck', sub: 'z. B. Brot mit Käse oder Ei, dazu Gemüse' },
  { id: 'portion', text: 'Portion vorher auf den Teller', sub: 'Nicht direkt aus der Packung essen' },
  { id: 'trinken', text: 'Nur Wasser oder Light-Getränk', sub: 'Keine normalen Softdrinks oder Säfte' },
];
const GOOD_FOOD_DAY = 5;

const IDEAS = [
  ['🍞 Frühstück', [
    'Vollkornbrot oder Vollkornsemmel mit Käse, Frischkäse, Schinken oder Ei',
    'Haferflocken mit Milch oder Joghurt und einer Banane oder Beeren',
    'Schoko-Quark: Magerquark + etwas Kakaopulver + 1 TL Honig. Schmeckt fast wie Nutella, macht aber lange satt.',
  ]],
  ['🍝 Mittagessen', [
    'Gemüse dazu: Salat, Tiefkühlgemüse oder einfach rohe Gurke oder Paprika auf dem Teller',
    'Ein normaler Teller – kein Nachschlag',
    'Frag deine Eltern, ob es öfter eine Gemüsebeilage geben kann',
  ]],
  ['🥪 Abendessen', [
    'Vollkornbrot mit Käse, Putenaufschnitt oder Ei, dazu Gurke, Paprika oder Tomate',
    'Rührei oder Spiegelei mit Brot',
    'Reste vom Mittagessen',
  ]],
  ['🍎 Snacks', [
    'Ein Stück Obst',
    'Ein Joghurt oder Skyr',
    'Eine kleine Handvoll Nüsse',
  ]],
];

/* ================= Speicher ================= */
function defaultState() {
  return {
    version: 1, profile: null,
    settings: { restSeconds: 90, sound: true, autoBackup: true },
    days: {}, weights: [], pushups: [], seenBadges: [],
    lastBackup: null, snooze: {}, timer: null,
  };
}

function sanitize(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  const p = s.profile;
  if (p && ISO_RE.test(p.startDate) && Number.isFinite(+p.startWeight)) {
    const g = Array.isArray(p.goals) ? p.goals.map(Number).filter(Number.isFinite) : [];
    d.profile = { startDate: p.startDate, startWeight: +p.startWeight, goals: (g.length === 3 ? g : [90, 80, 70]).sort((a, b) => b - a) };
  }
  if (s.settings && typeof s.settings === 'object') {
    const r = +s.settings.restSeconds;
    if (r >= 15 && r <= 600) d.settings.restSeconds = r;
    d.settings.sound = s.settings.sound !== false;
    d.settings.autoBackup = s.settings.autoBackup !== false;
  }
  if (s.days && typeof s.days === 'object') {
    for (const k of Object.keys(s.days)) if (ISO_RE.test(k) && s.days[k] && typeof s.days[k] === 'object') d.days[k] = s.days[k];
  }
  const list = (arr, key) => Array.isArray(arr)
    ? arr.filter(x => x && ISO_RE.test(x.date) && Number.isFinite(+x[key]))
        .map(x => ({ date: x.date, [key]: +x[key] }))
        .sort((a, b) => (a.date < b.date ? -1 : 1))
    : [];
  d.weights = list(s.weights, 'kg');
  d.pushups = list(s.pushups, 'count');
  if (Array.isArray(s.seenBadges)) d.seenBadges = s.seenBadges.filter(x => typeof x === 'string');
  if (typeof s.lastBackup === 'string' && ISO_RE.test(s.lastBackup)) d.lastBackup = s.lastBackup;
  if (s.snooze && typeof s.snooze === 'object') {
    for (const k of ['safety', 'backup', 'install']) if (ISO_RE.test(s.snooze[k])) d.snooze[k] = s.snooze[k];
  }
  const t = s.timer;
  if (t && typeof t === 'object' && ['rest', 'plank', 'warmup', 'cardio'].includes(t.kind) && Number.isFinite(+t.duration)) d.timer = t;
  return d;
}

function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE_KEY); } catch (e) { return defaultState(); }
  if (!raw) return defaultState();
  try { return sanitize(JSON.parse(raw)); }
  catch (e) {
    try { localStorage.setItem(STORE_KEY + '.kaputt', raw); } catch (_) { /* egal */ }
    return defaultState();
  }
}

let state = load();

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast('⚠️ Speichern hat nicht geklappt'); }
}

/* ================= Plan-Logik ================= */
const start = () => state.profile.startDate;
const goals = () => state.profile.goals;
const minDate = () => (start() < todayISO() ? start() : todayISO());
const dayType = s => DAY_TYPES[weekday(s)];
const planWeek = s => Math.floor(diffDays(start(), s) / 7) + 1;
const isEingew = s => diffDays(start(), s) < 14;
const setsFor = s => (isEingew(s) ? 2 : 3);
const cardioMin = (type, s) => (type === 'lang' ? (isEingew(s) ? 30 : 40) : (isEingew(s) ? 20 : 30));
function inclineSuggest(s) {
  const w = planWeek(s);
  return w <= 2 ? { v: 5, t: '5 %' } : w === 3 ? { v: 7, t: '6–7 %' } : { v: 8, t: '8–10 %' };
}

function dayData(s, create) {
  if (!state.days[s] && create) state.days[s] = {};
  return state.days[s] || null;
}
function kraftData(s, create) {
  const d = dayData(s, create);
  if (!d) return null;
  if (!d.kraft && create) d.kraft = { warmup: false, ex: {} };
  if (d.kraft && (!d.kraft.ex || typeof d.kraft.ex !== 'object')) d.kraft.ex = {};
  return d.kraft || null;
}
function cardioData(s, create) {
  const d = dayData(s, create);
  if (!d) return null;
  if (!d.cardio && create) d.cardio = { done: false };
  return d.cardio || null;
}
function rawExLog(s, id) {
  const k = state.days[s] && state.days[s].kraft;
  const l = k && k.ex && k.ex[id];
  return l && Array.isArray(l.sets) ? l : null;
}

// Letztes Training dieser Übung (vor dem Datum), bei dem mindestens ein Satz geschafft wurde
function prevExLog(id, s) {
  const dates = Object.keys(state.days).filter(d => d < s).sort();
  for (let i = dates.length - 1; i >= 0; i--) {
    const l = rawExLog(dates[i], id);
    if (l && l.sets.some(x => x && x.done)) return { date: dates[i], log: l };
  }
  return null;
}

// Zielvorschlag aus dem letzten Training: alles geschafft → steigern
function suggestion(id, s) {
  const ex = EX[id];
  const prev = prevExLog(id, s);
  if (!prev) {
    const hint = ex.weighted && !ex.optionalWeight
      ? { type: 'first', text: 'Erstes Mal: Nimm ein Gewicht, bei dem die letzten 2 Wiederholungen schwer, aber sauber sind.' }
      : null;
    return { target: ex.base, weight: null, hint, prev: null };
  }
  const l = prev.log, step = ex.step || 1;
  const lastTarget = Number(l.target) || ex.base;
  const weight = parseNum(l.weight);
  const allDone = l.sets.length > 0 && l.sets.every(x => x && x.done && Number(x.reps ?? lastTarget) >= lastTarget);
  let target = lastTarget, hint;
  if (allDone) {
    if (ex.max && lastTarget + step > ex.max) {
      if (ex.weighted) {
        target = ex.base;
        hint = { type: 'weight', text: weight
          ? `Maximum geschafft! Nimm heute etwas mehr Gewicht (+1–2 kg) und starte wieder mit ${ex.base} Wdh.`
          : `Maximum geschafft! Nimm jetzt leichte Hanteln dazu und starte wieder mit ${ex.base} Wdh.` };
      } else {
        target = ex.max;
        hint = { type: 'keep', text: `Stark – du hältst schon ${ex.max} Sekunden!` };
      }
    } else {
      target = lastTarget + step;
      hint = { type: 'up', text: ex.timed ? `⬆ ${step} Sekunden mehr als letztes Mal` : '⬆ 1 Wiederholung mehr als letztes Mal' };
    }
  } else {
    hint = { type: 'same', text: 'Gleiches Ziel wie letztes Mal – heute packst du es!' };
  }
  return { target, weight, hint, prev };
}

function exLog(s, id, create) {
  const k = kraftData(s, create);
  if (!k) return null;
  let l = k.ex[id];
  if (!l && create) {
    const sg = suggestion(id, s);
    l = k.ex[id] = { target: sg.target, weight: sg.weight, sets: [] };
  }
  if (!l) return null;
  if (!Array.isArray(l.sets)) l.sets = [];
  const n = setsFor(s);
  while (l.sets.length < n) l.sets.push({ reps: null, done: false });
  if (l.sets.length > n && !l.sets.slice(n).some(x => x && x.done)) l.sets.length = n;
  return l;
}

// Anzeige-Daten einer Übung, ohne etwas zu speichern
function exView(s, id) {
  const sg = suggestion(id, s);
  const l = rawExLog(s, id);
  const n = setsFor(s);
  const target = l ? (Number(l.target) || sg.target) : sg.target;
  const weight = l ? parseNum(l.weight) : sg.weight;
  const count = Math.max(n, l ? l.sets.length : 0);
  const sets = [];
  for (let i = 0; i < count; i++) {
    const x = l && l.sets[i];
    sets.push({ reps: x && x.reps != null ? Number(x.reps) : target, done: !!(x && x.done) });
  }
  return { target, weight, sets, sg };
}

function kraftCounts(s) {
  const n = setsFor(s);
  const k = state.days[s] && state.days[s].kraft;
  let done = 0;
  for (const ex of EXERCISES) {
    const l = rawExLog(s, ex.id);
    if (l) done += Math.min(n, l.sets.filter(x => x && x.done).length);
  }
  return { done, total: n * EXERCISES.length, warm: !!(k && k.warmup) };
}

function dayStatus(s) {
  const t = dayType(s);
  if (t === 'pause') return 'rest';
  if (t === 'kraft') {
    const c = kraftCounts(s);
    return c.done >= c.total ? 'done' : (c.done > 0 || c.warm) ? 'partial' : 'open';
  }
  const c = state.days[s] && state.days[s].cardio;
  return c && c.done ? 'done' : 'open';
}

function cardioMode(s) {
  const t = dayType(s);
  if (t === 'laufband' || t === 'ergometer') return t;
  const c = state.days[s] && state.days[s].cardio;
  return c && MODE_NAME[c.mode] ? c.mode : 'laufband';
}
function lastCardio(mode, s) {
  const dates = Object.keys(state.days).filter(d => d < s).sort();
  for (let i = dates.length - 1; i >= 0; i--) {
    const c = state.days[dates[i]].cardio;
    if (c && c.done && cardioMode(dates[i]) === mode) return c;
  }
  return null;
}

/* ---------- Essen ---------- */
function foodChecked(s, id) {
  if (id === 'fruehstueck' && weekday(s) === 0) return true; // Sonntag: Nutella erlaubt
  const d = state.days[s];
  return !!(d && d.food && d.food[id]);
}
const foodScore = s => FOOD.filter(f => foodChecked(s, f.id)).length;

/* ---------- Gewicht & Tests ---------- */
function setEntry(list, date, key, val) {
  const arr = state[list];
  const i = arr.findIndex(x => x.date === date);
  if (i >= 0) arr[i][key] = val; else arr.push({ date, [key]: val });
  arr.sort((a, b) => (a.date < b.date ? -1 : 1));
}
const curWeight = () => (state.weights.length ? state.weights[state.weights.length - 1].kg : state.profile.startWeight);
const lastWeighDate = () => (state.weights.length ? state.weights[state.weights.length - 1].date : null);
const lastPush = () => (state.pushups.length ? state.pushups[state.pushups.length - 1] : null);
const nextGoal = w => { const g = goals().find(x => x < w); return g == null ? null : g; };
function weighDue() { const l = lastWeighDate(); return !l || diffDays(l, todayISO()) >= 7; }
function pushDue() { const l = lastPush(); return !l || diffDays(l.date, todayISO()) >= 14; }

function goalProgress() {
  const w = curWeight(), g = nextGoal(w);
  if (g == null) return null;
  const cand = [state.profile.startWeight, ...goals()].filter(x => x > g);
  const from = cand.length ? Math.min(...cand) : w;
  const pct = from > g ? Math.min(1, Math.max(0, (from - w) / (from - g))) : 0;
  return { g, pct, remaining: w - g };
}

// Sicherheits-Check: über mehrere Wochen schneller als 1 kg pro Woche?
function fastLoss() {
  const t = todayISO();
  const from = addDays(t, -35), minD = addDays(start(), 14);
  const pts = state.weights.filter(p => p.date >= from && p.date >= minD && p.date <= t);
  if (pts.length < 3) return null;
  if (diffDays(pts[0].date, pts[pts.length - 1].date) < 21) return null;
  const xs = pts.map(p => diffDays(pts[0].date, p.date)), ys = pts.map(p => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  if (!den) return null;
  const perWeek = -(num / den) * 7;
  return perWeek > 1 ? perWeek : null;
}

/* ---------- Auswertung ---------- */
function stats() {
  const t = todayISO(), st = start();
  let run = 0, best = 0, total = 0, frun = 0, fbest = 0;
  for (let s = st; s <= t; s = addDays(s, 1)) {
    if (dayType(s) !== 'pause') {
      if (dayStatus(s) === 'done') { run++; total++; if (run > best) best = run; }
      else if (s !== t) run = 0;
    }
    if (foodScore(s) >= GOOD_FOOD_DAY) { frun++; if (frun > fbest) fbest = frun; }
    else if (s !== t) frun = 0;
  }
  let fullWeeks = 0;
  for (let b = st; b <= t; b = addDays(b, 7)) {
    let ok = true;
    for (let i = 0; i < 7 && ok; i++) {
      const s = addDays(b, i);
      if (dayType(s) === 'pause') continue;
      if (s > t || dayStatus(s) !== 'done') ok = false;
    }
    if (ok) fullWeeks++;
  }
  const minW = Math.min(state.profile.startWeight, ...state.weights.map(w => w.kg));
  const maxPush = state.pushups.reduce((m, p) => Math.max(m, p.count), 0);
  return { cur: run, best, total, foodCur: frun, foodBest: fbest, fullWeeks, minW, lost: state.profile.startWeight - minW, maxPush };
}

const BADGES = [
  { id: 'first', icon: '🚀', name: 'Erster Schritt', desc: 'Erstes Training geschafft', ok: S => S.total >= 1 },
  { id: 'week', icon: '📅', name: 'Volle Woche', desc: 'Alle Trainings einer Woche', ok: S => S.fullWeeks >= 1 },
  { id: 't10', icon: '💪', name: '10 Trainings', desc: '10 Trainings geschafft', ok: S => S.total >= 10 },
  { id: 'streak12', icon: '🔥', name: 'Ohne Lücke', desc: '12 Trainings in Folge', ok: S => S.best >= 12 },
  { id: 'food7', icon: '🥗', name: 'Ess-Profi', desc: '7 gute Ess-Tage in Folge', ok: S => S.foodBest >= 7 },
  { id: 'push30', icon: '🏅', name: '30 Liegestütze', desc: '30 am Stück beim Test', ok: S => S.maxPush >= 30 },
  { id: 'm5', icon: '⭐', name: '−5 kg', desc: '5 kg abgenommen', ok: S => S.lost >= 5 },
  { id: 'm10', icon: '🌟', name: '−10 kg', desc: '10 kg abgenommen', ok: S => S.lost >= 10 },
  { id: 't50', icon: '🦾', name: '50 Trainings', desc: '50 Trainings geschafft', ok: S => S.total >= 50 },
  { id: 'g0', icon: '🎯', name: () => `${fmtNum(goals()[0])} kg`, desc: 'Zwischenziel 1 erreicht', ok: S => S.minW <= goals()[0] },
  { id: 'g1', icon: '🏆', name: () => `${fmtNum(goals()[1])} kg`, desc: 'Zwischenziel 2 erreicht', ok: S => S.minW <= goals()[1] },
  { id: 'g2', icon: '👑', name: () => `${fmtNum(goals()[2])} kg`, desc: 'Endziel erreicht', ok: S => S.minW <= goals()[2] },
];
const badgeName = b => (typeof b.name === 'function' ? b.name() : b.name);

function checkBadges(silent) {
  if (!state.profile) return;
  const S = stats();
  const fresh = BADGES.filter(b => b.ok(S) && !state.seenBadges.includes(b.id));
  if (!fresh.length) return;
  fresh.forEach(b => state.seenBadges.push(b.id));
  save();
  if (!silent) fresh.forEach(b => toast(`${b.icon} Neues Abzeichen: ${badgeName(b)}`, 'badge'));
}

/* ================= Geräte-Infos ================= */
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
const snoozed = key => { const u = state.snooze[key]; return !!u && u > todayISO(); };

/* ================= Ton ================= */
let actx = null;
function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!actx) {
    try {
      actx = new AC();
      const b = actx.createBuffer(1, 1, 22050), src = actx.createBufferSource();
      src.buffer = b; src.connect(actx.destination); src.start(0);
    } catch (e) { actx = null; }
  } else if (actx.state === 'suspended') actx.resume().catch(() => {});
}
function beep(times = 3) {
  if (navigator.vibrate) { try { navigator.vibrate([200, 100, 200]); } catch (e) { /* egal */ } }
  if (!state.settings.sound || !actx) return;
  try {
    const t0 = actx.currentTime + 0.02;
    for (let i = 0; i < times; i++) {
      const o = actx.createOscillator(), g = actx.createGain(), at = t0 + i * 0.28;
      o.type = 'sine';
      o.frequency.value = i === times - 1 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.connect(g); g.connect(actx.destination);
      o.start(at); o.stop(at + 0.25);
    }
  } catch (e) { /* egal */ }
}

/* ================= Timer ================= */
let tickHandle = null, wakeLock = null;
const KRAFT_TIMERS = ['rest', 'plank', 'warmup'];
const timerIs = (kind, date) => !!(state.timer && state.timer.kind === kind && state.timer.ref && state.timer.ref.date === date);

function startTimer(t) {
  state.timer = { kind: t.kind, label: t.label, duration: t.duration, ref: t.ref || {}, endAt: Date.now() + t.duration * 1000, remaining: null };
  save();
  ensureTick();
  if (KRAFT_TIMERS.includes(t.kind)) requestWake();
  renderTimer();
}
function timerRemaining() {
  const t = state.timer;
  if (!t) return 0;
  return t.endAt ? Math.max(0, (t.endAt - Date.now()) / 1000) : (t.remaining || 0);
}
function pauseTimer() {
  const t = state.timer;
  if (!t || !t.endAt) return;
  t.remaining = timerRemaining(); t.endAt = null;
  save(); render();
}
function resumeTimer() {
  const t = state.timer;
  if (!t || t.endAt) return;
  t.endAt = Date.now() + (t.remaining || 0) * 1000; t.remaining = null;
  save(); ensureTick(); render();
}
function stopTimer() { state.timer = null; save(); releaseWake(); render(); }
function ensureTick() { if (!tickHandle) tickHandle = setInterval(tick, 250); }
function tick() {
  const t = state.timer;
  if (!t) { clearInterval(tickHandle); tickHandle = null; return; }
  if (t.endAt && Date.now() >= t.endAt) finishTimer(false);
  else updateTimerDisplay();
}
function finishTimer(silent) {
  const t = state.timer;
  if (!t) return;
  state.timer = null;
  releaseWake();
  if (!silent) beep();
  const r = t.ref || {};
  if (t.kind === 'rest') {
    save();
    if (!silent) toast("Pause vorbei – weiter geht's! 💪");
    renderTimer();
    return;
  }
  if (t.kind === 'plank' && r.date) {
    mutate(r.date, () => {
      const l = exLog(r.date, 'plank', true), st = l.sets[r.idx];
      if (st) { st.done = true; st.reps = t.duration; }
    });
    if (!silent) maybeRest(r.date);
  } else if (t.kind === 'warmup' && r.date) {
    mutate(r.date, () => { kraftData(r.date, true).warmup = true; });
    if (!silent) toast('Aufgewärmt – los geht’s mit den Übungen!');
  } else if (t.kind === 'cardio' && r.date) {
    mutate(r.date, () => {
      const c = cardioData(r.date, true);
      c.done = true; c.minutes = Math.round(t.duration / 60);
    });
  } else { save(); render(); }
}
function maybeRest(date) {
  if (date !== todayISO()) return;
  const c = kraftCounts(date);
  if (c.done >= c.total) return;
  startTimer({ kind: 'rest', label: 'Pause', duration: state.settings.restSeconds, ref: { date } });
}
async function requestWake() {
  try {
    if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { wakeLock = null; }
}
function releaseWake() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

function renderTimer() {
  const bar = $('#timerbar');
  const t = state.timer;
  const hide = !t || !state.profile || (ui.tab === 'heute' && t.kind === 'cardio' && t.ref && t.ref.date === ui.date);
  if (hide) { bar.hidden = true; bar.innerHTML = ''; return; }
  const paused = !t.endAt;
  const btns = t.kind === 'rest'
    ? `<button class="tb-btn" data-action="timer-add">+15 s</button><button class="tb-btn primary" data-action="timer-skip">Weiter</button>`
    : `${paused ? '<button class="tb-btn primary" data-action="timer-resume" aria-label="Fortsetzen">▶</button>' : '<button class="tb-btn" data-action="timer-pause" aria-label="Pausieren">❚❚</button>'}<button class="tb-btn" data-action="timer-stop" aria-label="Abbrechen">✕</button>`;
  bar.hidden = false;
  bar.innerHTML = `<div class="tb-prog"><i></i></div>
    <div class="tb-main"><div class="tb-label">${esc(t.label)}${paused ? ' · pausiert' : ''}</div><div class="tb-time" id="tb-time"></div></div>
    <div class="tb-actions">${btns}</div>`;
  updateTimerDisplay();
}
function updateTimerDisplay() {
  const t = state.timer;
  if (!t) return;
  const rem = timerRemaining(), frac = t.duration ? rem / t.duration : 0;
  const el = document.getElementById('tb-time');
  if (el) el.textContent = fmtClock(rem);
  const pr = document.querySelector('#timerbar .tb-prog i');
  if (pr) pr.style.width = `${(100 * (1 - frac)).toFixed(1)}%`;
  const big = document.getElementById('big-time');
  if (big) big.textContent = fmtClock(rem);
  const br = document.getElementById('big-ring');
  if (br) br.setAttribute('stroke-dashoffset', (Number(br.dataset.c) * (1 - frac)).toFixed(2));
}

/* ================= Hinweise ================= */
const toastQ = [];
let toastBusy = false;
function toast(msg, kind = '') {
  toastQ.push({ msg, kind });
  if (!toastBusy) nextToast();
}
function nextToast() {
  const el = $('#toast');
  const t = toastQ.shift();
  if (!t) { toastBusy = false; return; }
  toastBusy = true;
  el.textContent = t.msg;
  el.className = `toast ${t.kind}`;
  void el.offsetWidth;
  el.classList.add('show');
  setTimeout(() => { el.classList.remove('show'); setTimeout(nextToast, 330); }, 2400);
}
function confetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#3ddc97', '#ffb547', '#7ab2ff', '#ff7aa8', '#f3f5f8'];
  for (let i = 0; i < 40; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.35}s`;
    p.style.setProperty('--dx', `${Math.random() * 160 - 80}px`);
    p.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2600);
}
function celebrate(msg) { toast(msg, 'celebrate'); confetti(); }

/* ================= Bausteine ================= */
const ICON = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  chevR: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
};

function ring(v, total, label, cls = '') {
  const r = 22, C = 2 * Math.PI * r, p = total ? Math.min(1, v / total) : 0;
  const fg = p > 0 ? `<circle cx="26" cy="26" r="${r}" class="ring-fg" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - p)).toFixed(2)}" transform="rotate(-90 26 26)"/>` : '';
  return `<div class="ring ${cls}"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" class="ring-bg"/>${fg}</svg><span>${label}</span></div>`;
}

function banner(icon, title, text, actions = '', cls = '') {
  return `<div class="banner ${cls}"><div class="banner-icon">${icon}</div><div class="banner-body"><b>${title}</b><p>${text}</p>${actions}</div></div>`;
}
function quickInput(id, unit, ph, action) {
  return `<div class="quick"><span class="input-unit"><input id="${id}" inputmode="${unit === 'kg' ? 'decimal' : 'numeric'}" placeholder="${ph}" enterkeyhint="done" autocomplete="off"><span>${unit}</span></span><button class="btn primary small" data-action="${action}">Speichern</button></div>`;
}
const snoozeBtn = (key, days, label) => `<div class="banner-actions"><button class="btn small ghost" data-action="snooze" data-key="${key}" data-days="${days}">${label}</button></div>`;
const safetyBanner = (fl, withSnooze) => banner('💛', 'Kurz aufpassen',
  `Du nimmst gerade im Schnitt ${fmtNum(fl)} kg pro Woche ab – mehr als 1 kg. Dein Körper wächst noch, also iss bitte nicht zu wenig: drei richtige Mahlzeiten mit genug Eiweiß. Wenn du unsicher bist, sprich mit deinen Eltern oder deinem Arzt.`,
  withSnooze ? snoozeBtn('safety', 7, 'Verstanden') : '', 'warm');

function dayHeader(title) {
  const s = ui.date, t = todayISO(), isToday = s === t;
  const name = isToday ? title : s === addDays(t, -1) ? 'Gestern' : WD_LONG[weekday(s)];
  return `<header class="head">
    <div><div class="eyebrow">${isToday ? fmtLong(s) : fmtDay(s)}</div><h1>${name}</h1></div>
    <div class="head-nav">
      ${isToday ? '' : '<button class="pill" data-action="goto-today">Heute</button>'}
      <button class="nav-btn" data-action="day-prev" aria-label="Einen Tag zurück" ${s <= minDate() ? 'disabled' : ''}>${ICON.chevL}</button>
      <button class="nav-btn" data-action="day-next" aria-label="Einen Tag vor" ${s >= t ? 'disabled' : ''}>${ICON.chevR}</button>
    </div>
  </header>`;
}

/* ================= Seite: Heute ================= */
function weekStrip(s) {
  const mon = mondayOf(s), t = todayISO(), mn = minDate();
  let h = '<div class="week">';
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), type = dayType(d);
    let st = d < start() ? 'before' : d > t ? 'future' : dayStatus(d);
    if (st === 'open' && d < t) st = 'missed';
    const mark = st === 'done' ? ICON.check : `<span>${TYPES[type].icon}</span>`;
    const dis = d > t || d < mn;
    h += `<button class="wd st-${st}${d === s ? ' sel' : ''}${d === t ? ' today' : ''}" data-action="select-day" data-date="${d}" ${dis ? 'disabled' : ''} aria-label="${fmtLong(d)}">
      <span class="wd-name">${WD_SHORT[weekday(d)]}</span><span class="wd-mark">${mark}</span><span class="wd-num">${parseISO(d).getDate()}</span></button>`;
  }
  return h + '</div>';
}

function banners() {
  const t = todayISO(), out = [];
  if (isIOS() && !isStandalone() && !snoozed('install')) {
    out.push(banner('📲', 'Als App installieren', 'Tippe in Safari auf <b>Teilen</b> → <b>Zum Home-Bildschirm</b>. Safari und die App speichern getrennt – mach vorher unter „Mehr“ ein Backup und lade es in der App.', snoozeBtn('install', 30, 'Ausblenden')));
  }
  const fl = fastLoss();
  if (fl && !snoozed('safety')) out.push(safetyBanner(fl, true));
  if (weighDue()) out.push(banner('⚖️', 'Wiege-Tag!', 'Am besten morgens nach dem Klo, immer auf derselben Waage.', quickInput('qw', 'kg', 'z. B. 105,2', 'quick-weight')));
  if (dayType(t) === 'kraft' && pushDue()) out.push(banner('💪', 'Liegestütz-Test', 'Wie viele saubere Liegestütze schaffst du am Stück? Mach den Test ausgeruht, am besten vor dem Training.', quickInput('qp', 'Stück', 'z. B. 22', 'quick-push')));
  const backupDue = state.lastBackup ? diffDays(state.lastBackup, t) >= 21 : diffDays(start(), t) >= 7;
  if (backupDue && !snoozed('backup')) {
    out.push(banner('💾', 'Zeit für ein Backup', 'Deine Daten sind nur auf diesem Handy gespeichert. Sichere sie ab und zu in der Dateien-App.',
      `<div class="banner-actions"><button class="btn small primary" data-action="export">Backup speichern</button><button class="btn small ghost" data-action="snooze" data-key="backup" data-days="7">Später</button></div>`));
  }
  return out.join('');
}

function foodMini(s) {
  const sc = foodScore(s);
  return `<button class="card mini" data-action="tab" data-tab="essen">
    <span class="mi-ic">🥗</span>
    <span class="mi-t"><b>Essen ${s === todayISO() ? 'heute' : 'an diesem Tag'}</b><span>${sc} von ${FOOD.length} Punkten geschafft</span></span>
    ${ring(sc, FOOD.length, sc, 'sm')}
    <span class="chev">${ICON.chevR}</span>
  </button>`;
}

function renderHeute() {
  const s = ui.date, t = todayISO(), S = stats();
  let h = dayHeader('Heute');
  if (start() > t) {
    h += `<section class="card hero"><div class="eyebrow">📅 Bald geht's los</div><h2>Dein Plan startet am ${fmtLong(start())}</h2>
      <p class="muted mt8">Bis dahin kannst du schon die Essens-Checkliste ausprobieren. Den Start kannst du unter „Mehr“ ändern.</p></section>`;
    return h + foodMini(s);
  }
  h += weekStrip(s);
  const lost = state.profile.startWeight - curWeight();
  h += `<div class="chips">
    <span class="chip">📅 Woche <b>${planWeek(s)}</b>${isEingew(s) ? ' · Eingewöhnung' : ''}</span>
    <span class="chip">🔥 <b>${S.cur}</b> in Folge</span>
    ${lost > 0.05 ? `<span class="chip">⚖️ <b>−${fmtNum(lost)}</b> kg</span>` : ''}
  </div>`;
  if (s === t) h += banners();
  const type = dayType(s);
  h += type === 'kraft' ? kraftCard(s) : type === 'pause' ? pauseCard(s) : cardioCard(s, type);
  h += foodMini(s);
  return h;
}

function kraftCard(s) {
  const n = setsFor(s), c = kraftCounts(s), isToday = s === todayISO();
  const k = state.days[s] && state.days[s].kraft, warm = !!(k && k.warmup);
  const done = c.done >= c.total;
  const warmRunning = timerIs('warmup', s);
  let h = `<section class="card hero ${done ? 'is-done' : ''}">
    <div class="hero-top">
      <div><div class="eyebrow">${TYPES.kraft.icon} Krafttraining</div><h2>${done ? 'Training geschafft! 💪' : 'Ganzkörper-Kraft'}</h2></div>
      ${ring(c.done, c.total, `${c.done}/${c.total}`)}
    </div>
    <p class="muted small">${n} Sätze pro Übung${isEingew(s) ? ' (Eingewöhnung)' : ''} · ${fmtClock(state.settings.restSeconds)} Min Pause zwischen den Sätzen</p>
    <div class="warm ${warm ? 'done' : ''}">
      <button class="check" data-action="warmup-toggle" data-date="${s}" aria-label="Aufwärmen abhaken">${ICON.check}</button>
      <div class="warm-text"><b>Aufwärmen</b><span>5 Min locker auf dem Ergometer</span></div>
      ${!warm && isToday ? `<button class="btn small ghost" data-action="warmup-timer" data-date="${s}">${warmRunning ? 'läuft …' : '▶ 5:00'}</button>` : ''}
    </div>
  </section>`;
  for (const ex of EXERCISES) h += exCard(s, ex);
  return h;
}

function exCard(s, ex) {
  const v = exView(s, ex.id), isToday = s === todayISO();
  const allDone = v.sets.every(x => x.done);
  const targetTxt = ex.timed ? `${v.sets.length} × ${v.target} Sek.` : `${v.sets.length} × ${v.target}${ex.unit ? ` ${ex.unit}` : ''}`;
  const prev = v.sg.prev;
  let lastTxt = '';
  if (prev) {
    const reps = prev.log.sets.filter(x => x && x.done).map(x => Number(x.reps ?? prev.log.target));
    const w = parseNum(prev.log.weight);
    lastTxt = `Letztes Mal (${fmtShort(prev.date)}): ${reps.join(' · ')}${ex.timed ? ' Sek.' : ' Wdh.'}${w ? ` mit ${fmtNum(w)} kg` : ''}`;
  }
  const hint = v.sg.hint;
  const plankIdx = timerIs('plank', s) ? state.timer.ref.idx : -1;
  const sets = v.sets.map((x, i) => `
    <div class="set ${x.done ? 'done' : ''}">
      <span class="set-n">Satz ${i + 1}</span>
      <div class="stepper">
        <button data-action="reps" data-d="-1" data-date="${s}" data-ex="${ex.id}" data-i="${i}" aria-label="weniger">−</button>
        <span class="val">${x.reps}${ex.timed ? '<small> s</small>' : ''}</span>
        <button data-action="reps" data-d="1" data-date="${s}" data-ex="${ex.id}" data-i="${i}" aria-label="mehr">+</button>
      </div>
      ${ex.timed && !x.done && isToday ? `<button class="btn small ghost play" data-action="plank-start" data-date="${s}" data-i="${i}">${plankIdx === i ? 'läuft' : '▶'}</button>` : ''}
      <button class="check" data-action="set" data-date="${s}" data-ex="${ex.id}" data-i="${i}" aria-label="Satz ${i + 1} abhaken">${ICON.check}</button>
    </div>`).join('');
  const weightRow = ex.weighted
    ? `<label class="wrow"><span>${ex.id === 'squat' ? 'Hantelgewicht' : 'Gewicht pro Hantel'}</span><span class="input-unit sm"><input data-input="exweight" data-date="${s}" data-ex="${ex.id}" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${v.weight != null ? fmtNum(v.weight) : ''}" placeholder="${ex.optionalWeight ? 'ohne' : '–'}"><span>kg</span></span></label>`
    : '';
  return `<section class="card ex ${allDone ? 'is-done' : ''}">
    <div class="ex-head"><h3>${ex.name}</h3><span class="target">${targetTxt}</span></div>
    ${hint ? `<div class="hint hint-${hint.type}">${esc(hint.text)}</div>` : ''}
    ${lastTxt ? `<div class="last">${esc(lastTxt)}</div>` : ''}
    <details class="tip" data-tip="${ex.id}" ${ui.openTips.has(ex.id) ? 'open' : ''}><summary>So geht's</summary><p>${ex.tip}</p></details>
    ${weightRow}
    <div class="sets">${sets}</div>
  </section>`;
}

function pauseCard(s) {
  const d = state.days[s], walk = !!(d && d.walk), nx = dayType(addDays(s, 1));
  return `<section class="card hero rest">
    <div class="eyebrow">😴 Pause</div>
    <h2>Erholungstag</h2>
    <p class="muted mt8">Heute kein Training. Deine Muskeln werden in der Pause stärker – das gehört dazu!</p>
    <button class="toggle-row ${walk ? 'on' : ''}" data-action="walk" data-date="${s}">
      <span class="check">${ICON.check}</span>
      <span><b>Bonus: Spaziergang gemacht</b><small>Lockere Bewegung an der frischen Luft</small></span>
    </button>
    <div class="next">Morgen: ${TYPES[nx].icon} ${TYPES[nx].name}</div>
  </section>`;
}

function cardioField(s, f, label, unit, value) {
  return `<label><span class="lbl">${label}</span><span class="input-unit"><input data-input="cardio" data-date="${s}" data-field="${f}" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${value}" placeholder="–">${unit ? `<span>${unit}</span>` : ''}</span></label>`;
}

function bigTimer() {
  const t = state.timer, rem = timerRemaining(), r = 70, C = 2 * Math.PI * r;
  const frac = t.duration ? rem / t.duration : 0;
  return `<div class="big-timer"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="${r}" class="ring-bg"/><circle id="big-ring" data-c="${C.toFixed(2)}" cx="80" cy="80" r="${r}" class="ring-fg" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(2)}" transform="rotate(-90 80 80)"/></svg>
    <div class="bt-text"><b id="big-time">${fmtClock(rem)}</b><span>${t.endAt ? 'läuft' : 'pausiert'}</span></div></div>`;
}

function cardioCard(s, type) {
  const c = (state.days[s] && state.days[s].cardio) || {};
  const mode = cardioMode(s), min = cardioMin(type, s), isToday = s === todayISO();
  const active = timerIs('cardio', s);
  const prev = lastCardio(mode, s), inc = inclineSuggest(s);
  const tips = {
    laufband: ['Zügig gehen statt joggen – das schont deine Knie', 'Tempo ca. 5 km/h', `Steigung diese Woche: ${inc.t}`, 'Nicht am Geländer festhalten'],
    ergometer: ['Mittleres Tempo: Du kannst noch reden, bist aber leicht außer Atem', 'Perfekt, um nebenbei eine Serie oder YouTube zu schauen'],
    draussen: ['Radtour, Schwimmen oder zügig spazieren gehen', 'Mit Freunden macht es mehr Spaß', 'Tempo so, dass du leicht außer Atem bist'],
  }[mode];
  const val = (f, fb) => (c[f] != null ? fmtNum(c[f]) : fb != null ? fmtNum(fb) : '');
  let fields = '';
  if (mode === 'laufband') {
    fields = `<div class="fields">${cardioField(s, 'speed', 'Tempo', 'km/h', val('speed', prev && prev.speed != null ? prev.speed : 5))}${cardioField(s, 'incline', 'Steigung', '%', val('incline', prev && prev.incline != null ? Math.max(Number(prev.incline) || 0, inc.v) : inc.v))}</div>`;
  } else if (mode === 'ergometer') {
    fields = `<div class="fields one">${cardioField(s, 'level', 'Stufe / Widerstand (optional)', '', val('level', prev ? prev.level : null))}</div>`;
  }
  const seg = type === 'lang'
    ? `<div class="seg">${Object.keys(MODE_NAME).map(m => `<button class="${m === mode ? 'on' : ''}" data-action="cardio-mode" data-date="${s}" data-mode="${m}" ${c.done ? 'disabled' : ''}>${MODE_NAME[m]}</button>`).join('')}</div>`
    : '';
  let bottom;
  if (c.done) {
    const extra = [];
    if (mode === 'laufband' && c.speed != null) extra.push(`${fmtNum(c.speed)} km/h`);
    if (mode === 'laufband' && c.incline != null) extra.push(`${fmtNum(c.incline)} % Steigung`);
    if (mode === 'ergometer' && c.level != null) extra.push(`Stufe ${fmtNum(c.level)}`);
    bottom = `<div class="done-box"><span class="check-sm">${ICON.check}</span><span><b>${fmtNum(c.minutes || min)} Min geschafft</b>${extra.length ? `<small>${extra.join(' · ')}</small>` : ''}</span><button class="btn small ghost" data-action="cardio-undo" data-date="${s}">Rückgängig</button></div>`;
  } else if (active) {
    bottom = `${bigTimer()}<div class="actions two">${state.timer.endAt ? '<button class="btn" data-action="timer-pause">❚❚ Pause</button>' : '<button class="btn primary" data-action="timer-resume">▶ Weiter</button>'}<button class="btn ghost" data-action="timer-stop">Abbrechen</button></div>
      <button class="btn ghost block mt8" data-action="cardio-done" data-date="${s}">Schon fertig – abhaken</button>`;
  } else {
    bottom = `<div class="actions">${isToday ? `<button class="btn primary big" data-action="cardio-start" data-date="${s}">▶ Timer starten · ${min} Min</button>` : ''}<button class="btn ${isToday ? 'ghost' : 'primary'} block" data-action="cardio-done" data-date="${s}">${isToday ? 'Ohne Timer abhaken' : 'Als erledigt abhaken'}</button></div>`;
  }
  return `<section class="card hero ${c.done ? 'is-done' : ''}">
    <div class="eyebrow">${TYPES[type].icon} Ausdauer</div>
    <h2>${type === 'lang' ? 'Lange Ausdauer' : TYPES[type].name}</h2>
    <div class="cardio-target">${min}<small> Min</small></div>
    ${isEingew(s) ? '<p class="muted small">Eingewöhnung: etwas kürzer als später</p>' : ''}
    ${seg}
    <ul class="tips">${tips.map(x => `<li>${x}</li>`).join('')}</ul>
    ${c.done ? '' : fields}
    ${bottom}
  </section>`;
}

/* ================= Seite: Essen ================= */
function renderEssen() {
  const s = ui.date, sc = foodScore(s), S = stats(), sunday = weekday(s) === 0;
  const msg = sc === FOOD.length ? 'Perfekter Tag! 🎉' : sc >= GOOD_FOOD_DAY ? 'Starker Tag! 💪' : sc >= 3 ? 'Läuft!' : sc >= 1 ? 'Guter Anfang!' : 'Neuer Tag, neue Chance!';
  let h = dayHeader('Essen');
  h += `<section class="card hero food-hero">${ring(sc, FOOD.length, `${sc}/${FOOD.length}`, 'big')}
    <div><h2>${msg}</h2><p class="muted small">🥗 ${S.foodCur} ${S.foodCur === 1 ? 'guter Ess-Tag' : 'gute Ess-Tage'} in Folge<br>Ab ${GOOD_FOOD_DAY} von ${FOOD.length} Punkten zählt der Tag.</p></div></section>`;
  h += '<section class="card list">';
  for (const f of FOOD) {
    const on = foodChecked(s, f.id), locked = sunday && f.id === 'fruehstueck';
    h += `<button class="toggle-row ${on ? 'on' : ''}" data-action="food" data-date="${s}" data-id="${f.id}" ${locked ? 'disabled' : ''}>
      <span class="check">${ICON.check}</span>
      <span><b>${locked ? 'Sonntag: Nutella zum Frühstück erlaubt 😋' : f.text}</b><small>${locked ? 'Zählt trotzdem als geschafft' : f.sub}</small></span>
    </button>`;
  }
  h += '</section>';
  h += '<h3 class="section-title">Essensideen</h3>';
  IDEAS.forEach(([title, items], i) => {
    h += `<details class="card idea" data-tip="idea${i}" ${ui.openTips.has(`idea${i}`) ? 'open' : ''}><summary>${title}</summary><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></details>`;
  });
  h += `<div class="note">📺 Beim Essen etwas schauen ist okay. Tu dir die Portion aber vorher auf den Teller – dann merkst du, wie viel du isst.</div>`;
  return h;
}

/* ================= Seite: Fortschritt ================= */
function weightChart() {
  const pts = state.weights;
  if (!pts.length) return '<p class="muted small chart-note">Noch keine Einträge.</p>';
  const W = 340, H = 180, L = 34, R = 46, T = 12, B = 24;
  const ws = pts.map(p => p.kg), ng = nextGoal(ws[ws.length - 1]);
  let hi = Math.max(...ws) + 1, lo = Math.min(...ws) - 1;
  if (ng != null) lo = Math.min(lo, ng - 1);
  const span = hi - lo, step = span <= 8 ? 2 : span <= 20 ? 5 : 10;
  hi = Math.ceil(hi / step) * step;
  lo = Math.floor(lo / step) * step;
  const t0 = parseISO(pts[0].date).getTime();
  let t1 = parseISO(pts[pts.length - 1].date).getTime();
  if (t1 - t0 < 7 * 864e5) t1 = t0 + 7 * 864e5;
  const x = t => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const y = v => T + ((hi - v) / (hi - lo)) * (H - T - B);
  let g = '';
  for (let v = lo; v <= hi + 1e-9; v += step) {
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/><text x="${L - 6}" y="${(y(v) + 3.5).toFixed(1)}" class="axis" text-anchor="end">${fmtNum(v)}</text>`;
  }
  for (const gl of goals()) {
    if (gl >= lo && gl <= hi) g += `<line x1="${L}" x2="${W - R}" y1="${y(gl).toFixed(1)}" y2="${y(gl).toFixed(1)}" class="goal-line"/><text x="${W - R + 5}" y="${(y(gl) + 3.5).toFixed(1)}" class="goal-label">${fmtNum(gl)} kg</text>`;
  }
  const P = pts.map(p => [x(parseISO(p.date).getTime()), y(p.kg)]);
  const line = P.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = P.length > 1 ? `<path d="${line} L${P[P.length - 1][0].toFixed(1)} ${H - B} L${P[0][0].toFixed(1)} ${H - B} Z" fill="url(#wgrad)"/>` : '';
  const dots = P.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === P.length - 1 ? 4.5 : 3}" class="dot${i === P.length - 1 ? ' last' : ''}"/>`).join('');
  const xl = `<text x="${L}" y="${H - 6}" class="axis">${fmtShort(pts[0].date)}</text>` + (pts.length > 1 ? `<text x="${W - R}" y="${H - 6}" class="axis" text-anchor="end">${fmtShort(pts[pts.length - 1].date)}</text>` : '');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Gewichtsverlauf">
    <defs><linearGradient id="wgrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3ddc97" stop-opacity=".3"/><stop offset="1" stop-color="#3ddc97" stop-opacity="0"/></linearGradient></defs>
    ${g}${area}${P.length > 1 ? `<path d="${line}" class="wline"/>` : ''}${dots}${xl}</svg>
    ${pts.length < 2 ? '<p class="muted small center chart-note">Trag nächste Woche wieder dein Gewicht ein – dann siehst du hier deinen Verlauf.</p>' : ''}`;
}

function pushChart() {
  const pts = state.pushups.slice(-8);
  if (!pts.length) return '<p class="muted small chart-note">Noch kein Test eingetragen.</p>';
  const W = 340, H = 150, L = 6, R = 6, T = 20, B = 22, goal = 30;
  const mx = Math.max(goal, ...pts.map(p => p.count)) * 1.12;
  const slot = (W - L - R) / Math.max(pts.length, 4), bw = Math.min(34, slot * 0.6);
  const y = v => T + (1 - v / mx) * (H - T - B);
  let h = `<line x1="${L}" x2="${W - R}" y1="${y(goal).toFixed(1)}" y2="${y(goal).toFixed(1)}" class="goal-line"/><text x="${W - R}" y="${(y(goal) - 5).toFixed(1)}" class="goal-label" text-anchor="end">Ziel 30</text>`;
  pts.forEach((p, i) => {
    const cx = L + slot * i + slot / 2, top = y(p.count);
    h += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, H - B - top).toFixed(1)}" rx="6" class="barr${i === pts.length - 1 ? ' last' : ''}"/>
      <text x="${cx.toFixed(1)}" y="${(top - 5).toFixed(1)}" class="bar-val" text-anchor="middle">${p.count}</text>
      <text x="${cx.toFixed(1)}" y="${H - 6}" class="axis" text-anchor="middle">${fmtShort(p.date)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="Liegestütz-Tests">${h}</svg>`;
}

function historyList(kind) {
  const arr = state[kind];
  if (!arr.length) return '';
  const showAll = kind === 'weights' ? ui.allWeights : ui.allPush;
  const idx = arr.map((_, i) => i).reverse();
  const rows = (showAll ? idx : idx.slice(0, 4)).map(i => {
    const p = arr[i];
    let val, delta = '';
    if (kind === 'weights') {
      val = fmtKg(p.kg);
      if (i > 0) {
        const d = p.kg - arr[i - 1].kg;
        delta = `<span class="hdelta ${d < 0 ? 'good' : ''}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmtNum(Math.abs(d))}</span>`;
      }
    } else val = `${p.count} Stück`;
    return `<div class="hist-row"><span class="hd">${fmtShort(p.date)}</span><span class="hv">${val}</span>${delta}<button class="del" data-action="entry-del" data-kind="${kind}" data-date="${p.date}" aria-label="Eintrag löschen">×</button></div>`;
  }).join('');
  const more = arr.length > 4 ? `<button class="link-btn" data-action="toggle-hist" data-kind="${kind}">${showAll ? 'Weniger anzeigen' : `Alle ${arr.length} Einträge anzeigen`}</button>` : '';
  return `<div class="hist">${rows}</div>${more}`;
}

function badgesCard(S) {
  const has = b => state.seenBadges.includes(b.id) || b.ok(S);
  const got = BADGES.filter(has).length;
  return `<section class="card"><div class="card-title"><h2>🏅 Abzeichen</h2><span>${got} von ${BADGES.length}</span></div>
    <div class="badges">${BADGES.map(b => `<div class="badge ${has(b) ? 'got' : 'locked'}"><div class="bi">${b.icon}</div><b>${badgeName(b)}</b><small>${b.desc}</small></div>`).join('')}</div></section>`;
}

function renderFortschritt() {
  const S = stats(), t = todayISO(), p = state.profile;
  const w = curWeight(), lost = p.startWeight - w, gp = goalProgress();
  const wDue = weighDue(), lp = lastPush(), pDue = pushDue(), fl = fastLoss();
  let h = `<header class="head"><div><div class="eyebrow">Seit ${fmtDay(p.startDate)}${t >= p.startDate ? ` · Woche ${planWeek(t)}` : ''}</div><h1>Fortschritt</h1></div></header>`;
  h += `<div class="stats3"><div class="stat"><b>${S.total}</b><span>Trainings</span></div><div class="stat"><b>${S.cur}</b><span>in Folge 🔥</span></div><div class="stat"><b>${S.best}</b><span>Rekord-Serie</span></div></div>`;
  if (fl) h += safetyBanner(fl, false);

  h += `<section class="card">
    <div class="card-title"><h2>⚖️ Gewicht</h2><span class="${wDue ? 'due' : ''}">${wDue ? 'Heute wiegen!' : `Nächstes Wiegen: ${fmtDay(addDays(lastWeighDate(), 7))}`}</span></div>
    <div class="big-num">${fmtNum(w)}<small> kg</small></div>
    <div class="delta ${lost > 0.05 ? 'good' : ''}">${lost > 0.05 ? `−${fmtKg(lost)} seit Start 🎉` : lost < -0.05 ? `+${fmtKg(-lost)} seit Start · Schwankungen sind normal` : 'Dein Startgewicht'}</div>
    ${gp ? `<div class="goal"><div class="goal-row"><span>Nächstes Ziel: <b>${fmtKg(gp.g)}</b></span><span>noch ${fmtKg(gp.remaining)}</span></div><div class="bar"><i style="width:${(gp.pct * 100).toFixed(1)}%"></i></div></div>` : '<div class="goal"><b>👑 Alle Ziele erreicht!</b></div>'}
    <div class="goal-chips">${goals().map((g, i) => `<span class="gchip ${S.minW <= g ? 'on' : ''}">${S.minW <= g ? '✓ ' : ''}${['Ziel 1', 'Ziel 2', 'Endziel'][i]}: ${fmtNum(g)} kg</span>`).join('')}</div>
    ${weightChart()}
    <div class="entry"><span class="input-unit"><input id="w-kg" inputmode="decimal" placeholder="Neues Gewicht" enterkeyhint="done" autocomplete="off"><span>kg</span></span><button class="btn primary" data-action="weight-save">Speichern</button></div>
    <label class="entry-date"><span>Datum</span><input id="w-date" type="date" value="${t}" max="${t}"></label>
    ${historyList('weights')}
  </section>`;

  h += `<section class="card">
    <div class="card-title"><h2>💪 Liegestütz-Test</h2><span class="${pDue ? 'due' : ''}">${pDue ? 'Test fällig!' : `Nächster Test: ${fmtDay(addDays(lp.date, 14))}`}</span></div>
    <p class="muted small mt8">Alle zwei Wochen: so viele saubere Liegestütze am Stück wie möglich.</p>
    <div class="stats3 inner"><div class="stat"><b>${lp ? lp.count : '–'}</b><span>Letzter Test</span></div><div class="stat"><b>${S.maxPush || '–'}</b><span>Rekord</span></div><div class="stat"><b>30</b><span>Ziel</span></div></div>
    ${pushChart()}
    <div class="entry"><span class="input-unit"><input id="p-count" inputmode="numeric" placeholder="Anzahl" enterkeyhint="done" autocomplete="off"><span>Stück</span></span><button class="btn primary" data-action="push-save">Speichern</button></div>
    <label class="entry-date"><span>Datum</span><input id="p-date" type="date" value="${t}" max="${t}"></label>
    ${historyList('pushups')}
  </section>`;

  h += badgesCard(S);
  return h;
}

/* ================= Seite: Mehr ================= */
function renderMehr() {
  const p = state.profile, t = todayISO(), st = state.settings;
  const details = {
    kraft: '6 Übungen · 3 Sätze',
    laufband: '30 Min zügig gehen mit Steigung',
    ergometer: '30 Min mittleres Tempo',
    lang: '40 Min Laufband, Ergometer oder draußen',
    pause: 'Pause oder Spaziergang',
  };
  const plan = [1, 2, 3, 4, 5, 6, 0].map(wd => {
    const type = DAY_TYPES[wd];
    return `<div class="plan-item ${weekday(t) === wd ? 'today' : ''}"><span class="pi-day">${WD_SHORT[wd]}</span><span class="pi-ic">${TYPES[type].icon}</span><span class="pi-t"><b>${TYPES[type].name}</b><small>${details[type]}</small></span></div>`;
  }).join('');
  const restOpts = [[60, '1 Min'], [90, '1½ Min'], [120, '2 Min']];
  return `<header class="head"><div><div class="eyebrow">Plan, Einstellungen & Backup</div><h1>Mehr</h1></div></header>

  <section class="card"><h2>📋 Dein Wochenplan</h2><div class="plan-list">${plan}</div>
    <div class="note">Woche 1–2 sind Eingewöhnung: 2 statt 3 Sätze und 20 statt 30 Minuten Ausdauer (Samstag 30).${t >= p.startDate ? ` Du bist gerade in <b>Woche ${planWeek(t)}</b>.` : ''}</div></section>

  <section class="card"><h2>⚙️ Einstellungen</h2>
    <div class="srow"><span>Startgewicht</span><span class="input-unit sm"><input data-input="start-weight" inputmode="decimal" enterkeyhint="done" value="${fmtNum(p.startWeight)}"><span>kg</span></span></div>
    <div class="srow"><span>Planstart</span><input type="date" data-input="start-date" value="${p.startDate}"></div>
    ${['Zwischenziel 1', 'Zwischenziel 2', 'Endziel'].map((l, i) => `<div class="srow"><span>${l}</span><span class="input-unit sm"><input data-input="goal" data-i="${i}" inputmode="decimal" enterkeyhint="done" value="${fmtNum(p.goals[i])}"><span>kg</span></span></div>`).join('')}
    <div class="srow col"><span>Pausentimer zwischen den Sätzen</span><div class="seg">${restOpts.map(([sec, l]) => `<button class="${st.restSeconds === sec ? 'on' : ''}" data-action="rest-set" data-sec="${sec}">${l}</button>`).join('')}</div></div>
    <div class="srow"><span>Ton am Timer-Ende</span><button class="switch ${st.sound ? 'on' : ''}" data-action="sound-toggle" role="switch" aria-checked="${st.sound}" aria-label="Ton am Timer-Ende"></button></div>
  </section>

  <section class="card"><h2>💾 Backup</h2>
    <p class="muted small mt8">Deine Daten werden bei jedem Tippen automatisch auf diesem Gerät gespeichert. Das Backup sichert sie zusätzlich, z. B. in der Dateien-App oder in iCloud Drive.</p>
    <div class="srow"><span>Backup nach dem Wiegen<small class="muted" style="display:block;font-size:13px">Öffnet direkt das Fenster zum Sichern</small></span><button class="switch ${st.autoBackup ? 'on' : ''}" data-action="autobackup-toggle" role="switch" aria-checked="${st.autoBackup}" aria-label="Backup nach dem Wiegen"></button></div>
    <p class="small mt8">Letztes Backup: <b>${state.lastBackup ? fmtDay(state.lastBackup) : 'noch keins'}</b></p>
    <div class="btn-row"><button class="btn primary" data-action="export">Backup speichern</button><button class="btn" data-action="import">Backup laden</button></div>
    <input type="file" id="import-file" accept=".json,application/json" hidden>
  </section>

  <section class="card"><h2>📲 Als App aufs iPhone</h2>
    <ol class="steps"><li>Öffne die Seite in <b>Safari</b>.</li><li>Tippe auf <b>Teilen</b> (Quadrat mit Pfeil – evtl. hinter „⋯“).</li><li>Wähle <b>Zum Home-Bildschirm</b> und tippe auf <b>Hinzufügen</b>.</li><li>Öffne FitPlan ab jetzt nur noch über das Icon.</li></ol>
    <p class="muted small">${isStandalone() ? '✅ Du nutzt FitPlan schon als App.' : 'Safari und die App speichern getrennt. Wenn du hier schon Daten hast: erst Backup speichern, dann in der App „Backup laden“.'}</p>
  </section>

  <section class="card"><h2>💡 Gut zu wissen</h2><ul class="tips">
    <li>Gesund sind etwa 0,5 bis 1 kg pro Woche. In den ersten Wochen geht es oft schneller (Wasser).</li>
    <li>Schlaf 8–9 Stunden – wer zu wenig schläft, hat mehr Hunger, vor allem auf Süßes.</li>
    <li>Wieg dich nur einmal pro Woche. Das Gewicht schwankt täglich um 1–2 kg.</li>
    <li>Rückschläge sind normal. Ein schlechter Tag macht nichts kaputt – am nächsten Tag einfach weitermachen.</li>
  </ul></section>

  <section class="card"><button class="btn danger block" data-action="reset">Alle Daten löschen</button></section>
  <p class="foot">FitPlan ${APP_VERSION} · Deine Daten bleiben auf diesem Gerät.</p>`;
}

/* ================= Seite: Start ================= */
function renderOnboarding() {
  const t = todayISO();
  const hint = isIOS() && !isStandalone()
    ? banner('📲', 'Erst zum Home-Bildschirm hinzufügen', 'Tippe in Safari auf <b>Teilen</b> → <b>Zum Home-Bildschirm</b> und öffne FitPlan dann über das neue Icon. Sonst landen deine Daten in Safari statt in der App.', '', 'warm')
    : '';
  return `<div class="onboard">
    <img class="ob-icon" src="icons/icon-192.png" alt="">
    <h1>Hey! Lass uns starten.</h1>
    <p class="muted lead">Ein paar Angaben, dann ist dein Plan fertig. Alles bleibt nur auf deinem Handy.</p>
    ${hint}
    <label class="field"><span>Dein Gewicht heute</span><span class="input-unit"><input id="ob-weight" inputmode="decimal" placeholder="z. B. 108,4" autocomplete="off"><span>kg</span></span></label>
    <label class="field"><span>Start des Plans</span><input id="ob-start" type="date" value="${t}"></label>
    <div class="field"><span>Deine Ziele</span><div class="goal-grid">
      ${['Zwischenziel 1', 'Zwischenziel 2', 'Endziel'].map((l, i) => `<label><small>${l}</small><span class="input-unit"><input id="ob-g${i}" inputmode="decimal" value="${[90, 80, 70][i]}" autocomplete="off"><span>kg</span></span></label>`).join('')}
    </div></div>
    <label class="field"><span>Liegestütze am Stück <em>(optional)</em></span><span class="input-unit"><input id="ob-push" inputmode="numeric" placeholder="z. B. 20" autocomplete="off"><span>Stück</span></span></label>
    <p class="ob-error" id="ob-error"></p>
    <button class="btn primary big" data-action="onboard">Los geht's 💪</button>
    <p class="muted small center mt8">Du kannst alles später unter „Mehr“ ändern.</p>
  </div>`;
}

/* ================= Rendern ================= */
let lastToday = todayISO();
const ui = { tab: 'heute', date: lastToday, allWeights: false, allPush: false, openTips: new Set() };

function render() {
  flushActiveInput();
  const view = $('#view');
  document.body.classList.toggle('onboarding', !state.profile);
  if (!state.profile) { view.innerHTML = renderOnboarding(); renderTimer(); return; }
  const t = todayISO(), mn = minDate();
  if (ui.date > t) ui.date = t;
  if (ui.date < mn) ui.date = mn;
  const pages = { heute: renderHeute, essen: renderEssen, fortschritt: renderFortschritt, mehr: renderMehr };
  view.innerHTML = (pages[ui.tab] || renderHeute)();
  document.querySelectorAll('#tabbar .tab').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  renderTimer();
}

function setDate(d) {
  if (!ISO_RE.test(d)) return;
  ui.date = d;
  render();
}

// Datenänderung + Feiern + Abzeichen
function mutate(date, fn) {
  const before = date ? dayStatus(date) : null;
  const fb = date ? foodScore(date) : null;
  fn();
  save();
  if (date && state.profile) {
    if (before !== 'done' && dayStatus(date) === 'done') celebrate('Training geschafft! 💪');
    if (fb < FOOD.length && foodScore(date) === FOOD.length) celebrate('Perfekter Ess-Tag! 🥗');
  }
  checkBadges(false);
  render();
}

/* ================= Eingaben ================= */
function handleInput(el) {
  const k = el.dataset.input;
  if (!k || !state.profile) return;
  const v = parseNum(el.value);
  if (k === 'exweight') {
    const l = exLog(el.dataset.date, el.dataset.ex, true);
    if (l) l.weight = v != null && v >= 0 && v <= 200 ? v : null;
    save();
  } else if (k === 'cardio') {
    const f = el.dataset.field;
    if (!['speed', 'incline', 'level'].includes(f)) return;
    const c = cardioData(el.dataset.date, true);
    c[f] = v != null && v >= 0 && v <= 1000 ? v : null;
    save();
  } else if (k === 'start-weight') {
    if (v >= 30 && v <= 300) {
      const old = state.profile.startWeight;
      state.profile.startWeight = v;
      const e = state.weights.find(x => x.kg === old);
      if (e && state.weights.indexOf(e) === 0) e.kg = v;
      save();
    }
  } else if (k === 'goal') {
    const i = Number(el.dataset.i);
    if (v >= 30 && v <= 250 && i >= 0 && i < 3) {
      state.profile.goals[i] = v;
      state.profile.goals.sort((a, b) => b - a);
      save();
    }
  } else if (k === 'start-date') {
    if (ISO_RE.test(el.value)) { state.profile.startDate = el.value; save(); }
  }
}
function flushActiveInput() {
  const el = document.activeElement;
  if (el && el.matches && el.matches('input[data-input]')) handleInput(el);
}

function collectCardio(date) {
  document.querySelectorAll(`input[data-input="cardio"][data-date="${date}"]`).forEach(handleInput);
}

/* ================= Backup ================= */
function markBackup() { state.lastBackup = todayISO(); save(); render(); toast('Backup gespeichert ✓'); }

function exportData() {
  const data = JSON.stringify({ app: 'FitPlan', version: APP_VERSION, exportedAt: new Date().toISOString(), state: { ...state, timer: null } }, null, 2);
  const name = `FitPlan-Backup-${todayISO()}.json`;
  let file = null;
  try { file = new File([data], name, { type: 'application/json' }); } catch (e) { file = null; }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'FitPlan Backup' })
      .then(markBackup)
      .catch(e => { if (e && e.name !== 'AbortError') downloadFile(data, name); });
    return;
  }
  downloadFile(data, name);
}
function downloadFile(data, name) {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  markBackup();
}
function importFile(file) {
  const r = new FileReader();
  r.onload = () => {
    let s;
    try { const obj = JSON.parse(r.result); s = sanitize(obj && obj.state ? obj.state : obj); }
    catch (e) { s = null; }
    if (!s || !s.profile) { toast('Diese Datei ist kein gültiges FitPlan-Backup.'); return; }
    if (!confirm('Backup laden? Deine aktuellen Daten auf diesem Gerät werden dadurch ersetzt.')) return;
    state = s;
    state.timer = null;
    ui.date = todayISO();
    save();
    checkBadges(true);
    render();
    toast('Backup geladen ✓');
  };
  r.readAsText(file);
}

/* ================= Aktionen ================= */
function numFrom(id) { const el = document.getElementById(id); return el ? parseNum(el.value) : null; }
function saveWeight(date, kg) {
  if (!(kg >= 30 && kg <= 300)) { toast('Bitte ein gültiges Gewicht eingeben (z. B. 105,2)'); return; }
  if (!ISO_RE.test(date) || date > todayISO()) { toast('Bitte ein gültiges Datum wählen'); return; }
  mutate(null, () => setEntry('weights', date, 'kg', Math.round(kg * 10) / 10));
  // Fast automatisches Backup: direkt nach dem wöchentlichen Wiegen das Backup-Fenster öffnen.
  // Muss noch im selben Tipp passieren, sonst blockiert iOS das Teilen-Fenster.
  if (state.settings.autoBackup && state.lastBackup !== todayISO()) {
    toast('Gewicht gespeichert ✓ – jetzt noch das Backup sichern');
    exportData();
  } else {
    toast('Gewicht gespeichert ✓');
  }
}
function savePush(date, n) {
  if (!(n >= 0 && n <= 500)) { toast('Bitte eine gültige Anzahl eingeben'); return; }
  if (!ISO_RE.test(date) || date > todayISO()) { toast('Bitte ein gültiges Datum wählen'); return; }
  mutate(null, () => setEntry('pushups', date, 'count', Math.round(n)));
  toast('Test gespeichert ✓');
}

const actions = {
  tab: D => { ui.tab = D.tab; render(); window.scrollTo(0, 0); },
  'day-prev': () => setDate(addDays(ui.date, -1)),
  'day-next': () => setDate(addDays(ui.date, 1)),
  'select-day': D => setDate(D.date),
  'goto-today': () => setDate(todayISO()),

  'warmup-toggle': D => mutate(D.date, () => {
    const k = kraftData(D.date, true);
    k.warmup = !k.warmup;
    if (k.warmup && timerIs('warmup', D.date)) { state.timer = null; releaseWake(); }
  }),
  'warmup-timer': D => {
    if (timerIs('warmup', D.date)) return;
    startTimer({ kind: 'warmup', label: 'Aufwärmen · Ergometer', duration: 300, ref: { date: D.date } });
    render();
  },
  set: D => {
    const i = Number(D.i);
    let nowDone = false;
    mutate(D.date, () => {
      const l = exLog(D.date, D.ex, true), st = l && l.sets[i];
      if (!st) return;
      st.done = !st.done;
      if (st.done && st.reps == null) st.reps = l.target;
      nowDone = st.done;
      if (D.ex === 'plank' && timerIs('plank', D.date) && state.timer.ref.idx === i) { state.timer = null; releaseWake(); }
    });
    if (nowDone) maybeRest(D.date);
  },
  reps: D => mutate(D.date, () => {
    const ex = EX[D.ex], l = exLog(D.date, D.ex, true), st = l && l.sets[Number(D.i)];
    if (!st) return;
    const step = ex.step || 1, cur = st.reps ?? l.target;
    st.reps = Math.max(ex.timed ? 5 : 0, Math.min(ex.timed ? 600 : 200, cur + step * Number(D.d)));
  }),
  'plank-start': D => {
    const i = Number(D.i), l = exLog(D.date, 'plank', true), st = l.sets[i];
    if (!st) return;
    save();
    startTimer({ kind: 'plank', label: `Plank · Satz ${i + 1}`, duration: st.reps ?? l.target, ref: { date: D.date, idx: i } });
    render();
  },

  'cardio-mode': D => { if (MODE_NAME[D.mode]) mutate(D.date, () => { cardioData(D.date, true).mode = D.mode; }); },
  'cardio-start': D => {
    collectCardio(D.date);
    const min = cardioMin(dayType(D.date), D.date);
    startTimer({ kind: 'cardio', label: `${MODE_NAME[cardioMode(D.date)]} · ${min} Min`, duration: min * 60, ref: { date: D.date } });
    render();
    const bt = $('.big-timer');
    if (bt) bt.scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
  'cardio-done': D => {
    collectCardio(D.date);
    mutate(D.date, () => {
      const c = cardioData(D.date, true);
      let minutes = cardioMin(dayType(D.date), D.date);
      if (timerIs('cardio', D.date)) {
        minutes = Math.max(1, Math.round((state.timer.duration - timerRemaining()) / 60));
        state.timer = null;
      }
      c.done = true; c.minutes = minutes;
    });
  },
  'cardio-undo': D => mutate(D.date, () => { cardioData(D.date, true).done = false; }),
  walk: D => mutate(D.date, () => { const d = dayData(D.date, true); d.walk = !d.walk; }),
  food: D => {
    if (!FOOD.some(f => f.id === D.id)) return;
    mutate(D.date, () => {
      const d = dayData(D.date, true);
      if (!d.food || typeof d.food !== 'object') d.food = {};
      d.food[D.id] = !d.food[D.id];
    });
  },

  'quick-weight': () => saveWeight(todayISO(), numFrom('qw')),
  'quick-push': () => savePush(todayISO(), numFrom('qp')),
  'weight-save': () => saveWeight($('#w-date').value, numFrom('w-kg')),
  'push-save': () => savePush($('#p-date').value, numFrom('p-count')),
  'entry-del': D => {
    if (!['weights', 'pushups'].includes(D.kind)) return;
    if (!confirm(`Eintrag vom ${fmtDay(D.date)} löschen?`)) return;
    mutate(null, () => { state[D.kind] = state[D.kind].filter(x => x.date !== D.date); });
  },
  'toggle-hist': D => { if (D.kind === 'weights') ui.allWeights = !ui.allWeights; else ui.allPush = !ui.allPush; render(); },

  'timer-pause': () => pauseTimer(),
  'timer-resume': () => resumeTimer(),
  'timer-stop': () => {
    if (state.timer && state.timer.kind === 'cardio' && !confirm('Timer wirklich abbrechen?')) return;
    stopTimer();
  },
  'timer-skip': () => stopTimer(),
  'timer-add': () => {
    const t = state.timer;
    if (!t) return;
    if (t.endAt) t.endAt += 15000; else t.remaining = (t.remaining || 0) + 15;
    t.duration += 15;
    save(); updateTimerDisplay();
  },

  snooze: D => {
    if (!['safety', 'backup', 'install'].includes(D.key)) return;
    state.snooze[D.key] = addDays(todayISO(), Number(D.days) || 7);
    save(); render();
  },
  'rest-set': D => { const v = Number(D.sec); if (v >= 15 && v <= 600) { state.settings.restSeconds = v; save(); render(); } },
  'autobackup-toggle': () => { state.settings.autoBackup = !state.settings.autoBackup; save(); render(); },
  'sound-toggle': () => { state.settings.sound = !state.settings.sound; save(); render(); if (state.settings.sound) beep(1); },
  export: () => exportData(),
  import: () => { const f = $('#import-file'); if (f) f.click(); },
  reset: () => {
    if (!confirm('Wirklich ALLE Daten löschen? Das kann nicht rückgängig gemacht werden.\n\nTipp: Speichere vorher ein Backup.')) return;
    state = defaultState();
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* egal */ }
    ui.tab = 'heute'; ui.date = todayISO();
    releaseWake();
    render();
    window.scrollTo(0, 0);
  },

  onboard: () => {
    const err = msg => { const el = $('#ob-error'); if (el) el.textContent = msg; };
    const t = todayISO();
    const w = numFrom('ob-weight');
    if (!(w >= 30 && w <= 300)) return err('Bitte gib dein Gewicht ein (z. B. 108,4).');
    const sd = $('#ob-start').value;
    if (!ISO_RE.test(sd)) return err('Bitte wähle ein Startdatum.');
    const gs = [0, 1, 2].map(i => numFrom(`ob-g${i}`));
    if (gs.some(g => !(g >= 30 && g <= 250))) return err('Bitte prüfe deine Ziele (in kg).');
    const pu = numFrom('ob-push');
    state = defaultState();
    state.profile = { startDate: sd, startWeight: Math.round(w * 10) / 10, goals: gs.sort((a, b) => b - a) };
    state.weights = [{ date: t, kg: state.profile.startWeight }];
    if (pu != null && pu >= 0 && pu <= 500) state.pushups = [{ date: t, count: Math.round(pu) }];
    save();
    checkBadges(true);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    ui.tab = 'heute'; ui.date = t;
    render();
    window.scrollTo(0, 0);
    toast('Dein Plan ist bereit! 💪', 'celebrate');
  },
};

document.addEventListener('touchend', unlockAudio, { passive: true });
document.addEventListener('click', unlockAudio);
document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) fn(el.dataset, el);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'import-file') { if (el.files && el.files[0]) importFile(el.files[0]); el.value = ''; return; }
  if (el.dataset && el.dataset.input) {
    handleInput(el);
    if (['start-date', 'goal', 'start-weight'].includes(el.dataset.input)) { checkBadges(false); render(); }
  }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.matches('input')) return;
  const box = e.target.closest('.quick, .entry');
  const btn = box && box.querySelector('[data-action]');
  if (btn) { e.preventDefault(); btn.click(); }
  else if (e.target.dataset.input) { e.preventDefault(); e.target.blur(); }
});
document.addEventListener('toggle', e => {
  const d = e.target;
  if (!d.dataset || !d.dataset.tip) return;
  if (d.open) ui.openTips.add(d.dataset.tip); else ui.openTips.delete(d.dataset.tip);
}, true);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const t = todayISO();
  if (t !== lastToday) {
    if (ui.date === lastToday) ui.date = t;
    lastToday = t;
    render();
  }
  if (state.timer) {
    tick();
    if (state.timer && KRAFT_TIMERS.includes(state.timer.kind)) requestWake();
  }
});

/* ================= Start ================= */
(function boot() {
  if (state.timer) {
    if (!state.profile) state.timer = null;
    else if (state.timer.endAt && Date.now() >= state.timer.endAt) finishTimer(true);
    else ensureTick();
  }
  if (state.profile) checkBadges(true);
  render();
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && (!local || location.search.includes('sw'))) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
