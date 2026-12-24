// 미니노트 큰(4×4) 위젯. Scriptable(무료)에 붙여 넣어 써요. 토큰은 아이폰 키체인에만 저장되고 이 파일에는 없어요.
// 위젯을 누르면: Scriptable이 어느 뷰인지 저장소의 widget 브랜치에 적고 → 홈 화면의 미니노트를 열면 → 미니노트가 그 뷰로 가요.
// (iOS가 webapp:// 주소의 경로를 무시해서, 주소만으로는 뷰를 전할 수 없어요.)
const SITE = 'leemartino.github.io/acm9/', K = 'mininote.widget', FLAG = 'widget-open.json';
const VIEWS = { work: '근무일지', plan: '정해진 일정', call: '공모' };
const OPENERS = { webapp: 'webapp://' + SITE, shortcut: 'shortcuts://run-shortcut?name=' + encodeURIComponent('미니노트'), safari: 'https://' + SITE };
const kc = k => Keychain.contains(K + k) ? Keychain.get(K + k) : '';
const conf = () => { try { return JSON.parse(kc('')) } catch (e) { return null } };

// ---- GitHub
async function gh(path, body) {
  const C = conf(); if (!C) throw new Error('연결 정보가 없어요');
  const r = new Request('https://api.github.com/repos/' + C.repo + '/contents/' + path);
  r.headers = { Authorization: 'Bearer ' + C.token, Accept: 'application/vnd.github.' + (body ? '' : 'raw+') + 'json', 'X-GitHub-Api-Version': '2022-11-28' };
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

// ---- data: only what the widget draws is kept on the phone (no salary)
async function load() {
  const fm = FileManager.local(), p = fm.joinPath(fm.documentsDirectory(), 'mininote-widget.json');
  try {
    const t = '?t=' + Date.now(), [m, e, o] = await Promise.all(['mininote.json', 'apple-events.json', 'open-calls.json'].map(f => gh(f + t)));
    const d = { at: Date.now(), st: (m.ws || {}).st || '', work: m.work || [], plan: m.plan || [], ev: e.events || [], calls: (o.calls || []).map(c => ({ title: c.title, opens: c.opens, deadline: c.deadline, v: ((m.oc || {})[c.id] || {}).v || '' })) };
    fm.writeString(p, JSON.stringify(d)); return d;
  } catch (e) {
    if (!fm.fileExists(p)) throw e;
    return Object.assign(JSON.parse(fm.readString(p)), { err: e.status === 401 || e.status === 403 ? '토큰 확인 필요' : '연결 안 됨' });
  }
}
const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), day0 = s => new Date(s + 'T00:00'),
  hm = d => p2(d.getHours()) + ':' + p2(d.getMinutes()), WD = '일월화수목금토', left = (s, td) => Math.round((day0(s) - day0(td)) / 864e5);
function model(d, now) {
  const td = iso(now), w = d.work.find(x => x.d === td), m = w && w.t !== '휴일' && /^([AB])근무 (\d\d:\d\d)–(\d\d:\d\d)(?: · (.*))?/.exec(w.n);
  // same 13:00 rule as wkD in index.html, for a day the app has not been opened yet
  const work = m ? { k: m[1], t: m[1] + '근무', a: m[2], b: m[3], s: m[4] || '' }
    : w ? { k: 'off', t: '휴무', s: w.n.replace(/^휴무( · )?/, '') }
    : d.st && td >= d.st ? (now.getHours() >= 13 ? { k: 'off', t: '휴무', s: '출근 기록 없음' } : { k: '', t: '출근 전', s: 'A 09:00–18:00 · B 12:00–20:00' })
    : { k: '', t: '근무 없음', s: d.st ? '첫 출근 ' + +d.st.slice(5, 7) + '/' + +d.st.slice(8) + ' · D-' + left(d.st, td) : '' };
  // 미니노트 writes its own 근무/완료 entries into Apple Calendar; they are drawn from its own data instead
  const ev = d.ev.filter(e => !/@mininote/.test(e.id)).map(e => { const a = e.allDay ? day0(e.start) : new Date(e.start), b = e.allDay ? day0(e.end) : new Date(e.end); return { title: e.title, a: +a, b: +b, all: e.allDay, c: 'ev' } })
    .concat(d.plan.map(n => { const a = day0(n.date), b = day0(n.date); b.setDate(b.getDate() + 1); return { title: n.title, a: +a, b: +b, all: true, c: 'plan' } })).sort((x, y) => x.a - y.a);
  const calls = d.calls.filter(c => c.v !== 'n' && +new Date(c.deadline) >= +now && !(c.opens && +new Date(c.opens) > +now))
    .map(c => ({ title: c.title, day: iso(new Date(c.deadline)), y: c.v === 'y', t: +new Date(c.deadline) })).sort((x, y) => x.t - y.t).map(c => ({ ...c, n: left(c.day, td) }));
  const days = [], s0 = day0(td); s0.setDate(s0.getDate() - s0.getDay());
  for (let i = 0; i < 21; i++) {
    const a = new Date(s0); a.setDate(a.getDate() + i); const b = new Date(a); b.setDate(b.getDate() + 1);
    const s = iso(a), k = d.work.find(x => x.d === s), cn = calls.filter(c => c.day === s).length;
    days.push({ s, n: a.getDate(), dow: i % 7, today: s === td, past: s < td, w: !k ? '' : k.t === '휴일' ? '휴' : k.n[0], ev: ev.filter(e => e.a < +b && e.b > +a).map(e => ({ t: e.title, c: e.c })).concat(cn ? [{ t: '마감 ' + cn, c: 'call' }] : []) });
  }
  return { td, work, up: ev.filter(e => e.b > +now), calls, days };
}

