// 미니노트 위젯: 4×4(large)와 4×2(medium), 크기에 따라 배치가 바뀌어요. Scriptable(무료)에 붙여 넣어 써요. 토큰은 아이폰 키체인에만 저장되고 이 파일에는 없어요.
// 위젯을 누르면: Scriptable이 어느 뷰인지 저장소의 widget 브랜치에 적고 → 홈 화면의 미니노트를 열면 → 미니노트가 그 뷰로 가요.
// (iOS가 webapp:// 주소의 경로를 무시해서, 주소만으로는 뷰를 전할 수 없어요.)
const SITE = 'leemartino.github.io/acm9/', K = 'mininote.widget', FLAG = 'widget-open.json';
const VIEWS = ['work', 'plan', 'call'];
const OPENERS = { webapp: 'webapp://' + SITE, shortcut: 'shortcuts://run-shortcut?name=' + encodeURIComponent('미니노트'), safari: 'https://' + SITE };
const kc = k => Keychain.contains(K + k) ? Keychain.get(K + k) : '';
const conf = () => { try { return JSON.parse(kc('')) } catch (e) { return null } };

// ---- GitHub
async function gh(path, body, meta) {
  const C = conf(); if (!C) throw new Error('연결 정보가 없어요');
  const r = new Request('https://api.github.com/repos/' + C.repo + '/contents/' + path);
  r.headers = { Authorization: 'Bearer ' + C.token, Accept: 'application/vnd.github.' + (body || meta ? '' : 'raw+') + 'json', 'X-GitHub-Api-Version': '2022-11-28' };
  r.timeoutInterval = body ? 5 : 15;
  if (body) { r.method = 'PUT'; r.body = JSON.stringify(body) }
  const t = await r.loadString(), s = r.response.statusCode;
  if (s >= 300) { const e = new Error('GitHub ' + s); e.status = s; throw e }
  return JSON.parse(t);
}
async function flag(v) {
  const put = async sha => {
    const j = await gh(FLAG, { message: 'widget: ' + v, branch: 'widget', content: Data.fromString(JSON.stringify({ v, at: Date.now() })).toBase64String(), ...(sha ? { sha } : {}) });
    Keychain.set(K + '.sha', j.content.sha);
  };
  try { await put(kc('.sha')) } catch (e) {
    if (e.status !== 409 && e.status !== 422) throw e;
    const L = await gh('?ref=widget&t=' + Date.now()), f = L.find(x => x.name === FLAG);
    await put(f && f.sha);
  }
}

// ---- 출근: same rules as wkIn/wkPut in index.html, written straight into mininote.json so it counts even if 미니노트 is not opened.
// The app merges wk by `u`, and the repo's Action then updates Apple Calendar.
const SHIFT = { A: '18:00', B: '20:00' }, parse = w => w && w.t !== '휴일' ? /^([AB])근무 (\d\d:\d\d)–(\d\d:\d\d)(?: · (.*))?/.exec(w.n) : null;
function punch(m, now) {
  const td = iso(now), t = hm(now), min = now.getHours() * 60 + now.getMinutes(), wk = m.wk = m.wk || {}, L = m.work = m.work || [], e = wk[td] || {}, w = L.find(x => x.d === td), on = parse(w), u = +now;
  if (on && e.in) return { title: '이미 출근을 찍었어요', msg: e.in + ' 출근 · 퇴근 ' + on[3] + ' (자동)' };
  if (!on && min >= 780) return { title: '13시가 지나 휴무로 기록돼요', msg: '출근했다면 근무일지의 근무 수정에서 등록해 주세요.' };
  const s = on ? on[1] : min < 600 ? 'A' : 'B', n = on ? w.n.replace(on[2], t) : s + '근무 ' + t + '–' + SHIFT[s];
  // working on a day that was given back for overtime: that overtime goes back to '보상 미정'
  for (const k in wk) if (SHIFT[wk[k].s] && wk[k].ot && wk[k].cp === 'off' && wk[k].cd === td) wk[k] = { ...wk[k], cd: '', u };
  wk[td] = { ...e, s, in: t, u };
  m.work = L.filter(x => x.d !== td).concat({ d: td, t: '근무', n }).sort((a, b) => a.d < b.d ? -1 : 1);
  return { save: true, title: s + '근무 출근 ' + t, msg: '퇴근은 ' + (on ? on[3] : SHIFT[s]) + '로 자동 기록돼요.' };
}
async function checkIn() {
  const now = new Date(); // the moment of the tap, also when a write has to be retried
  for (let i = 0; ; i++) {
    const f = await gh('mininote.json?t=' + Date.now(), null, true), m = JSON.parse(Data.fromBase64String(f.content.replace(/\s/g, '')).toRawString()), r = punch(m, now);
    if (!r.save) return r;
    try { await gh('mininote.json', { message: '위젯 출근', content: Data.fromString(JSON.stringify(m)).toBase64String(), sha: f.sha }); return r } catch (e) { if (i >= 2 || e.status !== 409 && e.status !== 422) throw e }
  }
}

