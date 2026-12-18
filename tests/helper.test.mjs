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

test('챗봇 지시문: 역할·범위·없는 정보 문구·되묻기 금지', async () => {
  const s = await readFile(new URL('../prompts/helper-prompt.md', import.meta.url), 'utf8');
  for (const w of ['챗봇', '저장된 정보에는 없어요.', '되묻지', '코스', 'oreums.json', 'needs_check', '{ "answer"']) assert.ok(s.includes(w), w);
});
