// 烏帽子区アプリ（議員会説明用デモ）
// 本番では LINE ログイン → GAS → スプレッドシートから読む部分を、data.js の架空データで置き換えている。
(function () {
  'use strict';
  const D = window.DEMO;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WD = '日月火水木金土';
  const TODAY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
  const fmt = d => `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`;
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const are = m2 => (m2 / 100).toFixed(1) + 'a';

  // ---------- このブラウザの中だけに保存（本番はスプレッドシート） ----------
  const KEY = 'eboshi-demo-v1';
  const fresh = () => ({ notes: [], patrols: [], drawn: [], approved: [], rejected: [], parcelState: {}, me: null, role: 'resident' });
  const store = (() => { try { return Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return fresh(); } })();
  const save = () => localStorage.setItem(KEY, JSON.stringify(store));

  // ---------- 行事 ----------
  const Y = TODAY.getFullYear();
  const EVENTS = [...D.events(Y - 1), ...D.events(Y), ...D.events(Y + 1)];
  // These are still the original demonstration events (LINE and duty tabs only).
  // 実際の年間予定とごみ収集日。合言葉で開いたあとに loadYotei() が入れる（公開ファイルに平文では置かない）。
  let REAL_SCHEDULES = {}, GOMI = [];
  let mostRecentScheduleYear = Y;
  const evById = id => EVENTS.find(e => e.id === id);
  const featById = id => D.features.find(f => f.id === id) || store.drawn.find(f => f.id === id);
  const parcelById = id => D.parcels.find(p => p.id === id);

  if (!store.me) {
    const nextDuty = EVENTS.find(e => e.target === 'duty' && e.date >= TODAY);
    store.me = nextDuty ? nextDuty.duty[0] : 'H01';
    save();
  }

  const S = { tab: 'yotei', filter: 'all', yoteiView: 'ku', gomiKind: 'all', gomiMonth: 'next', scheduleYear: Y, scheduleMonth: 'all', doc: null, docHtml: '', chat: [], draw: null, costShio: '大泉汐', cost: '', page: 13 };

  // 開き方による違い
  // ・パソコンで serve.py から開いたとき（localhost）は、規約集と原本画像をそのまま読む。
  // ・ネットの公開版では、規約集と原本画像は合言葉で暗号化して k/ に置いてある（../build_private.mjs）。
  //   規約タブで合言葉を入れた端末だけが読める（その端末が覚える）。区民への公開範囲は議員会で決める。
  //   localhost でも ?enc=1 を付けると公開版と同じ動き（試験用）。
  // ・LINE の中（公式アカウントのメニュー）から開いたときは、本物のトーク画面があるので「LINE」タブを隠す。?tab= で最初の画面を選ぶ。
  const PARAMS = new URLSearchParams(location.search);
  if (PARAMS.get('view') === 'gomi') S.yoteiView = 'gomi'; // LINEメニューの「ごみの日」から開いたとき
  const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname) && PARAMS.get('enc') !== '1';
  const PASS_KEY = 'eboshi-kiyaku-pass';
  const K = { state: LOCAL ? 'open' : 'locked', err: '', key: null, idx: null, files: null, url: null, yotei: 'none' };
  const hasKiyaku = () => K.state === 'open';
  const IN_LINE = /\bLine\//i.test(navigator.userAgent) || PARAMS.get('from') === 'line';
  const TABS = ['line', 'yotei', 'toban', 'map', 'hatake', 'kiyaku'].filter(t => !(IN_LINE && t === 'line'));
  const isOfficer = () => store.role !== 'resident';
  const isAdmin = () => store.role === 'admin';
  const me = () => D.hh(store.me);
  const shioOf = hid => [...new Set(D.parcels.filter(p => p.user === hid).map(p => p.shio))];
  const pState = p => store.parcelState[p.id] || p.state;
  const pLast = p => {
    const rs = allPatrols().filter(r => r.parcel === p.id);
    return rs.length ? rs[0].date : p.last;
  };
  const allPatrols = () => [...store.patrols, ...D.patrols].sort((a, b) => b.date.localeCompare(a.date));
  const roleName = () => ({ resident: '区民', officer: '役員', admin: '管理者' }[store.role]);

  function concerns(ev, hid = store.me) {
    const h = D.hh(hid);
    const t = ev.target;
    if (t === 'all') return true;
    if (t === 'duty') return ev.duty.includes(hid);
    if (t === 'officer') return isOfficer();
    if (t.startsWith('kumi:')) return h.kumi === +t.slice(5);
    if (t.startsWith('shio:')) return shioOf(hid).includes(t.slice(5));
    return false;
  }
  const visibleEv = ev => ev.target !== 'officer' || isOfficer();
  function targetTag(ev) {
    const t = ev.target;
    if (t === 'all') return '<span class="tag all">全世帯</span>';
    if (t === 'duty') return '<span class="tag duty">当番の5世帯</span>';
    if (t === 'officer') return '<span class="tag officer">役員</span>';
    if (t.startsWith('kumi:')) return `<span class="tag kumi">${t.slice(5)}組</span>`;
    if (t.startsWith('shio:')) return `<span class="tag shio">${esc(t.slice(5))}の受益者</span>`;
    return '';
  }
  const placeName = id => { const f = featById(id); return f ? f.name.replace('（例）', '') : ''; };

  // ---------- 画面の切り替え ----------
  const view = $('#view');
  function go(tab, opts = {}) {
    const changed = tab !== S.tab;
    S.tab = tab;
    if (tab !== 'kiyaku') S.doc = null;
    $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'map') {
      view.hidden = true;
      $('#mapwrap').hidden = false;
      initMap();
      renderMapUi();
      setTimeout(() => {
        map.invalidateSize();
        if (opts.layer) setLayer(opts.layer, true);
        if (opts.focus) focusFeature(opts.focus);
      }, 30);
      return;
    }
    if (S.draw) cancelDraw();
    $('#mapwrap').hidden = true;
    view.hidden = false;
    render(changed);
  }
  function render(resetScroll) {
    const top = view.scrollTop;
    view.classList.toggle('flush', S.tab === 'line');
    view.innerHTML = ({ line: renderLine, yotei: renderYotei, toban: renderToban, hatake: renderHatake, kiyaku: renderKiyaku }[S.tab])();
    view.scrollTop = resetScroll ? 0 : top;
    if (S.tab === 'kiyaku' && S.doc) bindDoc();
  }
  const rerender = () => { if (S.tab === 'map') renderMapUi(); else render(false); };

  // ---------- LINE ----------
  function renderLine() {
    const nd = EVENTS.find(e => e.target === 'duty' && e.date >= TODAY);
    const nextSoukai = EVENTS.find(e => /総会$/.test(e.title) && e.date >= TODAY);
    const mine = nd && nd.duty.includes(store.me);
    const dutyLines = nd ? nd.duty.map((id, i) => `${i === 0 ? '★' : '・'}${esc(D.hh(id).name)}${i === 0 ? '（責任者）' : ''}`).join('<br>') : '';
    const qaHtml = (q, a) => `
      <div class="msg me"><span class="time">既読</span><div class="bubble">${esc(q)}</div></div>
      <div class="msg"><div class="ava">烏</div><div class="bubble">${a ? `${a.a}
        <div class="q">「${esc(a.quote)}」</div>
        <div class="src">${esc(a.src)}${hasKiyaku() ? `　<button class="linkish" data-act="page" data-p="${a.page}">原本を見る</button>` : ''}</div>
        <div class="ref">※参考です。正式な判断は議員会（規約第40条）。</div>` :
        'デモでは「総会の成立」「公民館の時間」「80歳の作業免除」の3つだけ答えます。本番はAIが規約集を調べて、条文と原本のページを付けて答えます。'}</div></div>`;
    return `<div class="line-screen">
      <div class="line-head"><span class="ava">烏</span>烏帽子区（公式アカウント）</div>
      <div class="line-body">
        <div class="card" style="margin:10px"><b>LINEの通知は説明用サンプル</b><div class="sub">実際の配信は行いません。年間予定は「予定」タブに掲載しています。</div></div>
        ${nd ? `<div class="day"><span>${fmt(addDays(nd.date, -1))}</span></div>
        <div class="msg"><div class="ava">烏</div><div class="bubble">
          <b>【あすは公民館清掃の当番です】</b><br>${fmt(nd.date)} ${esc(nd.time)}〜 公民館<br>${dutyLines}<br>
          持ち物：${esc(nd.bring)}<br>
          <button class="linkish" data-act="go" data-tab="toban">申し送りを読む</button>
          <div class="ref">${mine ? 'あなたの世帯が当番です。' : ''}当番の5世帯にだけ届きます（全世帯には送らない）。</div>
        </div><span class="time">19:00</span></div>` : ''}
        ${nextSoukai ? `<div class="msg"><div class="ava">烏</div><div class="bubble">
          <b>【${esc(nextSoukai.title)}のお知らせ】</b><br>${fmt(nextSoukai.date)} ${esc(nextSoukai.time)}〜 公民館<br>
          ${esc(nextSoukai.detail || '')}<br>欠席するときは<b>委任状を当日までに区長へ</b>（出不足金は免除＝規約第8条2項・第17条）。
          <div class="ref">全世帯に送るお知らせの例。</div>
        </div><span class="time">8:00</span></div>` : ''}
        <div class="day"><span>規約への質問（例）</span></div>
        ${D.qa.map(x => qaHtml(x.q, x)).join('')}
        ${S.chat.map(c => qaHtml(c.q, c.a)).join('')}
        <p class="sub" style="text-align:center;color:#253650">デモでは決まった文を出します。本番はAIが規約集から答えます。</p>
      </div>
      <div style="position:sticky;bottom:0">
        <form class="row" id="ask-form" style="background:#fff;padding:8px;border-top:1px solid #c9d2df" data-act="ask">
          <input type="text" id="ask-text" class="grow" placeholder="規約について質問する（例：公民館は何時まで？）" style="border-radius:999px">
          <button class="btn small" type="submit">送信</button>
        </form>
        <div class="rich-label">メニュー（ボタンで画面が開く）</div>
        <div class="rich">
          <button data-act="go" data-tab="yotei"><i>📅</i>予定</button>
          <button data-act="go" data-tab="toban"><i>🧹</i>当番</button>
          <button data-act="go" data-tab="map"><i>🗺️</i>地図</button>
          <button data-act="go" data-tab="hatake"><i>🌱</i>畑</button>
          <button data-act="go" data-tab="kiyaku"><i>📖</i>規約・様式</button>
          <button data-act="register"><i>📝</i>登録のしかた</button>
        </div>
      </div>
    </div>`;
  }
  function answer(q) {
    if (/総会|成立|定足|何世帯/.test(q)) return D.qa[0];
    if (/公民館|何時|時間/.test(q)) return D.qa[1];
    if (/80|八十|免除|作業|出役|高齢/.test(q)) return D.qa[2];
    return null;
  }

  // ---------- 予定（元資料に基づく、他タブのデモとは分離） ----------
  const scheduleYears = () => [...new Set([Y,Y+1,...Object.keys(REAL_SCHEDULES).map(Number)])].sort((a,b)=>a-b);
  const reiwa = y => y === 2019 ? '令和元年' : y >= 2020 ? `令和${y-2018}年` : `${y}年`;
  function scheduleRows(y) {
    const data = REAL_SCHEDULES[String(y)];
    if (!data) return [];
    const rows = data.events.map(e=>({...e, date:parseISO(e.date), kind:'行事', source:'本文', carryover:e.date.slice(0,4)!==String(y)}));
    function special(id, title, date, extra={}) {
      rows.push({id, title, date:parseISO(date), type:'回覧・定例', kind:'定例', time:null, status:'draft', source:'冒頭欄', basis:data.source_title, ...extra});
    }
    for (const series of data.recurring_rules) {
      if(series.title==='町配布物・回覧') {
        for(const date of series.dates) special('C-'+date,series.title,date,{type:'回覧', target:'all',audience_source:'資料の冒頭欄（対象の詳細は未記載）',
          ...(series.confirm&&series.confirm[date]?{needs_confirmation:true,confirmation_reason:series.confirm[date]}:{})});
      }
      if(series.title==='区誌編纂（仮）') {
        const count = {};
        for(const range of series.ranges) {
          const k = range.start+'_'+range.end;
          count[k]=(count[k]||0)+1;
        }
        for(const [k,n] of Object.entries(count)) {
          const [start,end] = k.split('_');
          special('K-'+k,series.title,start,{type:'区誌編纂',endDate:parseISO(end),target:'related_unassigned',audience_source:'対象未記載',
            ...(n>1?{needs_confirmation:true,confirmation_reason:'原本に同じ期間が2回記載されているため、表示は1件にまとめています。'}:{})});
        }
      }
      // 日付が確定しているサロンだけを予定データの dates から載せる。
      if(series.title==='サロン') {
        for(const date of series.dates||[]) special('SALON-'+date,series.title,date,{type:'定例',target:'related_unassigned',audience_source:'対象未記載',detail:series.rule_text});
      }
    }
    return rows.sort((a,b)=>a.date-b.date||String(a.time||'99:99').localeCompare(String(b.time||'99:99'))||a.id.localeCompare(b.id));
  }
  const actualAudience = e => e.source==='本文' ? (e.audience_source||'対象未記載') : (e.target==='all'?'配布・回覧':'対象未記載');
  const scheduleDate = e => e.endDate ? `${fmt(e.date)} 〜 ${fmt(e.endDate)}` : fmt(e.date);
  const scheduleTime = e => e.time ? `${e.time}〜` : '時刻記載なし';
  const scheduleFilters = {
    all: e=>true,
    main: e=>e.source==='本文',
    resident: e=>e.source==='本文'&&e.target==='all',
    work: e=>e.type==='作業',
    meeting:e=>e.type==='会議'||e.type==='事務',
    bousai:e=>e.type==='防災',
    relation:e=>e.source==='本文'&&e.target!=='all',
    circulation:e=>e.type==='回覧',
    editorial:e=>e.type==='区誌編纂',
    review:e=>!!e.needs_confirmation,
  };
  const scheduleFilterLabels = [['all','すべて'],['main','行事表'],['resident','区民向け'],['work','作業'],['meeting','会議・事務'],['bousai','防災'],['relation','関係者'],['circulation','回覧'],['editorial','区誌編纂'],['review','要確認']];
  function selectedScheduleRows() {
    const predicate=scheduleFilters[S.filter]||scheduleFilters.all;
    return scheduleRows(S.scheduleYear).filter(e=>
      (S.scheduleMonth==='all'||String(e.date.getMonth()+1)===S.scheduleMonth) && predicate(e)
    );
  }
  function actualRow(e) {
    const w=e.date.getDay(), isRange=!!e.endDate;
    return `<button class="ev actual-ev ${e.needs_confirmation?'needs-check':''}" data-act="actualEv" data-id="${esc(e.id)}">
      <div class="date"><div class="d">${e.date.getDate()}</div><div class="w ${w===0?'sun':w===6?'sat':''}">${WD[w]}曜</div>${isRange?`<div class="w">〜${e.endDate.getDate()}日</div>`:''}</div>
      <div class="grow"><div class="ttl">${esc(e.title)}</div>
      <div class="schedule-tags"><span class="tag ${e.target==='all'?'all':'gray'}">${esc(e.source==='本文'?(e.target==='all'?'区民':'関係者'):e.type)}</span>${e.needs_confirmation?'<span class="tag review">要確認</span>':''}${e.carryover?'<span class="tag gray">前年</span>':''}</div>
      <div class="sub">${esc(isRange?scheduleDate(e):(e.time?scheduleTime(e):'時刻記載なし'))}${e.owner?' · '+esc(e.owner):''}</div></div>
    </button>`;
  }
  // 定例の時刻は予定データの months_at_HH_MM（月の配列）から作る。
  const ruleTimes = r => { const t=Object.entries(r).filter(([k])=>/^months_at_\d+_\d+$/.test(k)).map(([k,v])=>`${v.join('・')}月 ${k.slice(10).replace('_',':')}`); return t.length?`<div class="sub">${esc(t.join(' ／ '))}</div>`:''; };
  function ruleSummary(data) {
    const rules=data.recurring_rules.filter(x=>x.title==='議員会'||x.title==='サロン');
    return `<details class="card schedule-rules"><summary>定例・資料の注記</summary>
      ${rules.map(r=>`<div class="rule-entry"><b>${esc(r.title)}</b><div class="sub">${esc(r.rule_text)}</div>${ruleTimes(r)}</div>`).join('')}
      ${(data.display_notes||[]).map(n=>`<p class="sub">${esc(n)}</p>`).join('')}<p class="sub">日付が確定していない定例は自動生成していません。</p></details>`;
  }
  const passForm = () => `${K.state === 'checking' ? '<p class="sub">合言葉を確かめています…</p>' : `<form id="pass-form" class="row" style="margin-top:8px">
        <input type="text" id="pass-in" aria-label="合言葉" placeholder="合言葉" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
        <button class="btn small" type="submit">開く</button></form>`}
      ${K.err ? `<p class="err">${esc(K.err)}</p>` : ''}`;
  function renderYotei() {
    if (K.yotei !== 'open') {
      if (K.yotei === 'error') return `<h2>予定</h2><div class="lock">予定を読み込めませんでした。時間をおいて開き直してください。</div>`;
      if (LOCAL || K.state === 'open') return `<h2>予定</h2><p class="sub">読み込み中…</p>`;
      return `<h2>予定・ごみ収集日</h2><div class="lock">区の年間予定とごみ収集日は、合言葉を入れた端末だけで見られます。合言葉は「規約」と同じで、一度入れればこの端末が覚えます。</div>${passForm()}`;
    }
    const seg = `<div class="seg" role="group" aria-label="表示の切り替え">${[['ku', '区の予定'], ['gomi', 'ごみ収集']].map(([k, l]) => `<button class="${S.yoteiView === k ? 'on' : ''}" aria-pressed="${S.yoteiView === k}" data-act="yoteiView" data-v="${k}">${l}</button>`).join('')}</div>`;
    return seg + (S.yoteiView === 'gomi' ? renderGomi() : renderKuYotei());
  }

  // ---------- ごみ収集 ----------
  const GOMI_ICON = { moeru: '🔥', moenai: '🧱', shigen: '♻️', kanpura: '🥫', sodai: '🛋️' };
  const gomiRows = () => GOMI.flatMap(g => g.kinds.flatMap(k => k.dates.map(s => ({ ...k, iso: s, date: parseISO(s) }))))
    .sort((a, b) => a.date - b.date || a.id.localeCompare(b.id));
  const gomiMonths = () => [...new Set(gomiRows().map(r => r.iso.slice(0, 7)))];
  const ymLabel = ym => `${+ym.slice(0, 4)}年${+ym.slice(5)}月`;
  const selectedGomi = () => gomiRows().filter(r => (S.gomiKind === 'all' || r.id === S.gomiKind)
    && (S.gomiMonth === 'all' || (S.gomiMonth === 'next' ? r.date >= TODAY && r.date < addDays(TODAY, 31) : r.iso.startsWith(S.gomiMonth))));
  const dayWord = d => { const n = Math.round((d - TODAY) / 864e5); return n === 0 ? '今日' : n === 1 ? '明日' : `${n}日後`; };
  function gomiEndNote() {
    const last = GOMI.map(g => g.to).sort().pop();
    return last ? `${ymLabel(last.slice(0, 7))}までの分を載せています。その先は町の新年度の計画表が出てから追加します。` : 'ごみ収集日は未登録です。';
  }
  // 今日以降で最初の収集日のカード（データがなければ出さない）。
  function nextGomiCard(label, foot = '') {
    const all = gomiRows(), first = all.find(r => r.date >= TODAY);
    if (!first) return '';
    return `<div class="card next"><div class="sub">${label}（${dayWord(first.date)}）</div><div class="big">${fmt(first.date)}</div>${all.filter(r => r.iso === first.iso).map(r => `<div>${GOMI_ICON[r.id] || ''} ${esc(r.title)}${r.time ? `　${esc(r.time)}` : ''}</div>`).join('')}${foot}</div>`;
  }
  function renderGomi() {
    const all = gomiRows(), rows = selectedGomi(), kinds = [...new Map(GOMI.flatMap(g => g.kinds).map(k => [k.id, k])).values()];
    let html = `<h2>ごみ収集</h2>` + nextGomiCard('次の収集');
    html += `<div class="card"><b>種類ごとの次の日</b><table class="t">${kinds.map(k => {
      const n = all.find(r => r.id === k.id && r.date >= TODAY);
      return `<tr><td>${GOMI_ICON[k.id] || ''} ${esc(k.title)}</td><td>${n ? fmt(n.date) : '未登録'}</td></tr>`; }).join('')}</table></div>
      <div class="schedule-picker card">
        <label for="gomi-kind"><span>種類</span><select class="field" id="gomi-kind"><option value="all">すべて</option>${kinds.map(k => `<option value="${esc(k.id)}" ${S.gomiKind === k.id ? 'selected' : ''}>${esc(k.title)}</option>`).join('')}</select></label>
        <label for="gomi-month"><span>期間</span><select class="field" id="gomi-month"><option value="next" ${S.gomiMonth === 'next' ? 'selected' : ''}>これから1か月</option><option value="all" ${S.gomiMonth === 'all' ? 'selected' : ''}>すべて</option>${gomiMonths().map(m => `<option value="${m}" ${S.gomiMonth === m ? 'selected' : ''}>${ymLabel(m)}</option>`).join('')}</select></label>
      </div>
      <div class="row between schedule-count"><span>${rows.length}件</span><button class="ghost small" data-act="printGomi">表示中のごみ収集日を印刷</button></div>`;
    let group = '';
    for (const r of rows) {
      const ym = r.iso.slice(0, 7), w = r.date.getDay();
      if (ym !== group) { group = ym; html += `<div class="month">${ymLabel(ym)}</div>`; }
      html += `<div class="ev gomi ${r.date < TODAY ? 'past' : ''}"><div class="date"><div class="d">${r.date.getDate()}</div><div class="w ${w === 0 ? 'sun' : w === 6 ? 'sat' : ''}">${WD[w]}曜</div></div>
        <div class="grow"><div class="ttl">${GOMI_ICON[r.id] || ''} ${esc(r.title)}</div>${r.time ? `<div class="sub">${esc(r.time)}</div>` : ''}</div></div>`;
    }
    if (!rows.length) html += '<div class="empty">この条件の収集日はありません。</div>';
    return html + `<details class="card schedule-rules"><summary>出し方の注意</summary>${kinds.map(k => `<div class="rule-entry"><b>${esc(k.title)}</b><div class="sub">${esc(k.note)}</div></div>`).join('')}</details>
      <p class="sub">${gomiEndNote()}</p>${GOMI.map(g => `<p class="sub">出典：<a href="${esc(g.source_url)}" target="_blank" rel="noopener noreferrer">${esc(g.title)}</a></p>`).join('')}`;
  }
  function printGomi() {
    const list = selectedGomi();
    const scope = S.gomiMonth === 'all' ? 'すべて' : S.gomiMonth === 'next' ? `${fmt(TODAY)}から1か月` : ymLabel(S.gomiMonth);
    $('#print').innerHTML = `<h1>烏帽子区 ごみ収集日</h1><p>${scope} ｜ ${list.length}件</p>
      <table><tr><th>日付</th><th>種類</th><th>時間</th></tr>${list.map(r => `<tr><td>${r.date.getFullYear()}年${fmt(r.date)}</td><td>${esc(r.title)}</td><td>${esc(r.time || '地区の案内を確認')}</td></tr>`).join('')}</table>
      <div class="foot">出典：${GOMI.map(g => esc(g.title)).join('、')}　印刷日 ${iso(TODAY)}</div>`;
    window.print();
  }

  function renderKuYotei() {
    const y=S.scheduleYear, data=REAL_SCHEDULES[String(y)], rows=selectedScheduleRows();
    let html=`<h2>区の予定</h2>
      ${nextGomiCard('次のごみ', '<button class="ghost small" style="margin-top:10px" data-act="yoteiView" data-v="gomi">ごみ収集日をすべて見る</button>')}
      <div class="card schedule-picker">
        <label for="schedule-year"><span>年度（暦年）</span><select class="field" id="schedule-year">${scheduleYears().map(v=>`<option value="${v}" ${v===y?'selected':''}>${reiwa(v)}（${v}）${REAL_SCHEDULES[String(v)]?'':' 未登録'}</option>`).join('')}</select></label>
        <label for="schedule-month"><span>月</span><select class="field" id="schedule-month"><option value="all" ${S.scheduleMonth==='all'?'selected':''}>年間すべて</option>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${S.scheduleMonth===String(i+1)?'selected':''}>${i+1}月</option>`).join('')}</select></label>
      </div>`;
    if (!data) return html+`<div class="card"><b>${reiwa(y)}（${y}年）の予定表は未登録です。</b><p class="sub">前年度の日程やデモの架空日程は自動転用していません。新しい資料を登録してから表示します。</p><button class="ghost" data-act="actualYear" data-y="${mostRecentScheduleYear}">${reiwa(mostRecentScheduleYear)}の予定を見る</button></div>`;
    const actualMain=data.events.filter(e=>e.date.startsWith(String(y))).length;
    const carried=data.events.length-actualMain;
    const upcoming=scheduleRows(y).find(e=>e.source==='本文'&&e.date>=TODAY&&e.target==='all'&&!e.needs_confirmation);
    html+=`<div class="card source-card">
      <div class="row between"><b>${esc(data.source_title)}</b><span class="tag draft">案</span></div>
      <p class="sub">資料日：${esc(data.source_date)} ｜ 行事表 ${actualMain}件${carried?`＋前年引継ぎ${carried}件`:''}</p>
      <div class="schedule-alert">予定表は案です。対象者や時刻の記載がない項目は補完していません。通知・出欠集計は行いません。</div>
    </div>`;
    if(upcoming) html+=`<div class="card next"><div class="sub">区民向けの次の掲載予定（案）</div><div class="big">${fmt(upcoming.date)} ${esc(upcoming.time||'')}</div><div>${esc(upcoming.title)}</div></div>`;
    html+=ruleSummary(data);
    html+=`<div class="filters">${scheduleFilterLabels.map(([k,l])=>`<button class="${S.filter===k?'on':''}" data-act="filter" data-f="${k}">${l}</button>`).join('')}</div>
      <div class="row between schedule-count"><span>${rows.length}件</span><button class="ghost small" data-act="printSchedule">表示中の予定を印刷</button></div>`;
    let group='';
    for(const e of rows) {
      const ym=`${e.date.getFullYear()}年${e.date.getMonth()+1}月${e.carryover?'（前年引継ぎ）':''}`;
      if(ym!==group){group=ym;html+=`<div class="month">${ym}</div>`;}
      html+=actualRow(e);
    }
    if(!rows.length) html+='<div class="empty">この条件の掲載予定はありません。</div>';
    return html+`<p class="sub">出典：${esc(data.source_title)}（${esc(data.source_date)}付）。私的な手書きメモは掲載していません。</p>`;
  }
  function openScheduleEvent(id) {
    const e=scheduleRows(S.scheduleYear).find(x=>x.id===id);
    if(!e) return;
    openSheet(`<h2>${esc(e.title)}</h2>
      <div class="schedule-tags"><span class="tag draft">案</span>${e.needs_confirmation?'<span class="tag review">要確認</span>':''}</div>
      <dl class="kv">
        <dt>日付</dt><dd>${e.date.getFullYear()}年${esc(scheduleDate(e))}</dd>
        <dt>時刻</dt><dd>${esc(scheduleTime(e))}</dd>
        <dt>対象者</dt><dd>${esc(actualAudience(e))}</dd>
        <dt>担当</dt><dd>${esc(e.owner||'記載なし')}</dd>
        ${e.detail?`<dt>備考</dt><dd>${esc(e.detail)}</dd>`:''}
        <dt>出典</dt><dd>${esc(e.basis||'予定表冒頭欄')}${e.source_no?`（No.${e.source_no}）`:'（冒頭欄）'}</dd>
      </dl>
      ${e.needs_confirmation?`<div class="schedule-alert"><b>確認が必要です</b><div>${esc(e.confirmation_reason||'原本をご確認ください。')}</div>${e.alternative_date?`<div>冒頭欄の日付：${esc(e.alternative_date)}</div>`:''}</div>`:''}
      <p class="sub">この予定は原本の案を転記したものです。通知・参加の割当は未確定です。</p>`);
  }

  // ---------- 当番 ----------
  function dutyNotes() {
    const past = EVENTS.filter(e => e.target === 'duty' && e.date < TODAY).slice(-2).reverse();
    const texts = ['灯油ストーブのタンクが残り3分の1。次の当番で補充をお願いします。', 'トイレットペーパー補充済み。玄関の電球が切れかけています（区長に連絡済み）。'];
    const dummy = past.map((e, i) => ({ date: iso(e.date), by: D.hh(e.duty[0]).name + '（責任者）', text: texts[i] }));
    return [...store.notes, ...dummy];
  }
  function renderToban() {
    const months = [];
    for (let i = 0; i < 6; i++) {
      const ev = EVENTS.find(e => e.target === 'duty' && e.date.getFullYear() === new Date(TODAY.getFullYear(), TODAY.getMonth() + i, 1).getFullYear()
        && e.date.getMonth() === new Date(TODAY.getFullYear(), TODAY.getMonth() + i, 1).getMonth());
      if (ev) months.push(ev);
    }
    const h = me();
    let html = `<h2>当番</h2><div class="lock">当番日・世帯・申し送りはデモ用の架空データです。実際の割当は未登録です。</div><p class="sub">あなたの世帯：<b>${esc(h.name)}</b></p>
      <h3>公民館の整理清掃（毎月1回・5世帯）</h3>
      <p class="sub">公民館使用規定 第7条「毎月1回5名程度とし、順番に実施する」。★は責任者（日誌を書いて次の当番へ申し送る）。</p>`;
    months.forEach(ev => {
      const mine = ev.duty.includes(store.me);
      html += `<div class="card ${mine ? 'hl' : ''}"><div class="row between"><b>${ev.date.getMonth() + 1}月　${fmt(ev.date)} ${esc(ev.time)}〜</b>${ev.date < TODAY ? '<span class="tag gray">済</span>' : mine ? '<span class="tag me">あなた</span>' : ''}</div>
        <ul class="duty-list">${ev.duty.map((id, i) => `<li class="${id === store.me ? 'me' : ''}">${i === 0 ? '★' : '・'}${esc(D.hh(id).name)}${D.hh(id).line ? '' : ' <span class="tag gray">LINEなし</span>'}</li>`).join('')}</ul>
        ${mine && ev.date >= TODAY ? `<button class="ghost small" style="margin-top:6px" data-act="swap">都合が悪い（交代をお願いする）</button>` : ''}</div>`;
    });
    html += `<h3>申し送り（公民館の日誌）</h3>
      <div class="card"><textarea id="note-text" placeholder="例：洗剤が切れたので補充しました"></textarea>
      <div class="row" style="margin-top:6px"><span class="sub grow">当番の世帯と役員が書けます</span><button class="btn small" data-act="addNote">書き込む</button></div></div>
      ${dutyNotes().map(n => `<div class="note"><div class="meta">${esc(n.date)}　${esc(n.by)}</div>${esc(n.text)}</div>`).join('')}`;
    html += `<h3>農村公園の清掃・除草（5〜10月）</h3>
      <p class="sub">農村公園管理運営規定 第5条「5月より10月までの期間、各月始めを原則として、出払いまたは序立などにより実施する」。組の順番で受け持つ例。</p>
      <table class="t"><tr><th>月</th><th>日付（仮）</th><th>受け持ち</th></tr>
      ${[5, 6, 7, 8, 9, 10].map(m => {
        const y = TODAY.getMonth() + 1 > 10 ? Y + 1 : Y;
        const ev = EVENTS.find(e => e.date.getFullYear() === y && e.date.getMonth() + 1 === m && /農村公園/.test(e.title));
        const k = D.parkKumi(m);
        return `<tr style="${k === h.kumi ? 'font-weight:700;color:var(--accent)' : ''}"><td>${m}月</td><td>${ev ? fmt(ev.date) : ''}</td><td>${k}組${k === h.kumi ? '（あなたの組）' : ''}</td></tr>`;
      }).join('')}</table>
      <h3>除雪</h3>
      <div class="card">組ごとに自主的に行います（規約第12条「別表『区域分担表』により、それぞれの組が自主的に行う」）。<br>
      <button class="linkish" data-act="focus" data-id="M-組-${h.kumi}" data-layer="kumi">地図で${h.kumi}組の範囲を見る</button></div>`;
    if (isOfficer()) {
      const reg = D.households.filter(x => x.line).length;
      html += `<h3>世帯台帳 <span class="tag officer">役員だけ</span></h3>
        <p class="sub">登録済み ${reg} / ${D.households.length} 世帯。LINEを使わない世帯には紙の当番表と隣組から連絡。</p>
        <details class="card"><summary>世帯の一覧を開く</summary>
        <table class="t"><tr><th>世帯</th><th>区分</th><th>当番</th><th>LINE</th></tr>
        ${D.households.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.type)}</td><td>${x.duty ? '○' : '—'}</td><td>${x.line ? '○' : '<b>紙</b>'}</td></tr>`).join('')}</table></details>`;
    }
    html += `<div class="row" style="margin-top:12px"><button class="ghost grow" data-act="printDuty">当番表を印刷（1年分・回覧板用）</button></div>`;
    return html;
  }

  // ---------- 畑 ----------
  function renderHatake() {
    const counts = {};
    Object.keys(D.PARCEL_STATES).forEach(k => counts[k] = 0);
    D.parcels.forEach(p => counts[pState(p)]++);
    let html = `<h2>畑（区有地の区画）</h2>
      <p class="sub">区の財産（田・畑・山林・原野＝共有財産の経緯 6項）のうち、区画に分けて貸しているもの。区内に住む人だけが使える（同 8項）。区画はすべて架空。</p>
      <div class="states">${Object.entries(D.PARCEL_STATES).map(([k, v]) => `<div><span class="dot" style="background:${v.color}"></span> ${k}<b>${counts[k]}</b></div>`).join('')}</div>
      <div class="row" style="margin:12px 0"><button class="btn grow" data-act="patrol">見回りを報告する（写真つき）</button>
      <button class="ghost" data-act="focus" data-id="F-01" data-layer="hatake">地図</button></div>
      ${D.parcels.map(p => {
        const st = pState(p);
        return `<button class="parcel" data-act="parcel" data-id="${p.id}">
          <span class="dot" style="background:${D.PARCEL_STATES[st].color};width:16px;height:16px"></span>
          <span class="id">${p.id}</span>
          <span class="grow">${p.chimoku}・${are(p.area)}・${esc(p.shio)}<br><span class="sub">${st}　${isOfficer() ? (p.user ? esc(D.hh(p.user).name) : '空き') : (p.user ? '利用中' : '空き')}</span></span>
        </button>`;
      }).join('')}
      <h3>最近の見回り</h3>
      ${allPatrols().slice(0, 5).map(r => `<div class="note"><div class="meta">${esc(r.date)}　${esc(r.parcel)}　${esc(r.state)}　${esc(r.by)}${r.photo ? '　📷' : ''}</div>${esc(r.memo)}</div>`).join('')}
      <h3>汐の受益と費用の按分 <span class="tag officer">役員だけ</span></h3>`;
    if (!isOfficer()) {
      html += `<div class="lock">区画の利用者と費用の按分は役員だけが見られます。上の「見る人」を役員にすると表示されます。</div>`;
      return html;
    }
    const by = {};
    D.parcels.forEach(p => {
      const s = by[p.shio] || (by[p.shio] = { parcels: [], area: 0, users: new Set() });
      if (p.user) { s.parcels.push(p); s.area += p.area; s.users.add(p.user); }
    });
    html += `<p class="sub">水番費用は受益者の直接負担（規約第11条4項：大泉汐・東村汐）。水路工事費は汐水利権者と受益者で負担（道路・水路に関する規定 第1条4項）。</p>
      <table class="t"><tr><th>水系</th><th class="num">利用中の区画</th><th class="num">面積</th><th class="num">世帯</th></tr>
      ${Object.entries(by).map(([k, s]) => `<tr><td>${esc(k)}</td><td class="num">${s.parcels.length}</td><td class="num">${are(s.area)}</td><td class="num">${s.users.size}</td></tr>`).join('')}</table>
      <div class="card" style="margin-top:10px">
        <div class="row"><select class="field" id="cost-shio" style="width:auto">${Object.keys(by).map(k => `<option ${k === S.costShio ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
        <input type="number" id="cost" class="grow" min="0" step="1000" placeholder="費用（円）を入れる" value="${esc(S.cost)}"></div>
        <p class="sub">面積で割った例。按分のしかた（面積割・世帯割）は総会・議員会で決める。</p>
        <div id="cost-out">${costTable(by)}</div>
      </div>`;
    return html;
  }
  function costTable(by) {
    const s = by[S.costShio];
    const cost = Number(S.cost);
    if (!s || !cost) return '<p class="sub">費用を入れると、区画ごとの負担額が出ます。</p>';
    return `<table class="t"><tr><th>区画</th><th>利用世帯</th><th class="num">面積</th><th class="num">負担額</th></tr>
      ${s.parcels.map(p => `<tr><td>${p.id}</td><td>${esc(D.hh(p.user).name)}</td><td class="num">${are(p.area)}</td><td class="num">${Math.round(cost * p.area / s.area).toLocaleString()}円</td></tr>`).join('')}</table>`;
  }
  function parcelInfo(p) {
    const st = pState(p);
    return `<dl class="kv">
      <dt>地目</dt><dd>${p.chimoku}（区有地）</dd><dt>面積</dt><dd>${p.area.toLocaleString()}㎡（${are(p.area)}）</dd>
      <dt>水系</dt><dd>${esc(p.shio)}</dd>
      <dt>状態</dt><dd><span class="dot" style="background:${D.PARCEL_STATES[st].color}"></span> ${st}（${D.PARCEL_STATES[st].note}）</dd>
      <dt>利用</dt><dd>${isOfficer() ? (p.user ? esc(D.hh(p.user).name) : '空き（貸し出せる）') : (p.user ? '利用中' : '空き')}</dd>
      <dt>見回り</dt><dd>${esc(pLast(p))}</dd></dl>`;
  }
  function openParcel(id) {
    const p = parcelById(id);
    const rs = allPatrols().filter(r => r.parcel === id);
    openSheet(`<h2>区画 ${p.id}</h2>${parcelInfo(p)}
      ${!isOfficer() ? '<p class="sub">利用している世帯名は役員だけが見られます。</p>' : ''}
      <div class="row"><button class="btn grow" data-act="patrol" data-id="${p.id}">見回りを報告</button>
      <button class="ghost" data-act="focus" data-id="${p.id}" data-layer="hatake">地図で見る</button></div>
      <h3>見回りの記録</h3>${rs.length ? rs.map(r => `<div class="note"><div class="meta">${esc(r.date)}　${esc(r.state)}　${esc(r.by)}</div>${esc(r.memo)}</div>`).join('') : '<p class="sub">まだありません</p>'}`);
  }
  function openPatrol(id) {
    openSheet(`<h2>見回りの報告</h2>
      <label>区画<select class="field" id="pt-parcel">${D.parcels.map(p => `<option value="${p.id}" ${p.id === id ? 'selected' : ''}>${p.id}（${p.chimoku}・${esc(p.shio)}）</option>`).join('')}</select></label>
      <h3>いまの状態</h3>
      <div class="radio-row">${Object.keys(D.PARCEL_STATES).map((k, i) => `<label><input type="radio" name="pt-state" value="${k}" ${i === 0 ? 'checked' : ''}>${k}</label>`).join('')}</div>
      <h3>メモ</h3><textarea id="pt-memo" placeholder="例：畦の草が伸びて水路にかかっている"></textarea>
      <h3>写真</h3><input type="file" id="pt-photo" accept="image/*" capture="environment"><div id="pt-prev"></div>
      <p class="sub">本番は写真を区の Google ドライブに保存。デモでは保存しません。</p>
      <button class="btn" style="width:100%;margin-top:10px" data-act="patrolSave">報告する</button>`);
  }

  // ---------- 規約 ----------
  function renderKiyaku() {
    if (S.doc) {
      return `<button class="ghost small back" data-act="docBack">← 規約の一覧へ</button>
        <div class="md" id="doc">${S.docHtml || '<p class="sub">読み込み中…</p>'}</div>`;
    }
    const kiyakuList = hasKiyaku()
      ? `<p class="sub">原本PDF（スキャン）を書き起こしたもの。ページ番号を押すと原本の画像が開きます。</p>
      <div class="doc-list">${D.docs.map(d => `<button data-act="doc" data-file="${esc(d.file)}"><span class="no">${d.file.slice(0, 2)}</span>${esc(d.title)}</button>`).join('')}</div>`
      : `<div class="lock">このネット公開版では、規約集の本文と原本の画像を暗号化して置いています。合言葉を入れた端末だけで読めます（区民への公開範囲は議員会で決めます）。</div>
      ${passForm()}
      <div class="doc-list" style="margin-top:8px">${D.docs.map(d => `<button data-act="noKiyaku"><span class="no">${d.file.slice(0, 2)}</span>${esc(d.title)}</button>`).join('')}</div>`;
    return `<h2>規約・様式</h2>
      <h3>規約集</h3>
      ${kiyakuList}
      <h3>今年の決定事項（総会で決まる額）</h3>
      <div class="card"><p class="sub" style="margin-top:0">規約には額が書かれていません。総会のあとに役員が入れておくと、質問ボットも答えられます。</p>
      <table class="t"><tr><th>項目</th><th>額</th><th>根拠</th></tr>
      ${D.decisions.map(([k, b]) => `<tr><td>${esc(k)}</td><td class="sub">総会資料から入力</td><td class="sub">${esc(b)}</td></tr>`).join('')}</table></div>
      ${hasKiyaku() ? `<h3>原本の画像</h3>
      <div class="row"><input type="number" id="pg-no" min="1" max="87" value="${S.page}" style="width:90px"><button class="ghost small" data-act="pageGo">ページを開く</button></div>` : ''}
      <h3>様式</h3>
      <div class="doc-list">${['委任状（総会を欠席するとき）', '入区の誓約書・同意書', '公民館の使用申込', '役員の辞退届'].map(t => `<button data-act="form">${esc(t)}</button>`).join('')}</div>
      ${!LOCAL && hasKiyaku() ? `<p class="sub" style="margin-top:14px">この端末は合言葉を覚えています。人に端末を渡すときは <button class="linkish" data-act="forgetPass">この端末の合言葉を消す</button></p>` : ''}`;
  }

  // 公開版の規約集：k/ の暗号文を合言葉で開く（形式は ../build_private.mjs の頭に書いてある）
  const normPass = s => s.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '');
  const b64bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function fetchBin(name, opt) {
    const r = await fetch(`k/${name}.bin`, opt);
    if (!r.ok) throw new Error(`k/${name}.bin が読めません（${r.status}）`);
    return new Uint8Array(await r.arrayBuffer());
  }
  const openBin = (key, name, buf) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12), additionalData: new TextEncoder().encode(name) }, key, buf.subarray(12));
  function setYotei(d) {
    REAL_SCHEDULES = d.schedules; GOMI = d.gomi;
    mostRecentScheduleYear = Math.max(...Object.keys(REAL_SCHEDULES).map(Number));
    S.scheduleYear = REAL_SCHEDULES[String(Y)] ? Y : mostRecentScheduleYear;
    K.yotei = 'open';
  }
  async function loadYotei(key) {
    try {
      if (LOCAL) {
        const r = await fetch('/' + ['区アプリ', '予定資料（非公開）', '予定データ.json'].map(encodeURIComponent).join('/'), { cache: 'no-cache' });
        if (!r.ok) throw new Error(r.status);
        setYotei(await r.json());
      } else setYotei(JSON.parse(new TextDecoder().decode(await openBin(key, 'yotei', await fetchBin('yotei', { cache: 'no-cache' })))));
    } catch (e) { K.yotei = 'error'; }
    if (S.tab === 'yotei') render(false);
  }
  async function unlock(pass, fromStore) {
    K.state = 'checking'; K.err = '';
    if (S.tab === 'kiyaku' || S.tab === 'yotei') render(false);
    try {
      if (!window.crypto || !crypto.subtle) throw new Error('このブラウザでは暗号を開けません');
      const r = await fetch('k/index.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(`k/index.json が読めません（${r.status}）`);
      K.idx = await r.json();
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normPass(pass)), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64bytes(K.idx.salt), iterations: K.idx.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const buf = await fetchBin('docs', { cache: 'no-cache' });
      let pt;
      try { pt = await openBin(key, 'docs', buf); } catch (e) { throw Object.assign(new Error('合言葉が違います'), { wrong: true }); }
      K.files = JSON.parse(new TextDecoder().decode(pt)).files;
      K.key = key; K.state = 'open';
      loadYotei(key);
      localStorage.setItem(PASS_KEY, pass);
      if (!fromStore) toast('予定と規約集を開きました。この端末は合言葉を覚えます');
    } catch (e) {
      K.state = 'locked';
      if (e.wrong && fromStore) { localStorage.removeItem(PASS_KEY); K.err = '合言葉が変わりました。新しい合言葉を入れてください'; }
      else K.err = e.message;
    }
    if (['kiyaku', 'line', 'yotei'].includes(S.tab)) render(false);
  }
  function forgetPass() {
    localStorage.removeItem(PASS_KEY);
    Object.assign(K, { state: 'locked', err: '', key: null, files: null, yotei: 'none' });
    REAL_SCHEDULES = {}; GOMI = [];
    S.doc = null; render(true);
    toast('この端末の合言葉を消しました');
  }

  async function openDoc(file) {
    S.doc = file; S.docHtml = '';
    render(true);
    try {
      let md;
      if (LOCAL) {
        const r = await fetch('/' + encodeURIComponent('規約集') + '/' + encodeURIComponent(file));
        if (!r.ok) throw new Error(r.status);
        md = await r.text();
      } else {
        md = K.files && K.files[file];
        if (md == null) throw new Error('この文書は暗号化した規約集に入っていません');
      }
      let html = window.marked ? window.marked.parse(md, { breaks: true }) : `<pre>${esc(md)}</pre>`;
      html = html.replace(/p\.(\d{1,2})(?:([–\-〜~])(\d{1,2}))?/g, (all, a, sep, b) =>
        `p.<a class="pg" role="button" tabindex="0" title="原本 p.${a} を開く" data-act="page" data-p="${a}">${a}</a>` + (b ? `${sep}<a class="pg" role="button" tabindex="0" title="原本 p.${b} を開く" data-act="page" data-p="${b}">${b}</a>` : ''));
      S.docHtml = html;
    } catch (e) {
      S.docHtml = `<p>規約集を読み込めませんでした（${esc(e.message)}）。${LOCAL ? 'serve.py から開いているか確かめてください。' : ''}</p>`;
    }
    if (S.tab === 'kiyaku' && S.doc === file) render(true);
  }
  function bindDoc() {
    $$('#doc a[href]').forEach(a => {
      const href = decodeURIComponent(a.getAttribute('href'));
      if (/\.md$/.test(href)) { a.dataset.act = 'doc'; a.dataset.file = href.split('/').pop(); a.removeAttribute('href'); a.style.cursor = 'pointer'; a.style.textDecoration = 'underline'; }
    });
  }
  async function openPage(n) {
    if (!hasKiyaku()) return toast('規約タブで合言葉を入れると原本を見られます');
    n = Math.max(1, Math.min(87, n | 0));
    S.page = n;
    const name = `p${String(n).padStart(3, '0')}`;
    const blank = '<p class="sub">このページは白紙です（画像なし）。</p>';
    const head = `<h2>原本 PDF p.${n}</h2>
      <div class="row" style="margin-bottom:8px"><button class="ghost small" data-act="page" data-p="${n - 1}">← 前</button><span class="grow"></span><button class="ghost small" data-act="page" data-p="${n + 1}">次 →</button></div>`;
    if (LOCAL) {
      openSheet(head + `<img class="page-img" alt="原本 p.${n}" src="/${encodeURIComponent('原本画像')}/${name}.png" onerror="this.replaceWith(Object.assign(document.createElement('p'),{textContent:'このページは白紙です（画像なし）。',className:'sub'}))">`);
      return;
    }
    if (!K.idx.pages.includes(n)) return openSheet(head + blank);
    openSheet(head + '<div id="page-box"><p class="sub">原本を開いています…</p></div>');
    try {
      const pt = await openBin(K.key, name, await fetchBin(name));
      if (S.page !== n || $('#sheet').hidden) return;
      if (K.url) URL.revokeObjectURL(K.url);
      K.url = URL.createObjectURL(new Blob([pt], { type: 'image/png' }));
      const box = $('#page-box');
      if (box) box.innerHTML = `<img class="page-img" alt="原本 p.${n}" src="${K.url}">`;
    } catch (e) {
      const box = $('#page-box');
      if (box && S.page === n) box.innerHTML = `<p class="err">原本を開けませんでした（${esc(e.message || '復号できません')}）</p>`;
    }
  }

  // ---------- シートとお知らせ ----------
  function openSheet(html) {
    $('#sheet').innerHTML = `<button class="ghost small close" data-act="close">閉じる</button>` + html;
    $('#sheet').hidden = false; $('#sheet-back').hidden = false;
    $('#sheet').scrollTop = 0;
  }
  function closeSheet() { $('#sheet').hidden = true; $('#sheet-back').hidden = true; }
  let toastTimer;
  function toast(t) {
    const el = $('#toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, 3200);
  }
  function openRegister() {
    openSheet(`<h2>登録のしかた（全世帯）</h2>
      <ol class="steps">
        <li>回覧板や総会で配る <b>QRコード</b> を読み取って、区の公式アカウントを友だち追加</li>
        <li>メニューから <b>組 → 世帯</b> を選ぶ<br><span class="sub">1世帯から家族が何人登録してもよい</span></li>
        <li><b>使い道に同意</b>：「区の連絡・当番・行事の案内に使い、区の外には出しません」</li>
        <li><b>役員が承認</b>すると見られるようになる<br><span class="sub">区の外の人が地図や当番表を見られないように</span></li>
      </ol>
      <div class="lock">LINEを使わない世帯には、印刷した当番表・予定表を回覧板で。お知らせは隣組や家族から。</div>`);
  }
  function openPending() {
    openSheet(`<h2>登録の承認待ち <span class="tag officer">管理者</span></h2>
      ${D.pending.map((p, i) => {
        const done = store.approved.includes(i) ? '承認済み' : store.rejected.includes(i) ? '見送り' : '';
        return `<div class="card"><b>${esc(p.name)}</b><div class="sub">${esc(p.line)}　申請 ${esc(p.when)}</div>
          ${done ? `<span class="tag gray">${done}</span>` : `<div class="row" style="margin-top:6px"><button class="btn small" data-act="approve" data-i="${i}">承認</button><button class="ghost small" data-act="reject" data-i="${i}">見送り</button></div>`}</div>`;
      }).join('')}
      <p class="sub">本人かどうかは、組の役員や隣組に確かめてから承認する。</p>`);
  }

  // ---------- 印刷 ----------
  function printOut(html) {
    $('#print').innerHTML = html + `<div class="foot">烏帽子区（デモ・架空の日程と世帯）　印刷日 ${iso(TODAY)}</div>`;
    window.print();
  }
  function printSchedule() {
    const data=REAL_SCHEDULES[String(S.scheduleYear)];
    if(!data) return toast('この年度の予定は未登録です');
    const list=selectedScheduleRows();
    const scope=S.scheduleMonth==='all'?'年間':S.scheduleMonth+'月';
    $('#print').innerHTML=`<h1>烏帽子区 ${reiwa(S.scheduleYear)}予定表（案）</h1><p>${scope} ｜ ${esc(scheduleFilterLabels.find(x=>x[0]===S.filter)?.[1]||'すべて')} ｜ ${list.length}件</p>
      <p>資料日：${esc(data.source_date)}　※案・確認用。確定通知ではありません。</p>
      <table><tr><th>日付</th><th>時刻</th><th>内容</th><th>担当</th><th>対象</th><th>備考</th></tr>
      ${list.map(e=>`<tr><td>${e.date.getFullYear()}年${esc(scheduleDate(e))}</td><td>${esc(e.time||'—')}</td><td>${esc(e.title)}</td><td>${esc(e.owner||'—')}</td><td>${esc(actualAudience(e))}</td><td>${esc([e.detail,e.confirmation_reason].filter(Boolean).join(' / '))}</td></tr>`).join('')}</table>
      <p>要確認と表示された項目は原本に照合してください。</p>
      <div class="foot">${esc(data.source_title)}（案）　印刷日 ${iso(TODAY)}</div>`;
    window.print();
  }
  function printDuty() {
    const rows = [];
    for (let i = 0; i < 12; i++) {
      const d = new Date(TODAY.getFullYear(), TODAY.getMonth() + i, 1);
      const ev = EVENTS.find(e => e.target === 'duty' && e.date.getFullYear() === d.getFullYear() && e.date.getMonth() === d.getMonth());
      if (ev) rows.push(`<tr><td>${d.getFullYear()}年${d.getMonth() + 1}月</td><td>${fmt(ev.date)} ${esc(ev.time)}</td><td>${ev.duty.map((h, j) => (j === 0 ? '★' : '') + esc(D.hh(h).name)).join('　')}</td></tr>`);
    }
    printOut(`<h1>烏帽子区 公民館清掃 当番表</h1>
      <table><tr><th>月</th><th>日時</th><th>当番（★責任者）</th></tr>${rows.join('')}</table>
      <p>都合が悪いときは、早めに区長または同じ月の当番と交代してください。責任者は日誌に申し送りを書いてください（公民館使用規定 第7条）。</p>`);
  }

  // ---------- 地図 ----------
  let map = null;
  const layers = {};
  const featLayers = {};
  let base = {}, baseKey = 'pale';
  const LAYERS = [['kuiki', '区域'], ['kumi', '組'], ['shio', '汐'], ['road', '作場道'], ['facility', '施設'], ['bousai', '防災'], ['clean', '清掃・草刈り'], ['hatake', '畑']];
  const onLayers = new Set(['kuiki', 'shio', 'road', 'facility', 'hatake']);
  const popupHtml = f => `<div class="pop"><h4>${esc(f.name)}</h4><div>${esc(f.info || '')}</div>${f.basis ? `<div class="b">根拠：${esc(f.basis)}</div>` : ''}
    ${f.added && isAdmin() ? `<button class="ghost" data-act="delDrawn" data-id="${f.id}">この線を消す</button>` : ''}</div>`;
  const parcelPopup = p => `<div class="pop"><h4>区画 ${p.id}</h4>${parcelInfo(p)}<button class="btn" data-act="patrol" data-id="${p.id}">見回りを報告</button></div>`;

  function styleFor(f) {
    if (f.layer === 'kuiki') return { color: '#2f5d50', weight: 3, dashArray: '10 6', fillOpacity: 0.03 };
    if (f.layer === 'kumi') return { color: '#2c6cb0', weight: 1.5, fillColor: '#2c6cb0', fillOpacity: 0.06 };
    if (f.layer === 'clean') return f.kind === 'area' ? { color: '#e0861b', weight: 2, dashArray: '6 4', fillOpacity: 0.18 } : { color: '#e0861b', weight: f.weight || 12, opacity: 0.4 };
    if (f.layer === 'road') return { color: '#8a5a2b', weight: 4, dashArray: '8 6' };
    if (f.layer === 'shio') return { color: f.color || '#1d6fd1', weight: 5, opacity: 0.9 };
    if (f.layer === 'bousai') return { color: f.color || '#c8372d', weight: 3, dashArray: f.dash ? '6 6' : null };
    if (f.layer === 'hatake') return { color: '#3f8f3a', weight: 2, fillOpacity: 0.45 };
    return { color: '#2f5d50', weight: 2, fillOpacity: 0.15 };
  }
  function addFeature(f) {
    let lyr;
    if (f.kind === 'point') {
      const cls = 'mk' + (f.danger ? ' danger' : '') + (/^M-集合/.test(f.id) ? ' kumi' : '');
      lyr = L.marker(f.latlng, { icon: L.divIcon({ className: cls, html: esc(f.icon || '●'), iconSize: [28, 28] }) });
    } else if (f.kind === 'line') {
      lyr = L.polyline(f.latlngs, styleFor(f));
    } else {
      lyr = L.polygon(f.latlngs, styleFor(f));
    }
    lyr.bindPopup(() => popupHtml(f));
    lyr.addTo(layers[f.layer] || layers.facility);
    featLayers[f.id] = lyr;
    if (f.layer === 'kumi') {
      const c = L.polygon(f.latlngs).getBounds().getCenter();
      L.marker(c, { interactive: false, icon: L.divIcon({ className: 'kumi-label', html: esc(f.name), iconSize: [60, 24] }) }).addTo(layers.kumi);
    }
  }
  function addParcel(p) {
    const st = pState(p);
    const lyr = L.polygon(p.latlngs, { color: D.PARCEL_STATES[st].color, fillColor: D.PARCEL_STATES[st].color, weight: 2, fillOpacity: 0.55 });
    lyr.bindPopup(() => parcelPopup(p));
    lyr.bindTooltip(p.id, { direction: 'top' });
    lyr.addTo(layers.hatake);
    featLayers[p.id] = lyr;
  }
  function refreshParcel(id) {
    const p = parcelById(id), lyr = featLayers[id];
    if (!p || !lyr) return;
    const c = D.PARCEL_STATES[pState(p)].color;
    lyr.setStyle({ color: c, fillColor: c });
  }
  function initMap() {
    if (map) return;
    map = L.map('map', { zoomControl: false });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const attr = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
    base.pale = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', { maxZoom: 18, attribution: attr });
    base.photo = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', { maxZoom: 18, attribution: attr });
    base.pale.addTo(map);
    LAYERS.forEach(([k]) => layers[k] = L.layerGroup());
    D.features.forEach(addFeature);
    D.parcels.forEach(addParcel);
    store.drawn.forEach(addFeature);
    onLayers.forEach(k => layers[k].addTo(map));
    sinkAreas();
    map.fitBounds(L.polygon(D.features[0].latlngs).getBounds(), { padding: [10, 60] });
    // 描いている間は、線や区画のポップアップより先に地図のタップを受け取る（ドラッグで動かしたときは点を置かない）
    const mc = map.getContainer();
    let downAt = null;
    mc.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; }, true);
    mc.addEventListener('click', e => {
      if (!S.draw || e.target.closest('.leaflet-control')) return;
      if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
      e.stopPropagation(); e.preventDefault();
      addDrawPoint(map.mouseEventToLatLng(e));
    }, true);
  }
  // 区域と組の面は下に敷く（上にあると畑や施設を押せなくなる）
  const sinkAreas = () => ['kumi', 'kuiki'].forEach(k => onLayers.has(k) && layers[k].eachLayer(l => l.bringToBack && l.bringToBack()));
  function setLayer(k, on) {
    if (on) { onLayers.add(k); layers[k].addTo(map); } else { onLayers.delete(k); map.removeLayer(layers[k]); }
    sinkAreas();
    renderMapUi();
  }
  function renderMapUi() {
    $('#map-chips').innerHTML = LAYERS.map(([k, l]) => `<button class="${onLayers.has(k) ? 'on' : ''}" data-act="layer" data-k="${k}">${l}</button>`).join('')
      + `<button class="base" data-act="base">${baseKey === 'pale' ? '航空写真に' : '地図に'}</button>`;
    const t = $('#map-tools');
    if (!isAdmin()) { t.innerHTML = ''; return; }
    if (!S.draw) {
      t.innerHTML = `<button class="btn small" data-act="drawStart" data-kind="line">＋線を描く</button><button class="btn small" data-act="drawStart" data-kind="area">＋区画を描く</button>`;
    } else {
      const need = S.draw.kind === 'line' ? 2 : 3;
      t.innerHTML = `<div class="hint">地図をタップして点を置く（${S.draw.pts.length}点）${S.draw.pts.length < need ? `・${need}点以上で完成` : ''}</div>
        <button class="btn small" data-act="drawDone" ${S.draw.pts.length < need ? 'disabled' : ''}>完成</button>
        <button class="ghost small" data-act="drawUndo">1点戻す</button><button class="ghost small" data-act="drawCancel">やめる</button>`;
    }
  }
  function focusFeature(id) {
    const lyr = featLayers[id];
    if (!lyr) return;
    if (lyr.getBounds) map.fitBounds(lyr.getBounds(), { maxZoom: 17, padding: [40, 80] });
    else map.setView(lyr.getLatLng(), 17);
    setTimeout(() => lyr.openPopup(), 350);
  }
  function addDrawPoint(latlng) {
    S.draw.pts.push(latlng);
    S.draw.shape.setLatLngs(S.draw.pts);
    L.circleMarker(latlng, { radius: 5, color: '#c8572d', fillOpacity: 1, interactive: false }).addTo(S.draw.group);
    renderMapUi();
  }
  function cancelDraw() {
    if (!S.draw) return;
    map.removeLayer(S.draw.group);
    S.draw = null;
    map.getContainer().style.cursor = '';
    if (S.tab === 'map') renderMapUi();
  }

  // ---------- ボタンの動き ----------
  const ACT = {
    go: el => go(el.dataset.tab),
    close: closeSheet,
    actualEv: el => openScheduleEvent(el.dataset.id),
    yoteiView: el => { S.yoteiView = el.dataset.v; render(true); },
    printGomi,
    actualYear: el => { S.scheduleYear=Number(el.dataset.y); S.scheduleMonth='all'; S.filter='all'; render(true); },
    filter: el => { S.filter = el.dataset.f; render(false); },
    focus: el => { closeSheet(); go('map', { focus: el.dataset.id, layer: el.dataset.layer }); },
    swap: () => toast('交代のお願いを送りました。役員と同じ月の当番の世帯にLINEで届きます（デモ）'),
    printSchedule, printDuty,
    addNote: () => {
      const t = $('#note-text').value.trim();
      if (!t) return toast('書く内容を入れてください');
      store.notes.unshift({ date: iso(TODAY), by: me().name, text: t }); save(); render(false); toast('申し送りを書き込みました');
    },
    parcel: el => openParcel(el.dataset.id),
    patrol: el => { if (map) map.closePopup(); openPatrol(el.dataset.id); },
    patrolSave: () => {
      const id = $('#pt-parcel').value;
      const st = $('input[name=pt-state]:checked').value;
      store.patrols.unshift({ date: iso(TODAY), parcel: id, state: st, memo: $('#pt-memo').value.trim() || '（メモなし）', by: me().name, photo: !!$('#pt-photo').files.length });
      store.parcelState[id] = st; save();
      refreshParcel(id); closeSheet(); rerender();
      toast(`${id} を「${st}」で報告しました。地図の色も変わります`);
    },
    doc: el => openDoc(el.dataset.file),
    docBack: () => { S.doc = null; render(true); },
    page: el => openPage(+el.dataset.p),
    pageGo: () => openPage(+$('#pg-no').value),
    form: () => toast('本番では印刷できる様式（PDF）を置きます。デモでは準備中'),
    noKiyaku: () => { toast('上の欄に合言葉を入れると読めます'); const i = $('#pass-in'); if (i) i.focus(); },
    forgetPass,
    register: openRegister,
    pending: openPending,
    approve: el => { store.approved.push(+el.dataset.i); save(); openPending(); renderSettingsExtra(); },
    reject: el => { store.rejected.push(+el.dataset.i); save(); openPending(); renderSettingsExtra(); },
    layer: el => setLayer(el.dataset.k, !onLayers.has(el.dataset.k)),
    base: () => { map.removeLayer(base[baseKey]); baseKey = baseKey === 'pale' ? 'photo' : 'pale'; base[baseKey].addTo(map); base[baseKey].bringToBack(); renderMapUi(); },
    drawStart: el => {
      const kind = el.dataset.kind;
      const group = L.layerGroup().addTo(map);
      const shape = (kind === 'line' ? L.polyline([], { color: '#c8572d', weight: 4, interactive: false }) : L.polygon([], { color: '#c8572d', weight: 2, fillOpacity: 0.2, interactive: false })).addTo(group);
      S.draw = { kind, pts: [], group, shape };
      map.closePopup();
      map.getContainer().style.cursor = 'crosshair';
      renderMapUi();
    },
    drawUndo: () => {
      if (!S.draw || !S.draw.pts.length) return;
      S.draw.pts.pop();
      S.draw.shape.setLatLngs(S.draw.pts);
      const ms = S.draw.group.getLayers().filter(l => l instanceof L.CircleMarker);
      if (ms.length) S.draw.group.removeLayer(ms[ms.length - 1]);
      renderMapUi();
    },
    drawCancel: cancelDraw,
    drawDone: () => {
      const opts = LAYERS.filter(([k]) => !['kuiki', 'kumi'].includes(k));
      openSheet(`<h2>${S.draw.kind === 'line' ? '線' : '区画'}に名前をつける</h2>
        <label>名前<input type="text" id="dr-name" placeholder="例：西村汐の分岐"></label>
        <label style="display:block;margin-top:8px">どの重ね図に入れるか<select class="field" id="dr-layer">${opts.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
        <label style="display:block;margin-top:8px">メモ<textarea id="dr-memo" placeholder="例：取水口は大きな石の脇"></textarea></label>
        <button class="btn" style="width:100%;margin-top:10px" data-act="drawSave">保存</button>
        <p class="sub">本番では区の Google ドライブの地図データに保存します。</p>`);
    },
    drawSave: () => {
      const name = $('#dr-name').value.trim() || '名前なし';
      const layer = $('#dr-layer').value;
      const f = { id: 'M-追加-' + Date.now(), layer, kind: S.draw.kind, name, info: $('#dr-memo').value.trim(), basis: '', added: true,
        color: layer === 'shio' ? '#1d6fd1' : undefined, latlngs: S.draw.pts.map(p => [p.lat, p.lng]) };
      store.drawn.push(f); save();
      cancelDraw(); closeSheet();
      addFeature(f);
      if (!onLayers.has(layer)) setLayer(layer, true);
      toast('地図に追加しました');
    },
    delDrawn: el => {
      const id = el.dataset.id;
      store.drawn = store.drawn.filter(f => f.id !== id); save();
      const lyr = featLayers[id];
      if (lyr) { lyr.remove(); delete featLayers[id]; }
      map.closePopup();
      toast('消しました');
    },
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'FORM') return;
    if (el.disabled) return;
    const f = ACT[el.dataset.act];
    if (f) { e.preventDefault(); f(el); }
  });
  document.addEventListener('submit', e => {
    if (e.target.id === 'pass-form') {
      e.preventDefault();
      const p = $('#pass-in').value;
      if (normPass(p).length < 4) { K.err = '合言葉を入れてください'; return render(false); }
      unlock(p, false);
      return;
    }
    if (e.target.id !== 'ask-form') return;
    e.preventDefault();
    const q = $('#ask-text').value.trim();
    if (!q) return;
    S.chat.push({ q, a: answer(q) });
    render(false);
    view.scrollTop = view.scrollHeight;
    const inp = $('#ask-text'); if (inp) inp.focus();
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'cost') { S.cost = e.target.value; updateCost(); }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'schedule-year') { S.scheduleYear=Number(e.target.value); S.scheduleMonth='all'; S.filter='all'; render(true); return; }
    if (e.target.id === 'gomi-kind') { S.gomiKind = e.target.value; render(false); return; }
    if (e.target.id === 'gomi-month') { S.gomiMonth = e.target.value; render(false); return; }
    if (e.target.id === 'schedule-month') { S.scheduleMonth=e.target.value; render(false); return; }
    if (e.target.id === 'cost-shio') { S.costShio = e.target.value; updateCost(); }
    if (e.target.id === 'pt-photo') {
      const file = e.target.files[0];
      if (!file) return;
      const img = document.createElement('img');
      img.className = 'photo-prev';
      img.src = URL.createObjectURL(file);
      $('#pt-prev').replaceChildren(img);
    }
  });
  function updateCost() {
    const by = {};
    D.parcels.forEach(p => {
      const s = by[p.shio] || (by[p.shio] = { parcels: [], area: 0 });
      if (p.user) { s.parcels.push(p); s.area += p.area; }
    });
    const out = $('#cost-out'); if (out) out.innerHTML = costTable(by);
  }
  $('#sheet-back').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  $$('#tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));

  // ---------- 見る人の切り替え ----------
  function renderSettingsExtra() {
    let ex = $('#settings-extra');
    if (!ex) { ex = document.createElement('div'); ex.id = 'settings-extra'; $('#settings').insertBefore(ex, $('#btn-reset')); }
    const left = D.pending.filter((_, i) => !store.approved.includes(i) && !store.rejected.includes(i)).length;
    ex.innerHTML = isAdmin() ? `<button class="btn small" data-act="pending" style="width:100%">登録の承認待ち（${left}件）</button>` : '';
  }
  function syncSettings() {
    $('#role-label').textContent = roleName();
    $('#sel-role').value = store.role;
    $('#sel-me').value = store.me;
    renderSettingsExtra();
  }
  $('#sel-me').innerHTML = D.households.filter(h => h.line).map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');
  $('#btn-settings').addEventListener('click', () => { $('#settings').hidden = !$('#settings').hidden; if (map) setTimeout(() => map.invalidateSize(), 0); });
  $('#sel-role').addEventListener('change', e => {
    store.role = e.target.value; save(); syncSettings();
    if (S.draw && !isAdmin()) cancelDraw();
    if (map) map.closePopup();
    rerender();
    toast(`「${roleName()}」に見えている画面に切り替えました`);
  });
  $('#sel-me').addEventListener('change', e => { store.me = e.target.value; save(); rerender(); });
  $('#btn-reset').addEventListener('click', () => { localStorage.removeItem(KEY); location.reload(); });

  syncSettings();
  if (IN_LINE) {
    document.body.classList.add('in-line');
    $('#tabs button[data-tab=line]').hidden = true;
  }
  const first = PARAMS.get('tab');
  go(TABS.includes(first) ? first : 'yotei');
  if (LOCAL) loadYotei();
  if (!LOCAL && localStorage.getItem(PASS_KEY)) unlock(localStorage.getItem(PASS_KEY), true);
})();
