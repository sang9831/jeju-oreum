import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as AI from '../js/ai.js';
import { AI_CONFIG } from '../config.js';
import * as L from '../js/logic.js';

const oreums = JSON.parse(await readFile(new URL('../oreums.json', import.meta.url), 'utf8'));
const PREFS = { with: '커플', walk: '보통이에요', time: '반나절', view: '노을' };
const good = { recommendations: [2, 4, 5].map(id => ({ id, reason: '노을이 좋아요.', course_note: '왕복 1시간이에요.' })), course_summary: '서쪽 한 곳, 동쪽 두 곳이에요.' };
const ON = { mode: 'proxy', endpoint: 'https://ai.test/recommend', timeoutMs: 50, systemPromptPath: 'prompts/system-prompt.md' };
const json = body => ({ ok: true, status: 200, json: async () => body, text: async () => 'SYSTEM' });
// 주소에 따라 프롬프트 파일과 AI 서버를 흉내 낸다
const fakeFetch = handler => async (url, opts) => url === ON.systemPromptPath ? json(null) : handler(url, opts);

test('config: 지금은 연결 안 함', () => {
  assert.equal(AI_CONFIG.mode, 'off');
  assert.equal(AI.aiEnabled(AI_CONFIG), false);
  assert.equal(AI.aiEnabled({ mode: 'proxy', endpoint: '' }), false);   // 주소가 없으면 켜진 게 아니다
  assert.equal(AI.aiEnabled(ON), true);
});

test('요청: 시스템 프롬프트·취향·오름 목록이 들어가고, 키·확인 필요는 안 들어간다', () => {
  const req = AI.buildRequest({ prefs: PREFS, oreums, transport: '버스', systemPrompt: 'SYS', cfg: { model: 'm1' } });
  assert.equal(req.system, 'SYS');
  assert.equal(req.model, 'm1');
  assert.deepEqual(req.input.preferences, PREFS);
  assert.equal(req.input.transport, '버스');
  assert.deepEqual(req.input.weather, { kind: 'clear' });
  assert.deepEqual(AI.buildRequest({ prefs: PREFS, oreums, systemPrompt: 'S', weather: { kind: 'rain', until: '15:00', icon: 'x' } }).input.weather, { kind: 'rain', until: '15:00' });
  assert.ok('rain_note' in req.input.candidates[0]);
  assert.equal(req.input.candidates.length, oreums.length);
  assert.equal(req.input.candidates[0].round_trip_minutes, 60);          // 성산일출봉 편도 30분 → 왕복 60분
  assert.ok(!JSON.stringify(req).includes('needs_check'));
});

test('답 확인: 맞는 답은 통과, 코드 울타리·문자열·{text}도 받는다', () => {
  assert.ok(AI.parseAnswer(good, oreums).ok);
  assert.ok(AI.parseAnswer('```json\n' + JSON.stringify(good) + '\n```', oreums).ok);
  assert.ok(AI.parseAnswer({ text: JSON.stringify(good) }, oreums).ok);
});

test('답 확인: 목록에 없는 오름·중복·개수·빈 칸·너무 긴 글은 거른다', () => {
  const bad = f => AI.parseAnswer(f(structuredClone(good)), oreums);
  assert.ok(!bad(d => { d.recommendations[0].id = 999; return d; }).ok);
  assert.ok(!bad(d => { d.recommendations[1].id = 2; return d; }).ok);
  assert.ok(!bad(d => { d.recommendations = []; return d; }).ok);                  // 0곳
  assert.ok(!bad(d => { d.recommendations.push({ id: 6, reason: 'a', course_note: 'b' }); return d; }).ok);   // 4곳
  assert.ok(AI.parseAnswer({ ...good, recommendations: good.recommendations.slice(0, 2) }, oreums).ok);        // 안전 규칙으로 2곳만은 괜찮다
  assert.ok(!bad(d => { d.recommendations[0].reason = ''; return d; }).ok);
  assert.ok(!bad(d => { d.recommendations[0].course_note = 'x'.repeat(161); return d; }).ok);
  assert.ok(!bad(d => { delete d.course_summary; return d; }).ok);
  assert.ok(!AI.parseAnswer('죄송해요, 답할 수 없어요', oreums).ok);
});