// ---- drawing
const dy = (l, d) => Color.dynamic(new Color(l), new Color(d));
const C = { bg: dy('#ffffff', '#1c1c1e'), ink: dy('#1d1d1f', '#f5f5f7'), sub: dy('#6e6e73', '#a1a1a6'), box: dy('#f2f2f7', '#2c2c2e'), A: dy('#0067d6', '#0a84ff'), B: dy('#9a3fc9', '#bf5af2'), off: dy('#6e6e73', '#7c7c80'), red: dy('#d70015', '#ff6961'), grn: dy('#1e7b34', '#30d158') };
const EC = { ev: C.grn, plan: C.A, call: C.red };
function tx(s, t, size, color, w) { const x = s.addText(String(t)); x.font = w === 'b' ? Font.boldSystemFont(size) : w === 'm' ? Font.mediumSystemFont(size) : Font.systemFont(size); x.textColor = color; x.lineLimit = 1; return x }
const link = (s, v) => { const u = URLScheme.forRunningScript(); s.url = u + (u.includes('?') ? '&' : '?') + 'open=' + v };
function draw(M, d, now) {
  const W = new ListWidget(); W.backgroundColor = C.bg; W.setPadding(14, 14, 12, 14); W.refreshAfterDate = new Date(+now + 15 * 6e4); link(W, 'plan');
  // Scriptable gives no widget size, so the row width comes from the screen (Apple's large widget sizes, less the padding)
  const z = Device.screenSize(), short = z.height < 812, width = z.width >= 428 ? 336 : z.width >= 414 ? 332 : z.width >= 390 ? 310 : z.width >= 375 ? (short ? 293 : 301) : 264, k = M.work;

  const a = W.addStack(); link(a, 'work'); a.centerAlignContent(); a.backgroundColor = C.box; a.cornerRadius = 14; a.setPadding(9, 12, 9, 12); a.size = new Size(width, 58);
  const l = a.addStack(); l.layoutVertically(); l.size = new Size(104, 40);
  tx(l, `오늘 근무 · ${now.getMonth() + 1}/${now.getDate()} ${WD[now.getDay()]}`, 11, C.sub, 'm'); l.addSpacer(2);
  tx(l, k.t, 18, C[k.k] || C.ink, 'b');
  const r = a.addStack(); r.layoutVertically(); r.size = new Size(width - 128, 40); r.addSpacer();
  const line = (t, z, c, w) => { const h = r.addStack(); h.addSpacer(); tx(h, t, z, c, w).minimumScaleFactor = 0.7 };
  if (k.a) line(k.a + ' – ' + k.b, 18, C.ink, 'b');
  if (k.s) line(k.s, 11, C.sub);
  r.addSpacer();
  W.addSpacer(10);

  const mid = W.addStack(); mid.topAlignContent(); const cw = (width - 14) / 2;
  const col = (v, title, rows, none) => {
    const s = mid.addStack(); link(s, v); s.layoutVertically(); s.size = new Size(cw, 98); tx(s, title, 12, C.sub, 'b'); s.addSpacer(4);
    if (!rows.length) tx(s, none, 12, C.sub);
    rows.forEach(([tag, c, t]) => { const h = s.addStack(); h.centerAlignContent(); h.size = new Size(cw, 19); const g = h.addStack(); g.size = new Size(38, 19); g.centerAlignContent(); tx(g, tag, 11, c, 'b').minimumScaleFactor = 0.7; g.addSpacer(); tx(h, t, 12, C.ink); h.addSpacer() });
    s.addSpacer();
  };
  const when = e => { const x = new Date(e.a), s = iso(x); return e.a <= +now && e.all || s === M.td ? (e.all ? '오늘' : hm(x)) : e.a <= +now ? '진행' : x.getMonth() + 1 + '/' + x.getDate() };
  col('plan', '일정', M.up.slice(0, 4).map(e => [when(e), EC[e.c], e.title]), '다가오는 일정이 없어요');
  mid.addSpacer(14);
  col('call', '마감 임박 공모', M.calls.slice(0, 4).map(c => [c.n ? 'D-' + c.n : '오늘', c.n <= 7 ? C.red : C.sub, (c.y ? '✓ ' : '') + c.title]), '접수 중인 공모가 없어요');
  W.addSpacer(8);

  const g = W.addStack(); link(g, 'plan'); g.layoutVertically(); const dw = width / 7;
  const hd = g.addStack(); hd.centerAlignContent(); tx(hd, `캘린더 · ${now.getMonth() + 1}월`, 12, C.sub, 'b'); hd.addSpacer(); if (d.err) tx(hd, d.err + ' · ' + hm(new Date(d.at)) + ' 기준', 10, C.red);
  g.addSpacer(4);
  for (let i = 0; i < (short ? 2 : 3); i++) {
    const row = g.addStack(); row.topAlignContent();
    M.days.slice(i * 7, i * 7 + 7).forEach(x => {
      const c = row.addStack(); c.layoutVertically(); c.size = new Size(dw, short ? 50 : 41); c.setPadding(2, 2, 0, 2); c.cornerRadius = 7; if (x.today) c.backgroundColor = C.box;
      const h = c.addStack(); h.centerAlignContent();
      tx(h, (i ? '' : WD[x.dow] + ' ') + x.n, 10, x.today ? C.A : x.past ? C.sub : x.dow ? C.ink : C.red, x.today ? 'b' : 'm'); h.addSpacer();
      if (x.w) tx(h, x.w, 10, C[x.w] || C.off, 'b');
      const max = short ? 3 : 2, n = x.ev.length > max ? max - 1 : max; x.ev.slice(0, n).forEach(e => tx(c, e.t, 9, EC[e.c]));
      if (x.ev.length > n) tx(c, '+' + (x.ev.length - n), 9, C.sub);
      c.addSpacer();
    });
  }
  W.addSpacer();
  return W;
}
function note(t) { const W = new ListWidget(); W.backgroundColor = C.bg; W.url = URLScheme.forRunningScript(); tx(W, '미니노트', 16, C.ink, 'b'); W.addSpacer(6); const x = tx(W, t, 13, C.sub); x.lineLimit = 4; return W }
async function widget() {
  if (!conf()) return note('위젯을 눌러 연결 정보를 넣어 주세요.');
  try { const d = await load(), now = new Date(); return draw(model(d, now), d, now) } catch (e) { return note('불러오지 못했어요. ' + (e.message || e)) }
}