// ---- data: only what the widget draws is kept on the phone (no salary)
async function load() {
  const fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), 'mininote-widget.json');
  try {
    const t = '?t=' + Date.now(), [m, e, o] = await Promise.all(['mininote.json', 'apple-events.json', 'open-calls.json'].map(f => gh(f + t)));
    const d = { at: Date.now(), st: (m.ws || {}).st || '', work: m.work || [], wk: m.wk || {}, plan: m.plan || [], ev: e.events || [], calls: (o.calls || []).map(c => ({ title: c.title, opens: c.opens, deadline: c.deadline, v: ((m.oc || {})[c.id] || {}).v || '' })) };
    fm.writeString(p, JSON.stringify(d)); return d;
  } catch (e) {
    if (!fm.fileExists(p)) throw e;
    return Object.assign(JSON.parse(fm.readString(p)), { err: e.status === 401 || e.status === 403 ? '토큰 확인 필요' : '연결 안 됨' });
  }
}
const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), day0 = s => new Date(s + 'T00:00'),
  hm = d => p2(d.getHours()) + ':' + p2(d.getMinutes()), WD = '일월화수목금토', left = (s, td) => Math.round((day0(s) - day0(td)) / 864e5);
function model(d, now) {
  const td = iso(now), w = d.work.find(x => x.d === td), m = parse(w);
  // same 13:00 rule as wkD in index.html, for a day the app has not been opened yet
  const work = m ? { k: m[1], t: m[1] + '근무', a: m[2], b: m[3], s: m[4] || '' }
    : w ? { k: 'off', t: '휴무', s: w.n.replace(/^휴무( · )?/, '') }
    : d.st && td >= d.st ? (now.getHours() >= 13 ? { k: 'off', t: '휴무', s: '출근 기록 없음' } : { k: '', t: '출근 전', s: 'A 09:00–18:00\nB 12:00–20:00' })
    : { k: '', t: '근무 없음', s: d.st ? '첫 출근 ' + +d.st.slice(5, 7) + '/' + +d.st.slice(8) + ' · D-' + left(d.st, td) : '' };
  // 미니노트 writes its own 근무/완료 entries into Apple Calendar; they are drawn from its own data instead
  const ev = d.ev.filter(e => !/@mininote/.test(e.id)).map(e => { const a = e.allDay ? day0(e.start) : new Date(e.start), b = e.allDay ? day0(e.end) : new Date(e.end); return { title: e.title, a: +a, b: +b, all: e.allDay, c: 'ev' } })
    .concat(d.plan.map(n => { const a = day0(n.date), b = day0(n.date); b.setDate(b.getDate() + 1); return { title: n.title, a: +a, b: +b, all: true, c: 'plan' } })).sort((x, y) => x.a - y.a);
  const calls = d.calls.filter(c => c.v !== 'n' && +new Date(c.deadline) >= +now && !(c.opens && +new Date(c.opens) > +now))
    .map(c => ({ title: c.title, day: iso(new Date(c.deadline)), y: c.v === 'y', t: +new Date(c.deadline) })).sort((x, y) => x.t - y.t).map(c => ({ ...c, n: left(c.day, td) }));
  return { td, work, up: ev.filter(e => e.b > +now), calls, in: m && (d.wk[td] || {}).in };
}