test('연결 안 함이면 서버에 묻지 않고 규칙 추천을 돌려준다', async () => {
  let called = 0;
  const r = await AI.getRecommendations({ prefs: PREFS, oreums, cfg: AI_CONFIG, fetchImpl: async () => { called++; } });
  assert.equal(called, 0);
  assert.equal(r.source, 'rule');
  assert.equal(r.recs.length, 3);
  assert.equal(r.notice, '');
});

test('연결되고 답이 맞으면 AI 추천을 쓴다', async () => {
  let sent;
  const r = await AI.getRecommendations({ prefs: PREFS, oreums, cfg: ON, fetchImpl: fakeFetch(async (u, o) => { sent = JSON.parse(o.body); return json(good); }) });
  assert.equal(r.source, 'ai');
  assert.deepEqual(r.recs.map(x => x.oreum.id), [2, 4, 5]);
  assert.ok(r.recs[0].course_note && r.summary);
  assert.equal(sent.system, 'SYSTEM');
  assert.deepEqual(sent.input.preferences, PREFS);
});

test('AI가 실패하면 규칙 추천으로 대신한다 (오류·이상한 답·시간 초과)', async () => {
  const cases = {
    '서버 오류': fakeFetch(async () => ({ ok: false, status: 500 })),
    '연결 끊김': fakeFetch(async () => { throw new Error('network'); }),
    '이상한 답': fakeFetch(async () => json({ recommendations: [{ id: 999 }] })),
    '시간 초과': fakeFetch((u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('abort'))))),
  };
  const warn = console.warn; console.warn = () => {};
  try {
    for (const [name, f] of Object.entries(cases)) {
      const r = await AI.getRecommendations({ prefs: PREFS, oreums, cfg: ON, fetchImpl: f });
      assert.equal(r.source, 'rule', name);
      assert.equal(r.recs.length, 3, name);
      assert.ok(r.notice.includes('규칙 추천'), name);
    }
  } finally { console.warn = warn; }
});

test('시스템 프롬프트: 역할·oreums.json 안에서만·말투·답 형식이 들어 있다', async () => {
  const t = await readFile(new URL('../prompts/system-prompt.md', import.meta.url), 'utf8');
  for (const k of ['추천 도우미', '안에서만', '말투', '답 형식', 'recommendations', 'course_summary', 'reason', 'course_note']) assert.ok(t.includes(k), `없음: ${k}`);
});

const RAIN = { kind: 'rain', from: '09:00', until: '15:00' };
const byId = id => oreums.find(o => o.id === id);

test('안전 규칙: 비 오는 날 비에 약한 오름을 쓴 AI 답은 버리고 규칙 추천으로 대신한다', async () => {
  assert.equal(byId(2).rain_ok, false);                                 // 새별오름은 비에 약하다
  assert.ok(!AI.parseAnswer(good, oreums, { prefs: PREFS, weather: RAIN }).ok);
  assert.ok(AI.parseAnswer(good, oreums, { prefs: PREFS, weather: { kind: 'clear' } }).ok);
  const warn = console.warn; console.warn = () => {};
  const r = await AI.getRecommendations({ prefs: PREFS, oreums, weather: RAIN, cfg: ON, fetchImpl: fakeFetch(async () => json(good)) });
  console.warn = warn;
  assert.equal(r.source, 'rule');
  assert.ok(r.recs.every(x => x.oreum.rain_ok));
});

test('안전 규칙: 좀 피곤해요면 어려움·왕복 90분 넘는 오름은 AI 답에서도 버린다', () => {
  const tired = { ...PREFS, walk: '좀 피곤해요' };
  const mk = id => ({ recommendations: [id, 6, 14].map(i => ({ id: i, reason: '좋아요.', course_note: '쉬워요.' })), course_summary: '좋아요.' });
  assert.equal(byId(22).difficulty, '어려움');
  assert.ok(!AI.parseAnswer(mk(22), oreums, { prefs: tired }).ok);      // 윗세오름
  assert.ok(!AI.parseAnswer(mk(11), oreums, { prefs: tired }).ok);      // 거문오름 왕복 120분
  assert.ok(AI.parseAnswer(mk(21), oreums, { prefs: tired }).ok);
});