// ---- in the app: a tap on the widget, or the setup menu
async function go(v) {
  if (VIEWS[v]) try { await flag(v) } catch (e) { console.warn('뷰를 전하지 못했어요: ' + e.message) } // the app still opens, on its first view
  Safari.open(OPENERS[kc('.mode')] || OPENERS.webapp);
}
async function say(title, message) { const a = new Alert(); a.title = title; a.message = message; a.addAction('확인'); await a.present() }
async function menu() {
  const a = new Alert(); a.title = '미니노트 위젯'; a.message = conf() ? '연결돼 있어요.' : "미니노트의 '아이폰 위젯'에서 연결 정보를 복사한 뒤 첫 번째를 눌러 주세요.";
  ['복사한 연결 정보 넣기', '미리보기', '열기 시험 (근무일지)', '여는 방식 바꾸기'].forEach(t => a.addAction(t)); a.addCancelAction('닫기');
  const i = await a.presentSheet();
  if (i === 0) {
    let c; try { c = JSON.parse(Pasteboard.paste()) } catch (e) {}
    if (!c || !c.token || !/^[\w.-]+\/[\w.-]+$/.test(c.repo || '')) return say('연결 정보를 찾지 못했어요', "미니노트에서 '연결 정보 복사'를 누른 뒤 다시 해 주세요.");
    Keychain.set(K, JSON.stringify({ repo: c.repo, token: c.token })); Pasteboard.copy('');
    try { await gh('mininote.json?t=' + Date.now()); await flag('work') } catch (e) { return say('연결을 확인해 주세요', e.message) }
    return say('연결됐어요', '홈 화면에 Scriptable 큰 위젯을 추가하고 이 스크립트를 골라 주세요.');
  }
  if (i === 1) return (await widget()).presentLarge();
  if (i === 2) return go('work');
  if (i === 3) {
    const b = new Alert(); b.title = '여는 방식'; b.message = "'바로 열기'가 안 되면 '단축어로 열기'를 골라 주세요. '미니노트'라는 단축어에 'URL 열기' 동작으로 " + OPENERS.webapp + ' 를 넣어 두면 돼요.';
    ['바로 열기', '단축어로 열기', 'Safari로 열기'].forEach(t => b.addAction(t)); b.addCancelAction('취소');
    const j = await b.presentSheet(); if (j >= 0) Keychain.set(K + '.mode', Object.keys(OPENERS)[j]);
  }
}
if (config.runsInWidget) Script.setWidget(await widget());
else if (args.queryParameters.open) await go(args.queryParameters.open);
else await menu();
Script.complete();
