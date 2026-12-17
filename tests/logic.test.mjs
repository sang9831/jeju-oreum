import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

// ───────── S1 첫 실행 ─────────
test('S1: 휴대폰 언어로 언어를 미리 고른다', () => {
  assert.equal(L.defaultLang('ko-KR'), 'ko');
  assert.equal(L.defaultLang('en-US'), 'en');
  assert.equal(L.defaultLang('zh-CN'), 'zh');
  assert.equal(L.defaultLang(undefined), 'ko');
});

test('S1: 여행 정보가 다 있으면 통과한다', () => {
  assert.deepEqual(L.checkTrip({ start: '2026-12-16', end: '2026-12-19', transport: '렌터카', companion: '연인' }), []);
});

test('S1: 빠진 정보마다 안내 문구를 준다', () => {
  const e = L.checkTrip({ start: '2026-12-19', end: '2026-12-16' });
  assert.equal(e.length, 3);
  assert.match(e[0], /빨라요/);
});

test('S1: 몇째 날인지 계산한다', () => {
  assert.equal(L.tripDay('2026-12-16', '2026-12-17'), 2);
  assert.equal(L.tripDay('2026-12-16', '2026-12-16'), 1);
});

test('S1: 받침에 맞게 조사를 붙인다', () => {
  assert.equal(L.josa('연인', '과', '와'), '연인과');
  assert.equal(L.josa('친구', '과', '와'), '친구와');
  assert.equal(L.tripSummary({ companion: '혼자', transport: '버스' }), '혼자 버스로 다니는 여행이군요.');
  assert.equal(L.tripSummary({ companion: '가족', transport: '렌터카' }), '가족과 렌터카로 다니는 여행이군요.');
});

// ───────── S2 오늘 탭 ─────────
test('S2: 시간을 쉬운 말로 바꾼다', () => {
  assert.equal(L.hourLabel('15:00'), '오후 3시');
  assert.equal(L.hourLabel('09:30'), '오전 9시 30분');
  assert.equal(L.hourLabel('12:00'), '오후 12시');
});

test('S2: 날짜에 요일을 붙인다', () => {
  assert.equal(L.dateLabel('2026-12-17'), '12월 17일 (목)');
});

test('S2: 비 예보일 때만 플랜 B 배너를 띄운다', () => {
  assert.equal(L.todayBanner(L.WEATHER.clear), null);
  assert.equal(L.todayBanner(L.WEATHER.rain).title, '오후 3시까지 비');
});

test('S2: 날씨 카드 문구', () => {
  assert.equal(L.weatherLine(L.WEATHER.rain).main, '9시부터 3시까지 비 · 바람은 약해요');
  assert.match(L.weatherLine(L.WEATHER.clear).main, /맑아요/);
});

test('S2: 원래 일정이 비 시간과 겹치는지 본다', () => {
  assert.equal(L.clashesWithRain('10:00', L.WEATHER.rain), true);
  assert.equal(L.clashesWithRain('16:00', L.WEATHER.rain), false);
  assert.equal(L.clashesWithRain('10:00', L.WEATHER.clear), false);
});

test('S2: 달로 계절을 정한다', () => {
  assert.equal(L.seasonOf(12), '겨울');
  assert.equal(L.seasonOf(10), '가을');
});

test('S2: 계절에 맞는 오름을 먼저 고른다 (실제 oreums.json)', async () => {
  const { readFile } = await import('node:fs/promises');
  const oreums = JSON.parse(await readFile(new URL('../oreums.json', import.meta.url), 'utf8'));
  const picks = L.seasonalPicks(oreums, 12);
  const fits = o => o.best_seasons.some(s => s.startsWith('겨울'));
  assert.ok(fits(picks[0]));                                          // 첫 번째는 겨울에 맞는 오름
  const winter = picks.filter(fits);
  assert.deepEqual(winter.map(L.walkTotal), winter.map(L.walkTotal).sort((a, b) => a - b)); // 짧은 순
  assert.ok(picks.indexOf(picks.find(o => !fits(o))) >= winter.length); // 맞지 않는 오름은 뒤로
  assert.equal(L.walkTotal(oreums[0]), 60);                           // 편도 30분 → 왕복 60분
});

