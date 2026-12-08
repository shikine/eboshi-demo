// 烏帽子区アプリ デモ用データ。
// 世帯・地図の線と場所・日程・畑の区画は、すべて説明用の架空のもの（実在の世帯・場所ではない）。
// 規約の条文・根拠だけは 規約集/ の書き起こしに基づく。
(function () {
  'use strict';

  // ---------- 地図の基準（烏帽子区のおおよその位置。線や場所はダミー） ----------
  // 発掘報告書の記述「信濃境駅の西方に所在する烏帽子区」「信濃境駅から北西に約1.3km、烏帽子区に所在」から、
  // 駅の西、地理院地図の「烏帽子」の地名のあたりに置いた。区域の線は本物ではない。
  const CENTER = [35.8880, 138.2648];
  const SCALE = 0.75; // 下の座標（m）を縮めて使う
  const M_LAT = 111320;
  const M_LNG = 111320 * Math.cos(CENTER[0] * Math.PI / 180);
  // 東へ dx m、北へ dy m の地点（SCALE をかける）
  const P = (dx, dy) => [CENTER[0] + dy * SCALE / M_LAT, CENTER[1] + dx * SCALE / M_LNG];
  const rect = (x, y, w, h) => [P(x, y), P(x + w, y), P(x + w, y - h), P(x, y - h)];

  // ---------- 世帯（6組×8世帯の架空） ----------
  const LETTERS = 'ABCDEFGH';
  const households = [];
  for (let k = 1; k <= 6; k++) {
    for (let i = 0; i < 8; i++) {
      const n = (k - 1) * 8 + i + 1;
      households.push({
        id: 'H' + String(n).padStart(2, '0'),
        kumi: k,
        name: `${k}組 ${LETTERS[i]}さん宅`,
        type: '区民',
        duty: true,       // 公民館清掃の輪番に入る
        line: true,       // LINE で登録済み
      });
    }
  }
  const hh = id => households.find(h => h.id === id);
  Object.assign(hh('H08'), { type: '別荘所有者', duty: false, line: false });
  Object.assign(hh('H24'), { type: '不在者（区内に耕地）', duty: false, line: false });
  Object.assign(hh('H31'), { line: false, note: 'LINEを使わない世帯の例（紙の当番表・隣組から連絡）' });
  Object.assign(hh('H40'), { line: false, note: 'LINEを使わない世帯の例（紙の当番表・隣組から連絡）' });

  // ---------- 組（区域を3列×2段に分けたダミー） ----------
  // 格子点 G[col][row]（row 0=北, 1=中, 2=南）。少しずらして手描き風に。
  const G = [
    [P(-800, 640), P(-830, 10), P(-760, -560)],
    [P(-250, 700), P(-270, -20), P(-240, -640)],
    [P(290, 690), P(260, 30), P(300, -620)],
    [P(780, 560), P(820, -40), P(760, -500)],
  ];
  const kumiPolys = [];
  const kumiOrder = [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]; // 1〜3組=北側、4〜6組=南側
  kumiOrder.forEach(([c, r], i) => {
    kumiPolys.push({ kumi: i + 1, latlngs: [G[c][r], G[c + 1][r], G[c + 1][r + 1], G[c][r + 1]] });
  });
  const kuiki = [G[0][0], G[1][0], G[2][0], G[3][0], G[3][1], G[3][2], G[2][2], G[1][2], G[0][2], G[0][1]];
  const centroid = pts => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

  // ---------- 地図の地物（すべてダミー） ----------
  const BASIS_SHIO = '道路・水路に関する規定 第1条4項（区内の水路汐は4水系）';
  const features = [
    { id: 'M-区域', layer: 'kuiki', kind: 'area', name: '烏帽子区の区域（ダミー）', latlngs: kuiki,
      info: '規約第2条の別図「烏帽子区区域図」にあたるもの。原本PDFには別図が綴じられていない。', basis: '規約 第2条' },
    ...kumiPolys.map(k => ({
      id: `M-組-${k.kumi}`, layer: 'kumi', kind: 'area', name: `${k.kumi}組`, latlngs: k.latlngs, kumi: k.kumi,
      info: '除雪は組ごとに自主的に行う。災害時は組ごとに集まって安否確認。', basis: '規約 第12条（区域分担表）、地区防災計画 9)',
    })),
    { id: 'M-汐-東村', layer: 'shio', kind: 'line', name: '東村汐', color: '#1d6fd1',
      latlngs: [P(820, 500), P(520, 340), P(260, 140), P(110, -110), P(-40, -400), P(-150, -640)],
      info: '他集落との共用水路。水番費用は受益者の直接負担。', basis: BASIS_SHIO + '、規約 第11条4項' },
    { id: 'M-汐-大泉', layer: 'shio', kind: 'line', name: '大泉汐（阿原汐を含む）', color: '#0b4f9c',
      latlngs: [P(800, 160), P(560, 10), P(360, -190), P(220, -430), P(160, -610)],
      info: '他集落との共用水路。水番費用は受益者の直接負担。', basis: BASIS_SHIO + '、規約 第11条4項' },
    { id: 'M-汐-西村', layer: 'shio', kind: 'line', name: '西村汐（狢沢汐・川比良汐を含む）', color: '#3c8fe0',
      latlngs: [P(280, 690), P(40, 500), P(-210, 300), P(-450, 90), P(-650, -150), P(-830, -270)],
      info: '用水の取水は区民に限り最小限。新たな使用の申し出は区総会で決める。', basis: BASIS_SHIO + '、同規定 第3条' },
    { id: 'M-汐-母沢', layer: 'shio', kind: 'line', name: '母沢汐', color: '#6fb1f0',
      latlngs: [P(-120, 700), P(-350, 560), P(-560, 390), P(-820, 250)],
      info: '他集落との共用水路。', basis: BASIS_SHIO },
    { id: 'M-道-1', layer: 'road', kind: 'line', name: '作場道（南）', dash: true,
      latlngs: [P(-640, -440), P(-320, -300), P(0, -250), P(420, -360)],
      info: '作場道作り（出払い）で手入れする。', basis: '規約 第8条1項(2)、報酬規定 第7条(6)・第8条' },
    { id: 'M-道-2', layer: 'road', kind: 'line', name: '作場道（東）', dash: true,
      latlngs: [P(420, 520), P(460, 210), P(610, -90)],
      info: '作場道作り（出払い）で手入れする。', basis: '規約 第8条1項(2)' },
    { id: 'M-道-3', layer: 'road', kind: 'line', name: '作場道（北西）', dash: true,
      latlngs: [P(-520, 470), P(-470, 150), P(-560, -60)],
      info: '作場道作り（出払い）で手入れする。', basis: '規約 第8条1項(2)' },
    { id: 'M-公民館', layer: 'facility', kind: 'point', name: '烏帽子公民館（区の事務所）', icon: '館', latlng: P(-90, 80),
      info: '使用時間は午前8時〜午後10時。毎月1回、5名程度の当番で整理清掃。', basis: '規約 第3条、公民館使用規定 第3条・第7条' },
    { id: 'M-農村公園', layer: 'facility', kind: 'area', name: '農村公園', latlngs: rect(-400, -80, 90, 70),
      info: '5月〜10月の各月始めに清掃・除草（出払いまたは序立）。', basis: '農村公園管理運営規定 第5条' },
    { id: 'M-運動公園', layer: 'facility', kind: 'area', name: '運動公園', latlngs: rect(250, -450, 120, 80),
      info: '地区防災計画（令和7年版）の第一次避難場所。旧版では「農村公園」だった（規約集の食い違い5）。', basis: '地区防災計画 9)' },
    { id: 'M-倉庫', layer: 'bousai', kind: 'point', name: '防災資機材の置き場', icon: '備', latlng: P(-40, 50),
      info: '資機材は年2回（3月・9月）点検。', basis: '地区防災計画 6)' },
    { id: 'M-避難所', layer: 'bousai', kind: 'point', name: '第一次避難場所（運動公園）', icon: '避', latlng: P(310, -490), danger: true,
      info: '避難誘導班が誘導。組ごとに集まって安否確認してから向かう。', basis: '地区防災計画 9)' },
    { id: 'M-消火栓-1', layer: 'bousai', kind: 'point', name: '屋外消火栓', icon: '栓', latlng: P(-420, 300), info: '消火・対策班が使う。', basis: '地区防災計画 10)' },
    { id: 'M-消火栓-2', layer: 'bousai', kind: 'point', name: '屋外消火栓', icon: '栓', latlng: P(190, 240), info: '消火・対策班が使う。', basis: '地区防災計画 10)' },
    { id: 'M-消火栓-3', layer: 'bousai', kind: 'point', name: '屋外消火栓', icon: '栓', latlng: P(540, -200), info: '消火・対策班が使う。', basis: '地区防災計画 10)' },
    { id: 'M-危険-1', layer: 'bousai', kind: 'point', name: '危険箇所：急な斜面（例）', icon: '!', latlng: P(640, 430), danger: true,
      info: '各組の避難誘導班員が危険箇所を点検し、避難経路を決める。', basis: '地区防災計画 9)' },
    { id: 'M-危険-2', layer: 'bousai', kind: 'point', name: '危険箇所：水路があふれやすい（例）', icon: '!', latlng: P(-690, -120), danger: true,
      info: '各組の避難誘導班員が危険箇所を点検し、避難経路を決める。', basis: '地区防災計画 9)' },
    ...kumiPolys.map(k => {
      const c = centroid(k.latlngs);
      return { id: `M-集合-${k.kumi}`, layer: 'bousai', kind: 'point', name: `${k.kumi}組の集合場所（例）`, icon: String(k.kumi), latlng: [c[0] - 0.0011, c[1] + 0.0009],
        info: '災害時はここに集まって近所の安否を確認する。', basis: '地区防災計画 9)(3)' };
    }),
    ...kumiPolys.map(k => {
      const c = centroid(k.latlngs);
      const goal = P(310, -490);
      const mid = [(c[0] + goal[0]) / 2 + 0.0006, (c[1] + goal[1]) / 2 - 0.0008];
      return { id: `M-経路-${k.kumi}`, layer: 'bousai', kind: 'line', name: `${k.kumi}組の避難経路（例）`, color: '#c8372d', dash: true,
        latlngs: [c, mid, goal], info: '各組の避難誘導班員が決める。', basis: '地区防災計画 9)' };
    }),
    { id: 'M-清掃-汐あげ-大泉', layer: 'clean', kind: 'line', name: '大泉汐の汐あげ区間（例）', color: '#e0861b', weight: 12,
      latlngs: [P(800, 160), P(560, 10), P(360, -190)], info: '受益者で汐あげ。', basis: '規約 第11条4項、報酬規定 第7条(6)' },
    { id: 'M-清掃-汐あげ-東村', layer: 'clean', kind: 'line', name: '東村汐の汐あげ区間（例）', color: '#e0861b', weight: 12,
      latlngs: [P(820, 500), P(520, 340), P(260, 140)], info: '受益者で汐あげ。', basis: '規約 第11条4項、報酬規定 第7条(6)' },
    { id: 'M-清掃-作場道', layer: 'clean', kind: 'line', name: '作場道作りの範囲（例）', color: '#e0861b', weight: 12,
      latlngs: [P(-640, -440), P(-320, -300), P(0, -250)], info: '全世帯の出払い。欠席は出不足金。', basis: '規約 第8条1項(2)' },
    { id: 'M-清掃-公園', layer: 'clean', kind: 'area', name: '農村公園の清掃・除草範囲', color: '#e0861b', latlngs: rect(-410, -70, 110, 90),
      info: '5〜10月の各月始め。組の順番（序立）で受け持つ例。', basis: '農村公園管理運営規定 第5条' },
  ];

  // ---------- 畑の区画（すべて架空） ----------
  // 区有地＝区の財産（共有財産の経緯6項：田・畑・山林・原野）。区内在住者だけが使える（同8項）。
  const parcels = [
    { id: 'F-01', chimoku: '畑', x: -610, y: -170, w: 50, h: 35, shio: '西村汐', state: '耕作中', user: 'H03', last: '2026-10-12' },
    { id: 'F-02', chimoku: '畑', x: -555, y: -170, w: 45, h: 35, shio: '西村汐', state: '耕作中', user: 'H12', last: '2026-10-12' },
    { id: 'F-03', chimoku: '畑', x: -610, y: -212, w: 50, h: 30, shio: '西村汐', state: '休耕', user: null, last: '2026-10-12' },
    { id: 'F-04', chimoku: '田', x: 170, y: -290, w: 60, h: 40, shio: '大泉汐', state: '耕作中', user: 'H27', last: '2026-09-20' },
    { id: 'F-05', chimoku: '田', x: 240, y: -250, w: 50, h: 40, shio: '大泉汐', state: '耕作中', user: 'H30', last: '2026-09-20' },
    { id: 'F-06', chimoku: '田', x: 240, y: -297, w: 50, h: 35, shio: '大泉汐', state: '要草刈り', user: 'H33', last: '2026-09-20' },
    { id: 'F-07', chimoku: '畑', x: 10, y: -140, w: 55, h: 40, shio: '東村汐', state: '耕作中', user: 'H21', last: '2026-11-03' },
    { id: 'F-08', chimoku: '畑', x: 72, y: -190, w: 45, h: 40, shio: '東村汐', state: '放棄', user: null, last: '2026-11-03' },
    { id: 'F-09', chimoku: '田', x: -70, y: -250, w: 50, h: 35, shio: '東村汐', state: '耕作中', user: 'H44', last: '2026-11-03' },
    { id: 'F-10', chimoku: '畑', x: -490, y: 430, w: 60, h: 40, shio: '母沢汐', state: '耕作中', user: 'H05', last: '2026-08-30' },
    { id: 'F-11', chimoku: '畑', x: -423, y: 470, w: 40, h: 35, shio: '母沢汐', state: '休耕', user: 'H15', last: '2026-08-30' },
    { id: 'F-12', chimoku: '畑', x: -570, y: 340, w: 55, h: 35, shio: '母沢汐', state: '要草刈り', user: null, last: '2026-08-30' },
  ].map(p => ({ ...p, area: p.w * p.h, latlngs: rect(p.x, p.y, p.w, p.h) }));

  const PARCEL_STATES = {
    '耕作中': { color: '#3f8f3a', note: '使われている' },
    '休耕': { color: '#c9a227', note: '今年は作っていない' },
    '要草刈り': { color: '#e0681b', note: '草が伸びている。出払いや利用者に連絡' },
    '放棄': { color: '#a23b2c', note: '長く使われていない' },
  };

  const patrols = [
    { date: '2026-11-03', parcel: 'F-08', state: '放棄', memo: 'ススキが背丈ほど。境界の杭が見えない。', by: '財産管理部（例）' },
    { date: '2026-09-20', parcel: 'F-06', state: '要草刈り', memo: '畦の草が水路側に倒れている。', by: '財産管理部（例）' },
    { date: '2026-08-30', parcel: 'F-12', state: '要草刈り', memo: '空き区画。来年の貸し出し候補。', by: '財産管理部（例）' },
  ];

  // ---------- 行事（年ごとに作る。日付はすべて仮） ----------
  const nth = (y, m, wd, n) => { // m:1-12, wd:0=日, n番目
    const d = new Date(y, m - 1, 1);
    const shift = (wd - d.getDay() + 7) % 7;
    return new Date(y, m - 1, 1 + shift + (n - 1) * 7);
  };
  const lastWd = (y, m, wd) => {
    const d = new Date(y, m, 0);
    return new Date(y, m - 1, d.getDate() - ((d.getDay() - wd + 7) % 7));
  };

  const dutyPool = () => households.filter(h => h.duty);
  // 公民館清掃の当番（毎月5世帯、先頭が責任者）。2026年1月を起点に順に回す。
  function dutyFor(y, m) {
    const pool = dutyPool();
    const idx = ((y - 2026) * 12 + (m - 1)) * 5;
    return Array.from({ length: 5 }, (_, k) => pool[((idx + k) % pool.length + pool.length) % pool.length].id);
  }
  // 農村公園の清掃・除草：5〜10月を組の順番（序立）で受け持つ例
  const parkKumi = m => m - 4; // 5月=1組 … 10月=6組

  function events(y) {
    const E = [];
    const add = (date, o) => E.push({ date, ...o, id: `E${y}-${String(E.length + 1).padStart(3, '0')}` });
    add(nth(y, 1, 6, 2), { time: '19:00', type: '会議', title: '議員会（初総会の準備）', place: 'M-公民館', target: 'officer', basis: '規約 第24条〜第26条' });
    add(nth(y, 1, 0, 3), { time: '13:30', type: '会議', title: '初総会', place: 'M-公民館', target: 'all', attend: true,
      bring: '欠席するときは委任状を当日までに区長へ（出不足金は免除）', basis: '規約 第17条・第20条・第21条、第8条2項',
      detail: '議長・副議長の選挙、事業計画と予算、前年度の事業報告・決算・財産目録、区戸数・区民数の報告。' });
    for (let m = 1; m <= 12; m++) {
      add(nth(y, m, 0, 1), { time: '8:00', type: '当番', title: '公民館の整理清掃', place: 'M-公民館', target: 'duty', duty: dutyFor(y, m),
        bring: 'ぞうきん・ゴム手袋', basis: '公民館使用規定 第7条', detail: '5名程度の当番で。責任者が日誌（申し送り）を書いて次の当番へ。' });
    }
    add(nth(y, 3, 0, 2), { time: '9:00', type: '防災', title: '防災資機材の点検（春）', place: 'M-倉庫', target: 'officer', basis: '地区防災計画 6)' });
    add(lastWd(y, 4, 6), { time: '8:00', type: '作業', title: '作場道作りの下見', place: 'M-道-1', target: 'officer', basis: '報酬規定 第7条(6)' });
    add(nth(y, 4, 0, 3), { time: '7:00', type: '作業', title: '大泉汐の汐あげ', place: 'M-清掃-汐あげ-大泉', target: 'shio:大泉汐', basis: '規約 第11条4項、報酬規定 第7条(6)', bring: 'スコップ・長靴' });
    add(nth(y, 4, 0, 4), { time: '7:00', type: '作業', title: '東村汐の汐あげ', place: 'M-清掃-汐あげ-東村', target: 'shio:東村汐', basis: '規約 第11条4項、報酬規定 第7条(6)', bring: 'スコップ・長靴' });
    add(nth(y, 5, 0, 2), { time: '7:00', type: '作業', title: '作場道作り（出払い）', place: 'M-清掃-作場道', target: 'all', attend: true,
      bring: '草刈り機・スコップ・軍手', basis: '規約 第8条1項(2)（欠席は出不足金。満80歳の世帯は免除できる＝第8条2項）' });
    for (let m = 5; m <= 10; m++) {
      add(nth(y, m, 6, 1), { time: '7:00', type: '作業', title: `農村公園の清掃・除草（${parkKumi(m)}組）`, place: 'M-清掃-公園', target: `kumi:${parkKumi(m)}`,
        bring: '草刈り機・熊手', basis: '農村公園管理運営規定 第5条、規約 第8条1項(2)' });
    }
    add(lastWd(y, 6, 0), { time: '', type: '事務', title: '報酬・日当の支給（前期）', place: '', target: 'officer', basis: '報酬規定 第1条（支払明細表は監査員の監査を受けてから）' });
    add(nth(y, 7, 6, 2), { time: '9:00', type: '事務', title: '定期監査（1回目）', place: 'M-公民館', target: 'officer', basis: '監査規定 第2条' });
    add(nth(y, 7, 0, 3), { time: '7:00', type: '作業', title: '区有林の下草刈り（財産の管理作業）', place: '', target: 'all', attend: true,
      bring: '草刈り機・鎌', basis: '規約 第8条1項(3)' });
    add(nth(y, 9, 0, 2), { time: '8:30', type: '防災', title: '防災訓練・資機材の点検（秋）', place: 'M-避難所', target: 'all',
      bring: '各家庭の非常持ち出し袋', basis: '地区防災計画 4)・6)', detail: '組ごとに集合して安否確認 → 第一次避難場所へ。' });
    add(nth(y, 11, 6, 1), { time: '19:00', type: '会議', title: '議員会（年末総会の準備）', place: 'M-公民館', target: 'officer', basis: '規約 第24条〜第26条' });
    add(nth(y, 11, 0, 3), { time: '13:30', type: '会議', title: '年末総会', place: 'M-公民館', target: 'all', attend: true,
      bring: '欠席するときは委任状を当日までに区長へ', basis: '規約 第15条・第17条・第21条',
      detail: '次年度の役員の承認、役員辞退の報告、規約改正など。' });
    add(nth(y, 12, 6, 2), { time: '9:00', type: '事務', title: '定期監査（2回目）', place: 'M-公民館', target: 'officer', basis: '監査規定 第2条' });
    add(nth(y, 12, 0, 3), { time: '', type: '事務', title: '報酬・日当の支給（後期）', place: '', target: 'officer', basis: '報酬規定 第1条' });
    add(nth(y, 12, 0, 4), { time: '10:00', type: '事務', title: '役員の事務引継ぎ', place: 'M-公民館', target: 'officer', basis: '規約 第39条' });
    return E.sort((a, b) => a.date - b.date);
  }

  // ---------- 規約集 ----------
  const docs = [
    ['00_索引.md', '索引（はじめに読む）'],
    ['01_烏帽子区規約.md', '烏帽子区規約'],
    ['02_役員選出施行細則.md', '役員選出施行細則'],
    ['03_役員報酬ならびに日当諸手当支給規定.md', '役員報酬・日当・諸手当支給規定'],
    ['04_会議細則.md', '会議細則'],
    ['05_入区する世帯の扱い細則.md', '入区する世帯の扱い細則'],
    ['06_公民館運営規定.md', '公民館運営規定'],
    ['07_公民館使用規定.md', '公民館使用規定'],
    ['08_農村公園管理運営規定.md', '農村公園管理運営規定'],
    ['09_道路水路に関する規定.md', '道路・水路に関する規定'],
    ['10_雑排水処理の指導要綱.md', '雑排水処理の指導要綱'],
    ['11_監査規定.md', '監査規定'],
    ['12_監査施行細則.md', '監査施行細則'],
    ['13_備品管理運営規程.md', '備品管理運営規程'],
    ['14_共有財産に関する経緯.md', '共有財産に関する経緯'],
    ['21_自主防災会規約.md', '自主防災会規約'],
    ['22_自主防災会運営細則.md', '自主防災会運営細則'],
    ['23_自主防災会地区防災計画.md', '自主防災会 地区防災計画'],
  ].map(([file, title]) => ({ file, title }));

  // 毎年の総会で決まる事項（規約には額が無い）。役員が総会のあとに入力する欄の見本。
  const decisions = [
    ['区費・公共事業費・消防費', '規約 第7条'],
    ['出不足金（総会・作業）', '規約 第8条'],
    ['労務日当・会議日当', '報酬規定 第1条・第3条・第4条'],
    ['役員報酬', '報酬規定 第1条'],
    ['座卓・机の貸出料', '規約 第9条2項'],
    ['公民館の使用料', '総会で決定'],
  ];

  // LINE の質問ボットの答えの見本（条文は規約集の書き起こしどおり）
  const qa = [
    { q: '総会は何世帯来れば成立する？',
      a: '世帯の<b>半数以上</b>が出席すれば成立し、出席者の過半数で決まります。',
      quote: '総会は、世帯の半数以上の出席を以って成立し、議決は、出席者の過半数を以って決する。', src: '規約 第21条（原本 p.13）', page: 13 },
    { q: '公民館は何時まで使える？',
      a: '<b>午前8時から午後10時</b>までです。やむを得ないときは区長の許可で延長できます。',
      quote: '午前8時より午後10時までとする。', src: '公民館使用規定 第3条（原本 p.38）', page: 38 },
    { q: '80歳になったら作業に出なくていい？',
      a: '作場・農村公園などの作業と財産の管理作業は<b>免除できる</b>決まりです（総会は対象外。総会は委任状を出せば出不足金が免除）。',
      quote: '前年度末で世帯構成員が満80歳に達した者は、前項（2）（3）の出役を免除することができる。', src: '規約 第8条2項（原本 p.7）', page: 7 },
  ];

  const pending = [
    { name: '4組 Hさん宅の家族', line: 'LINE名「はなこ」', when: '2026-12-05' },
    { name: '2組 Dさん宅', line: 'LINE名「D」', when: '2026-12-06' },
  ];

  window.DEMO = {
    CENTER, P, households, hh, features, parcels, PARCEL_STATES, patrols,
    events, dutyFor, parkKumi, docs, decisions, qa, pending,
  };
})();