test('안전 규칙: 규칙 추천도 같은 오름을 뺀다 (모든 취향 조합)', () => {
  const qs = L.PREF_QUESTIONS.map(q => q.options.map(o => o.v));
  for (const w of qs[0]) for (const k of qs[1]) for (const t of qs[2]) for (const v of qs[3]) for (const wx of [null, RAIN]) {
    const p = { with: w, walk: k, time: t, view: v };
    const rec = L.recommend(oreums, p, { weather: wx });
    assert.ok(rec.length >= 1 && rec.length <= 3);
    rec.forEach(x => {
      if (wx) assert.ok(x.oreum.rain_ok, `비 오는 날 ${x.oreum.name}`);
      if (k === '좀 피곤해요') assert.ok(x.oreum.difficulty !== '어려움' && L.walkTotal(x.oreum) <= 90, `피곤 ${x.oreum.name}`);
    });
  }
});

test('안내: 예약·입장료·통제 오름은 코스 설명에 "확인" 안내가 붙는다', () => {
  assert.ok(L.needsConfirm(byId(11)) && L.needsConfirm(byId(9)) && !L.needsConfirm(byId(2)));
  const ans = { recommendations: [{ id: 11, reason: '숲이 좋아요.', course_note: '약 2시간 걸려요.' }, { id: 9, reason: '억새가 좋아요.', course_note: '입장료가 있어요. 가기 전에 확인해 주세요.' }, { id: 6, reason: '짧아요.', course_note: '20분이에요.' }], course_summary: '좋아요.' };
  const r = AI.parseAnswer(ans, oreums, { prefs: { ...PREFS, view: '숲길' } });
  assert.ok(r.ok);
  assert.equal(r.value.recs[0].course_note, '약 2시간 걸려요. 가기 전에 확인해 주세요.');   // 빠져 있으면 붙인다
  assert.equal(r.value.recs[1].course_note, '입장료가 있어요. 가기 전에 확인해 주세요.');   // 이미 있으면 그대로
  assert.equal(r.value.recs[2].course_note, '20분이에요.');
});

test('시스템 프롬프트: 안전 규칙 세 가지가 들어 있다', async () => {
  const t = await readFile(new URL('../prompts/system-prompt.md', import.meta.url), 'utf8');
  for (const k of ['rain_ok', 'weather', '좀 피곤해요', '어려움', '90분', '예약·입장료·통제', '가기 전에 확인해 주세요', '1~2곳']) assert.ok(t.includes(k), `없음: ${k}`);
});

test('확인 필요가 걸린 칸은 unverified로 알리고, 글로 옮기기 쉬운 설명은 뺀다', () => {
  const o = { id: 1, name: 'A', region: '동', difficulty: '쉬움', walking_minutes: 20, walking_type: '편도', companions: [], mood_tags: ['노을'],
    rain_ok: true, rain_note: '계단이 미끄러워요', summary: 's', best_seasons: ['봄'], notice: null,
    needs_check: ['확인 필요 — 일반 확인: rain_ok·rain_note는 작성자 판단', '확인 필요 — walking_minutes: 50분 확인', '확인 필요 — rain_ok: 계단 미끄러움 확인', '확인 필요 — story: 유래'] };
  assert.deepEqual([...AI.flaggedFields(o)].sort(), ['rain_ok', 'story', 'walking_minutes']);
  const [c] = AI.candidatesFor([o]);
  assert.deepEqual(c.unverified, ['round_trip_minutes', 'rain_ok', 'rain_note']);
  assert.equal(c.rain_note, null);
  assert.equal(c.round_trip_minutes, 40);          // 고르는 데는 쓰도록 값은 그대로 보낸다
  const [d] = AI.candidatesFor([{ ...o, needs_check: ['확인 필요 — 일반 확인: x'] }]);
  assert.deepEqual(d.unverified, []);
  assert.equal(d.rain_note, '계단이 미끄러워요');
});