// ───────── S3 플랜 B 코스 ─────────
const loadOreums = async () => {
  const { readFile } = await import('node:fs/promises');
  return JSON.parse(await readFile(new URL('../oreums.json', import.meta.url), 'utf8'));
};

test('S3: 모든 오름의 위치를 지도에서 찾는다', async () => {
  const oreums = await loadOreums();
  oreums.forEach(o => assert.ok(L.placeOf(o.location), o.name));
});

test('S3: 버스는 렌터카보다 오래 걸린다', () => {
  assert.equal(L.travelMin(45, '렌터카'), 60);
  assert.equal(L.travelMin(25, '버스'), 75);
});

test('S3: 시간표는 이동 + 걷는 시간을 차례로 더한다', async () => {
  const oreums = await loadOreums();
  const c = L.buildCourse([oreums.find(o => o.name === '아부오름')], { start: '15:00' });
  const s = c.stops[0];
  assert.equal(L.toMin(s.arrive), L.toMin('15:00') + s.move);
  assert.equal(L.toMin(c.end), L.toMin(s.arrive) + 20);
});

test('S3: 플랜 B 코스는 3개, 모두 해 지기 전에 끝나고 오름이 겹치지 않는다', async () => {
  const oreums = await loadOreums();
  const cs = L.planBCourses(oreums, { start: '15:00', transport: '렌터카' });
  assert.equal(cs.length, 3);
  cs.forEach(c => assert.ok(c.beforeSunset));
  const ids = cs.flatMap(c => c.stops.map(s => s.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('S3: 버스로 다니면 해 지기 전에 못 끝나는 먼 코스가 빠진다', async () => {
  const oreums = await loadOreums();
  const car = L.planBCourses(oreums, { transport: '렌터카', max: 99 });
  const bus = L.planBCourses(oreums, { transport: '버스', max: 99 });
  assert.ok(bus.length <= car.length);
  bus.forEach(c => assert.ok(c.beforeSunset));
});

test('S3: 코스 태그 (제철·주의)', async () => {
  const oreums = await loadOreums();
  const c = L.buildCourse([oreums.find(o => o.name === '용눈이오름')]);
  const tags = L.courseTags(c, oreums, 12).map(t => t.t);
  assert.ok(tags.includes('주의할 점 있음'));
  const s = L.buildCourse([oreums.find(o => o.name === '성산일출봉')]);
  assert.ok(L.courseTags(s, oreums, 12).map(t => t.t).includes('지금 제철'));
});

test('S2: 배너에 코스 개수를 넣는다', () => {
  assert.match(L.todayBanner(L.WEATHER.rain, 3).text, /코스 3개/);
});

// ───────── S4 주변 지도 ─────────
test('S4: 숙소에서 걸리는 시간 — 버스가 더 오래', async () => {
  const oreums = await loadOreums();
  const o = oreums.find(x => x.name === '새별오름');
  assert.ok(L.fromStay(o, '버스').min > L.fromStay(o, '렌터카').min);
  assert.ok(L.fromStay(o).km > 0);
});

test('S4: 담기를 다시 누르면 빠진다', () => {
  assert.deepEqual(L.togglePick([1, 2], 3), [1, 2, 3]);
  assert.deepEqual(L.togglePick([1, 2, 3], 2), [1, 3]);
});

test('S4: 담은 오름을 가까운 차례로 잇는다', async () => {
  const oreums = await loadOreums();
  const pick = ['성산일출봉', '아부오름', '새별오름'].map(n => oreums.find(o => o.name === n));
  assert.deepEqual(L.orderByNearest(pick).map(o => o.name), ['새별오름', '아부오름', '성산일출봉']);
});

// ───────── S5 코스 상세 ─────────
test('S5: 한 곳을 빼면 시간표가 다시 짜인다', async () => {
  const oreums = await loadOreums();
  const c = L.planBCourses(oreums)[0];
  assert.equal(c.stops.length, 2);
  const r = L.removeStop(c, c.stops[0].id, oreums);
  assert.equal(r.stops.length, 1);
  assert.equal(r.start, c.start);
  assert.ok(L.toMin(r.end) < L.toMin(c.end) || r.stops[0].move > c.stops[1].move);
});

test('S5: 공유 글에 날짜·시간·장소가 들어간다', async () => {
  const oreums = await loadOreums();
  const c = L.buildCourse([oreums.find(o => o.name === '새별오름')], { start: '15:00' });
  const t = L.shareText(c, '2026-12-17');
  assert.match(t, /12월 17일 \(목\)/);
  assert.match(t, /15:00 숙소 출발/);
  assert.match(t, /새별오름/);
});

test('S3: 원래 일정에 있는 오름은 플랜 B에 다시 넣지 않는다', async () => {
  const oreums = await loadOreums();
  const cs = L.planBCourses(oreums, { exclude: [2] });   // 2 = 새별오름
  assert.equal(cs.length, 3);
  cs.forEach(c => c.stops.forEach(s => assert.notEqual(s.id, 2)));
});

// ───────── 비 오는 오전 채우기 ─────────
const loadIndoor = async () => {
  const { readFile } = await import('node:fs/promises');
  return JSON.parse(await readFile(new URL('../indoor.json', import.meta.url), 'utf8'));
};

test('오전: 실내 장소는 모두 지도 위치가 있고, 오름과 id가 겹치지 않는다', async () => {
  const [indoor, oreums] = [await loadIndoor(), await loadOreums()];
  indoor.forEach(p => { assert.ok(L.placeOf(p.location), p.name); assert.ok(p.visit_minutes > 0); });
  const ids = [...indoor, ...oreums].map(p => p.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(L.placeOf('서귀포시 성산읍 고성리').key, '고성리');   // 성산일출봉 자리와 헷갈리지 않게
});

test('오전: 실내 코스는 비 그치기(15시) 전에 끝나고 서로 겹치지 않는다', async () => {
  const cs = L.morningCourses(await loadIndoor(), { start: '10:00', until: '15:00' });
  assert.equal(cs.length, 3);
  cs.forEach(c => { assert.ok(L.toMin(c.end) <= L.toMin('15:00')); c.stops.forEach(s => assert.equal(s.kind, 'indoor')); });
  const ids = cs.flatMap(c => c.stops.map(s => s.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('오전: 하루 코스 = 실내(15시 전) → 쉬는 시간 → 오름(15시 뒤), 해 지기 전 끝', async () => {
  const [indoor, oreums] = [await loadIndoor(), await loadOreums()];
  const days = L.dayPlans(indoor, oreums, { exclude: [2] });
  assert.equal(days.length, 3);
  days.forEach(d => {
    assert.ok(d.beforeSunset);
    d.stops.filter(s => s.kind === 'indoor').forEach(s => assert.ok(L.toMin(s.leave) <= L.toMin('15:00')));
    d.stops.filter(s => s.kind === 'oreum').forEach(s => { assert.ok(L.toMin(s.arrive) >= L.toMin('15:00')); assert.notEqual(s.id, 2); });
  });
  assert.ok(days.some(d => d.gap && d.gap.to === '15:00'));
});

test('오전: 하루 코스에서 한 곳을 빼도 오전·오후 시작 시각은 그대로', async () => {
  const [indoor, oreums] = [await loadIndoor(), await loadOreums()];
  const d = L.dayPlans(indoor, oreums)[0];
  const r = L.removeStop(d, d.stops[0].id, [...indoor, ...oreums]);
  assert.equal(r.stops.length, d.stops.length - 1);
  assert.equal(r.amStart, '10:00'); assert.equal(r.pmStart, '15:00');
});

// ───────── 취향 입력 ─────────
test('취향: 질문은 4개, 제목은 정해 둔 대로, 모두 고를 거리가 2개 이상', () => {
  assert.deepEqual(L.PREF_QUESTIONS.map(q => q.title),
    ['누구와 가나요?', '오늘 컨디션은 어때요?', '시간은 얼마나 있나요?', '어떤 풍경을 보고 싶나요?']);
  assert.ok(L.PREF_QUESTIONS.every(q => q.options.length >= 2 && q.say));
  assert.equal(L.PREF_QUESTIONS[1].options.length, 3);               // 컨디션 보기는 3개
  assert.deepEqual(Object.keys(L.emptyPrefs()), L.PREF_QUESTIONS.map(q => q.key));
});

test('취향: 풍경·동행 보기는 oreums.json 값과 맞는다', async () => {
  const oreums = await loadOreums();
  const tags = new Set(oreums.flatMap(o => o.mood_tags));
  const comps = new Set(oreums.flatMap(o => o.companions));
  const by = k => L.PREF_QUESTIONS.find(q => q.key === k).options.map(o => o.v);
  by('view').forEach(v => assert.ok(tags.has(v), `분위기 태그에 없음: ${v}`));
  by('with').forEach(v => assert.ok(comps.has(v), `동행에 없음: ${v}`));
});

// ───────── 취향 추천 ─────────
const PREFS = { with: '커플', walk: '보통이에요', time: '반나절', view: '노을' };

test('추천: 오름 3곳, 점수 높은 순, 이유 한 줄씩', async () => {
  const oreums = await loadOreums();
  const r = L.recommend(oreums, PREFS);
  assert.equal(r.length, 3);
  assert.ok(r[0].score >= r[1].score && r[1].score >= r[2].score);
  r.forEach(x => { assert.ok(x.reason.endsWith('요.')); assert.ok(!x.reason.includes('\n')); });
});

test('추천: 점수는 맞을 때마다 더한다 (풍경4·체력2·동행2·시간2)', () => {
  const o = { mood_tags: ['노을'], companions: ['커플'], walking_minutes: 30, walking_type: '왕복', location: '제주 제주시 애월읍 봉성리' };
  const full = L.scoreOreum(o, PREFS);
  assert.equal(full.score, 10);
  assert.deepEqual(full.matched.sort(), ['view', 'walk', 'with', 'time'].sort());
  assert.equal(L.scoreOreum({ ...o, mood_tags: [] }, PREFS).score, 6);              // 풍경만 빠짐
  assert.equal(L.scoreOreum({ ...o, companions: ['가족'] }, PREFS).score, 8);        // 동행만 빠짐
  assert.equal(L.scoreOreum({ ...o, walking_minutes: 90 }, PREFS).score, 9);         // 한도(70분)를 조금 넘음: 체력 2점 대신 1점
  assert.equal(L.scoreOreum({ ...o, walking_minutes: 120 }, PREFS).score, 8);        // 한참 넘음: 체력 점수 없음
});

test('추천: 체력 한도와 시간 한도를 넘으면 점수가 없다', () => {
  const o = { mood_tags: [], companions: [], walking_minutes: 60, walking_type: '왕복', location: '제주 제주시 애월읍 봉성리' };
  assert.ok(!L.scoreOreum(o, { ...PREFS, walk: '좀 피곤해요' }).matched.includes('walk'));   // 60분 > 40분
  assert.ok(L.scoreOreum(o, { ...PREFS, walk: '쌩쌩해요' }).matched.includes('walk'));
  assert.ok(!L.scoreOreum(o, { ...PREFS, time: '2시간 안팎' }).matched.includes('time'));    // 걷기 60 + 이동 왕복이 120 넘음
});

test('추천: 이유는 고른 답에 맞춘다', () => {
  const o = { walking_minutes: 40, walking_type: '왕복' };
  assert.equal(L.reasonLine(o, PREFS, ['view', 'walk', 'with']), '노을 풍경이 좋고, 왕복 40분이라 무리 없고, 둘이 가기 좋아요.');
  assert.equal(L.reasonLine(o, PREFS, ['time']), '반나절이면 충분해요.');
  assert.equal(L.reasonLine(o, PREFS, []), '고른 답과 딱 맞진 않지만 무난하게 다녀오기 좋아요.');
});

test('추천: 모든 답 조합에서 3곳이 나오고 같은 입력이면 같은 결과', async () => {
  const oreums = await loadOreums();
  const qs = L.PREF_QUESTIONS.map(q => q.options.map(o => o.v));
  for (const w of qs[0]) for (const k of qs[1]) for (const t of qs[2]) for (const v of qs[3]) {
    const p = { with: w, walk: k, time: t, view: v };
    const a = L.recommend(oreums, p), b = L.recommend(oreums, p);
    assert.equal(a.length, 3);
    assert.deepEqual(a.map(x => x.oreum.id), b.map(x => x.oreum.id));
  }
});

test('추천: 한도를 조금 넘는 코스는 1점, 이유에도 그렇게 말한다', () => {
  const o = { mood_tags: ['숲길'], companions: [], walking_minutes: 50, walking_type: '왕복', location: '제주 제주시 애월읍 봉성리' };
  const p = { with: '가족', walk: '좀 피곤해요', time: '반나절', view: '숲길' };
  const r = L.scoreOreum(o, p);
  assert.deepEqual(r.matched.sort(), ['time', 'view', 'walkNear'].sort());
  assert.equal(r.score, 4 + 1 + 2);
  assert.ok(L.reasonLine(o, p, r.matched).includes('조금 길지만'));
});

test('추천: 점수가 같으면 컨디션 목표 길이에 가까운 코스가 먼저', () => {
  const mk = (id, m) => ({ id, mood_tags: ['일출'], companions: ['친구'], walking_minutes: m, walking_type: '왕복', location: '제주 제주시 애월읍 봉성리' });
  const p = { with: '친구', walk: '쌩쌩해요', time: '하루 종일', view: '일출' };
  assert.deepEqual(L.recommend([mk(1, 20), mk(2, 90), mk(3, 50)], p).map(x => x.oreum.id), [2, 3, 1]);   // 쌩쌩: 100분에 가까운 순
});

test('결과 복사 글: 제목·오름마다 이름/한 줄 이유/시간·마지막 줄', () => {
  const recs = [
    { oreum: { name: '금오름', walking_minutes: 15, walking_type: '편도' }, reason: '노을이 목적이라면 잘 맞아요. 호수도 같이 봐요.' },
    { oreum: { name: '새별오름', walking_minutes: 60, walking_type: '왕복' }, reason: '그늘이 없어요' },
  ];
  const t = L.resultShareText(recs, { name: '민지', serviceName: '오늘, 제주', url: '' });
  assert.equal(t.split('\n')[0], '민지 님을 위한 오늘의 오름 2곳');
  assert.match(t, /1\. 금오름\n   노을이 목적이라면 잘 맞아요\.\n   오르는 시간: 왕복 30분/);
  assert.match(t, /2\. 새별오름\n   그늘이 없어요\n   오르는 시간: 왕복 60분/);
  assert.equal(t.split('\n').pop(), '오늘, 제주');
  assert.equal(L.resultShareText(recs, { url: 'https://x.kr' }).split('\n').pop(), '오늘, 제주 https://x.kr');
  assert.equal(L.resultShareText(recs).split('\n')[0], '오늘의 오름 2곳');
});