// ---- drawing
const dy = (l, d) => Color.dynamic(new Color(l), new Color(d));
const C = { bg: dy('#ffffff', '#1c1c1e'), ink: dy('#1d1d1f', '#f5f5f7'), sub: dy('#6e6e73', '#a1a1a6'), box: dy('#efeff4', '#323235'), red: dy('#c9001a', '#ff8078'), redBox: dy('#ffe6e8', '#4a2224') };
const EC = { ev: dy('#28a745', '#30d158'), plan: dy('#0a6cff', '#409cff') }, WH = Color.white(), W7 = new Color('#ffffff', 0.78);
// the work panel takes the colour of the day: A blue, B purple, 휴무 grey, nothing yet navy
const HERO = { A: ['#1477ff', '#0050d0'], B: ['#9a4bf0', '#6a24c4'], off: ['#6b7480', '#4a525c'], '': ['#2c3a5c', '#182238'] };
function tx(s, t, size, color, w) { const x = s.addText(String(t)); x.font = w === 'b' ? Font.boldSystemFont(size) : w === 'm' ? Font.mediumSystemFont(size) : Font.systemFont(size); x.textColor = color; x.lineLimit = 1; return x }
const link = (s, v) => { const u = URLScheme.forRunningScript(); s.url = u + (u.includes('?') ? '&' : '?') + 'open=' + v };
function draw(M, d, now, big) {
  // Scriptable gives no widget size, so it comes from the screen (Apple's widget widths)
  const z = Device.screenSize(), short = z.height < 812, full = z.width >= 428 ? 364 : z.width >= 414 ? 360 : z.width >= 390 ? 338 : z.width >= 375 ? (short ? 321 : 329) : 292, k = M.work;
  const W = new ListWidget(), side = 136, top = short ? 106 : 118, inner = big ? full - 32 : side - 26;
  W.setPadding(0, 0, 0, 0); W.refreshAfterDate = new Date(+now + 15 * 6e4); link(W, 'plan');
  // the panel is a hard stop in the background, so it reaches the edges whatever the exact widget size is
  const g = new LinearGradient(), f = big ? top / (short ? 324 : 350) : side / full, [c1, c2] = HERO[k.k].map(x => new Color(x));
  g.colors = [c1, c2, C.bg, C.bg]; g.locations = [0, f, f, 1]; g.startPoint = new Point(0, 0); g.endPoint = big ? new Point(0, 1) : new Point(1, 0); W.backgroundGradient = g;
  const num = (s, t, size) => { const x = tx(s, t, size, WH); x.font = Font.boldRoundedSystemFont(size); x.minimumScaleFactor = 0.7; return x };
  const button = (at, h) => {
    const b = at.addStack(); link(b, 'in'); b.centerAlignContent(); b.size = new Size(inner, h); b.cornerRadius = h / 2; b.backgroundColor = new Color('#ffffff', M.in ? 0.1 : 0.3); if (!M.in) { b.borderWidth = 1.5; b.borderColor = new Color('#ffffff', 0.65) }
    b.addSpacer(); tx(b, M.in ? '✓ ' + M.in + ' 출근' : '출근', 15, M.in ? W7 : WH, 'b'); b.addSpacer();
  };
  const day = `${now.getMonth() + 1}월 ${now.getDate()}일 ${WD[now.getDay()]}요일`, time = k.a && k.a + ' – ' + k.b;

  // lists: share the rows, 일정 first up to its part, the rest goes to 공모
  const rows = big ? (short ? 6 : 7) : short ? 4 : 5, np = Math.min(Math.max(M.up.length, 1), Math.max(big ? 3 : 2, rows - Math.max(M.calls.length, 1)));
  const when = e => { const x = new Date(e.a), s = iso(x); return e.a <= +now && e.all || s === M.td ? (e.all ? '오늘' : hm(x)) : e.a <= +now ? '진행 중' : x.getMonth() + 1 + '/' + x.getDate() + ' ' + WD[x.getDay()] };
  const lists = (at, w) => {
    const rh = big ? 22 : 18, size = big ? 14 : 12;
    const list = (v, head, items, none, row) => {
      const s = at.addStack(); link(s, v); s.layoutVertically(); s.size = new Size(w, (big ? 20 : 16) + Math.max(items.length, 1) * rh); tx(s, head, big ? 12 : 11, C.sub, 'b'); s.addSpacer(big ? 5 : 2);
      if (!items.length) tx(s, none, size, C.sub);
      items.forEach(x => { const h = s.addStack(); h.centerAlignContent(); h.size = new Size(w, rh); row(h, x) });
    };
    list('plan', '일정' + (d.err ? ' · ' + d.err + ' ' + hm(new Date(d.at)) : ''), M.up.slice(0, np), '다가오는 일정이 없어요', (h, e) => {
      const b = h.addStack(); b.size = new Size(3, size); b.cornerRadius = 1.5; b.backgroundColor = EC[e.c]; b.addSpacer(); h.addSpacer(7);
      tx(h, e.title, size, C.ink, 'm'); h.addSpacer(); h.addSpacer(6); tx(h, when(e), size - 2, C.sub, 'm');
    });
    at.addSpacer(big ? 10 : 6);
    list('call', '마감 임박 공모', M.calls.slice(0, rows - np), '접수 중인 공모가 없어요', (h, c) => {
      tx(h, (c.y ? '✓ ' : '') + c.title, size, C.ink, 'm'); h.addSpacer(); h.addSpacer(6); const hot = c.n <= 7;
      const b = h.addStack(); b.centerAlignContent(); b.size = new Size(big ? 42 : 34, big ? 18 : 14); b.cornerRadius = big ? 9 : 7; b.backgroundColor = hot ? C.redBox : C.box; b.addSpacer(); tx(b, c.n ? 'D-' + c.n : '오늘', big ? 11 : 9, hot ? C.red : C.sub, 'b'); b.addSpacer();
    });
  };

  if (big) {
    const p = W.addStack(); link(p, 'work'); p.layoutVertically(); p.setPadding(14, 16, 0, 16); p.size = new Size(full, top);
    const a = p.addStack(); a.bottomAlignContent(); a.size = new Size(inner, 48);
    const l = a.addStack(); l.layoutVertically(); tx(l, day, 12, W7, 'm'); l.addSpacer(1); tx(l, k.t, 26, WH, 'b'); a.addSpacer();
    const r = a.addStack(); r.layoutVertically();
    const line = add => { const h = r.addStack(); h.size = new Size(170, 0); h.addSpacer(); add(h) };
    if (time) line(h => num(h, time, 21));
    if (k.s) k.s.split('\n').forEach(t => line(h => { tx(h, t, 11, W7, 'm').minimumScaleFactor = 0.8 }));
    p.addSpacer(short ? 4 : 8); button(p, 34); p.addSpacer();
    const q = W.addStack(); q.layoutVertically(); q.setPadding(12, 16, 0, 16); lists(q, inner); W.addSpacer();
  } else {
    W.addSpacer(); const m = W.addStack(); m.topAlignContent();
    const H = short ? 124 : 134, p = m.addStack(); link(p, 'work'); p.layoutVertically(); p.setPadding(0, 14, 0, 12); p.size = new Size(side, H);
    tx(p, day, 11, W7, 'm'); p.addSpacer(2); tx(p, k.t, 24, WH, 'b');
    if (time) num(p, time, 15);
    if (k.s) { p.addSpacer(1); const x = tx(p, k.s, 10, W7, 'm'); x.lineLimit = 2; x.minimumScaleFactor = 0.8 }
    p.addSpacer(); button(p, 32);
    const q = m.addStack(); q.layoutVertically(); q.setPadding(0, 14, 0, 14); q.size = new Size(full - side, H); lists(q, full - side - 28); W.addSpacer();
  }
  return W;
}
function note(t) { const W = new ListWidget(); W.backgroundColor = C.bg; W.url = URLScheme.forRunningScript(); tx(W, '미니노트', 16, C.ink, 'b'); W.addSpacer(6); const x = tx(W, t, 13, C.sub); x.lineLimit = 4; return W }
async function widget(big) {
  if (!conf()) return note('위젯을 눌러 연결 정보를 넣어 주세요.');
  try { const d = await load(), now = new Date(); return draw(model(d, now), d, now, big) } catch (e) { return note('불러오지 못했어요. ' + (e.message || e)) }
}

