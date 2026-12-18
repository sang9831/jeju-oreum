import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as H from '../js/helper.js';
import { HELPER_CONFIG } from '../config.js';

const on = { mode: 'proxy', endpoint: '/api/chat', timeoutMs: 200 };

test('챗봇 설정: 기본은 연결 안 함, 주소가 있어야 켜진다', () => {
  assert.equal(HELPER_CONFIG.mode, 'off');
  assert.equal(H.helperEnabled(HELPER_CONFIG), false);
  assert.equal(H.helperEnabled({ mode: 'proxy', endpoint: '' }), false);
  assert.equal(H.helperEnabled(on), true);
});

test('인사말과 대기 문구', () => {
  assert.match(H.GREETING, /오름 도우미/);
  assert.match(H.GREETING, /궁금한 오름을 물어보세요/);
  assert.equal(H.WAITING, '생각하는 중…');
});

test('요청 대화: 인사·실패 안내는 빼고 마지막 10개만', () => {
  const chat = [{ role: 'assistant', text: H.GREETING, local: true }];
  assert.deepEqual(H.messagesForRequest(chat, ' 새별오름 몇 분이에요? '), [{ role: 'user', text: '새별오름 몇 분이에요?' }]);
  const long = [];
  for (let i = 0; i < 8; i++) long.push({ role: 'user', text: 'q' + i }, { role: 'assistant', text: 'a' + i });
  const m = H.messagesForRequest(long, 'q8');
  assert.equal(m.length, 10);
  assert.deepEqual(m[9], { role: 'user', text: 'q8' });
  const withFail = [{ role: 'user', text: 'a' }, { role: 'assistant', text: H.FAIL_TEXT, local: true }];
  assert.equal(H.messagesForRequest(withFail, 'b').length, 2);
});

test('답 확인: {answer}·글자만 온 답은 받고, 빈 답과 너무 긴 답은 버린다', () => {
  assert.deepEqual(H.parseAnswer('{"answer":" 왕복 60분이에요. "}'), { ok: true, answer: '왕복 60분이에요.' });
  assert.deepEqual(H.parseAnswer({ answer: '네' }), { ok: true, answer: '네' });
  assert.equal(H.parseAnswer('저장된 정보에는 없어요.').answer, '저장된 정보에는 없어요.');
  assert.equal(H.parseAnswer('{"answer":"  "}').ok, false);
  assert.equal(H.parseAnswer('{"x":1}').ok, false);
  assert.equal(H.parseAnswer({ answer: '가'.repeat(501) }).ok, false);
});

test('보내기: 성공·서버 오류·시간 초과·연결 안 함', async () => {
  const seen = [];
  const ok = async (url, opt) => { seen.push([url, JSON.parse(opt.body)]); return { ok: true, text: async () => '{"answer":"난이도는 보통이에요."}' }; };
  const r = await H.askHelper({ messages: [{ role: 'user', text: 'q' }], cfg: on, fetchImpl: ok });
  assert.deepEqual(r, { ok: true, answer: '난이도는 보통이에요.' });
  assert.equal(seen[0][0], '/api/chat');
  assert.deepEqual(Object.keys(seen[0][1]), ['messages']);       // 데이터·지시문은 화면이 보내지 않는다
  assert.equal((await H.askHelper({ messages: [], cfg: on, fetchImpl: async () => ({ ok: false, status: 504 }) })).ok, false);
  const slow = (url, opt) => new Promise((_, no) => opt.signal.addEventListener('abort', () => no(Object.assign(new Error('x'), { name: 'AbortError' }))));
  assert.deepEqual(await H.askHelper({ messages: [], cfg: on, fetchImpl: slow }), { ok: false, error: '시간 초과' });
  assert.deepEqual(await H.askHelper({ messages: [], cfg: { mode: 'off' } }), { ok: false, error: 'off' });
});

test('코스 카드: 이름·시간·난이도는 데이터에서, 이유는 AI 글에서', async () => {
  const oreums = JSON.parse(await readFile(new URL('../oreums.json', import.meta.url), 'utf8'));
  const v = H.cardsFromCourse({ conditions: { transport: '렌터카', time: '반나절', with: '커플' },
    stops: [{ id: 4, reason: '능선이 부드러워요.' }, { id: 4, reason: '중복' }, { id: 9999, reason: '없는 오름' }, { id: 3, reason: '' }] }, oreums);
  assert.equal(v.conditions, '렌터카 · 반나절 · 커플');
  assert.deepEqual(v.cards.map(c => [c.order, c.name]), [[1, '용눈이오름'], [2, '다랑쉬오름']]);   // 중복·없는 오름은 뺀다
  assert.equal(v.cards[0].reason, '능선이 부드러워요.');
  assert.ok(v.cards[1].reason.length > 0);                                                     // 이유가 비면 저장된 소개 첫 문장
  assert.match(v.cards[0].time, /^왕복 \d+분$|확인 필요/);
  assert.match(v.cards[0].difficulty, /쉬움|보통|어려움/);
  assert.equal(H.cardsFromCourse({ stops: [{ id: 9999 }] }, oreums), null);
  assert.equal(H.cardsFromCourse(null, oreums), null);
  const many = H.cardsFromCourse({ stops: oreums.slice(0, 8).map(o => ({ id: o.id, reason: 'x' })) }, oreums);
  assert.equal(many.cards.length, H.LIMIT.stops);
});

test('조건 한 줄: 모르는 것은 빼고, 다 모르면 안내', () => {
  assert.equal(H.conditionLine({ transport: '렌터카', time: '미정', with: '가족' }), '렌터카 · 가족');
  assert.equal(H.conditionLine({}), H.CONDITION_NONE);
});

test('답에 course가 있으면 함께 돌려준다', () => {
  const r = H.parseAnswer('{"answer":"가세요.","course":{"stops":[{"id":4,"reason":"a"}]}}');
  assert.equal(r.ok, true); assert.equal(r.course.stops[0].id, 4);
  assert.equal('course' in H.parseAnswer('{"answer":"네"}'), false);
});

test('다음 질문에 실을 코스 요약이 짧다', () => {
  const view = { conditions: '렌터카 · 반나절', cards: [{ order: 1, name: '용눈이오름' }, { order: 2, name: '다랑쉬오름' }] };
  const c = H.courseContext('가세요.', view);
  assert.match(c, /1\. 용눈이오름, 2\. 다랑쉬오름/); assert.ok(c.length <= 480);
});

test('시스템 프롬프트: 코스 도우미 모드(되묻기·고르기·없을 때·카드 형식)', async () => {
  const s = await readFile(new URL('../prompts/system-prompt.md', import.meta.url), 'utf8');
  for (const w of ['코스 도우미 모드', '한두 개만', '저장된 정보에는 없어요.', '"course"', '"stops"', '"conditions"', '대안']) assert.ok(s.includes(w), w);
});