// ---- in the app: a tap on the widget, or the setup menu
async function go(v) {
  if (v === 'in') {
    let r; try { r = await checkIn() } catch (e) { r = { title: '출근을 기록하지 못했어요', msg: (e.message || e) + '\n미니노트 근무일지에서 찍어 주세요.' } }
    const a = new Alert(); a.title = r.title; a.message = r.msg; a.addAction('확인'); a.addAction('근무일지 열기');
    if (await a.present() !== 1) return;
    v = 'work';
  }
  if (VIEWS.includes(v)) try { await flag(v) } catch (e) { console.warn('뷰를 전하지 못했어요: ' + e.message) } // the app still opens, on its first view
  Safari.open(OPENERS[kc('.mode')] || OPENERS.webapp);
}
async function say(title, message) { const a = new Alert(); a.title = title; a.message = message; a.addAction('확인'); await a.present() }
async function menu() {
  const a = new Alert(); a.title = '미니노트 위젯'; a.message = conf() ? '연결돼 있어요.' : "미니노트의 '아이폰 위젯'에서 연결 정보를 복사한 뒤 첫 번째를 눌러 주세요.";
  ['복사한 연결 정보 넣기', '미리보기 4×4', '미리보기 4×2', '열기 시험 (근무일지)', '여는 방식 바꾸기'].forEach(t => a.addAction(t)); a.addCancelAction('닫기');
  const i = await a.presentSheet();
  if (i === 0) {
    let c; try { c = JSON.parse(Pasteboard.paste()) } catch (e) {}
    if (!c || !c.token || !/^[\w.-]+\/[\w.-]+$/.test(c.repo || '')) return say('연결 정보를 찾지 못했어요', "미니노트에서 '연결 정보 복사'를 누른 뒤 다시 해 주세요.");
    Keychain.set(K, JSON.stringify({ repo: c.repo, token: c.token })); Pasteboard.copy('');
    try { await gh('mininote.json?t=' + Date.now()); await flag('work') } catch (e) { return say('연결을 확인해 주세요', e.message) }
    return say('연결됐어요', '홈 화면에 Scriptable 위젯을 큰 크기(4×4)나 중간 크기(4×2)로 추가하고 이 스크립트를 골라 주세요.');
  }
  if (i === 1) return (await widget(true)).presentLarge();
  if (i === 2) return (await widget()).presentMedium();
  if (i === 3) return go('work');
  if (i === 4) {
    const b = new Alert(); b.title = '여는 방식'; b.message = "'바로 열기'가 안 되면 '단축어로 열기'를 골라 주세요. '미니노트'라는 단축어에 'URL 열기' 동작으로 " + OPENERS.webapp + ' 를 넣어 두면 돼요.';
    ['바로 열기', '단축어로 열기', 'Safari로 열기'].forEach(t => b.addAction(t)); b.addCancelAction('취소');
    const j = await b.presentSheet(); if (j >= 0) Keychain.set(K + '.mode', Object.keys(OPENERS)[j]);
  }
}
if (config.runsInWidget) Script.setWidget(await widget(config.widgetFamily === 'large'));
else if (args.queryParameters.open) await go(args.queryParameters.open);
else await menu();
Script.complete();
