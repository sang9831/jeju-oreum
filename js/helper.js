// 오름 도우미(챗봇): 질문을 보내고 답을 받는다. 고정 지시는 prompts/system-prompt.md의 "코스 도우미 모드".
// 도우미는 oreums.json에 저장된 정보만으로 답한다. 데이터와 고정 지시는 서버가 붙이므로 화면은 대화만 보낸다.

import { flaggedFields } from './ai.js';
import { walkTotal, firstSentence } from './logic.js';

export const GREETING = '안녕하세요, 오름 도우미예요. 궁금한 오름을 물어보세요.';
export const WAITING = '생각하는 중…';
export const OFF_NOTICE = '지금은 연결하지 않았어요.';
export const ASK_CHANGE = '어떤 조건을 바꿀까요? 이동 수단, 시간, 함께 가는 사람 중에 알려 주세요.';
export const FIXED_TEXT = '정했어요! 오늘 탭 맨 위에 둘게요.';
export const FAIL_TEXT = '지금은 답하지 못했어요. 잠시 뒤에 다시 물어보세요.';

export const LIMIT = { question: 200, answer: 500, turns: 10, stops: 4, reason: 80 };

export const helperEnabled = cfg => cfg?.mode === 'proxy' && !!cfg.endpoint;

// 화면의 대화(인사 포함)에서 서버로 보낼 대화만 고른다: 인사·실패 안내는 빼고, 마지막 몇 개만.
export function messagesForRequest(chat, question) {
  const past = chat
    .filter(m => !m.local && (m.role === 'user' || m.role === 'assistant') && m.text)
    .map(m => ({ role: m.role, text: m.ctx || m.text }));
  return [...past, { role: 'user', text: String(question).trim() }].slice(-LIMIT.turns);
}

// 받은 답을 확인한다: { answer: '…' } 또는 글자만 온 경우도 받아 준다.
export function parseAnswer(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* 글자 그대로 */ } }
  const text = typeof v === 'string' ? v : v?.answer;
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: '답이 비었어요' };
  const answer = text.trim();
  if (answer.length > LIMIT.answer) return { ok: false, error: `답이 너무 길어요(${answer.length}자)` };
  return v && typeof v === 'object' && v.course ? { ok: true, answer, course: v.course } : { ok: true, answer };
}

// 코스 카드: 오름 이름·시간·난이도는 저장된 데이터에서 가져오고, AI가 쓴 것은 추천 이유 한 줄만 쓴다.
export const CONDITION_NONE = '조건을 아직 정하지 않았어요';
export function conditionLine(c) {
  const parts = [c?.transport, c?.time, c?.with].map(x => String(x ?? '').trim()).filter(x => x && x !== '미정');
  return parts.length ? parts.join(' · ') : CONDITION_NONE;
}
export function cardsFromCourse(course, oreums) {
  if (!course || !Array.isArray(course.stops) || !Array.isArray(oreums)) return null;
  const seen = new Set(), cards = [];
  for (const s of course.stops) {
    const o = oreums.find(x => x.id === Number(s?.id));
    if (!o || seen.has(o.id)) continue;
    seen.add(o.id);
    const reason = String(s.reason ?? '').trim().slice(0, LIMIT.reason) || firstSentence(o.summary);
    cards.push({
      id: o.id, order: cards.length + 1, name: o.name, difficulty: o.difficulty, reason,
      time: flaggedFields(o).has('walking_minutes') ? '오르는 시간 확인 필요' : `왕복 ${walkTotal(o)}분`,
    });
    if (cards.length >= LIMIT.stops) break;
  }
  return cards.length ? { conditions: conditionLine(course.conditions), cards } : null;
}
// 대화 기록에 실을 짧은 요약: 조건과 순서(다음 질문에서 AI가 코스를 기억하게)
export const courseContext = (answer, view) => `${answer} (코스 — ${view.conditions}: ${view.cards.map(c => `${c.order}. ${c.name}`).join(', ')})`.slice(0, 480);

// 질문 하나를 보내고 답을 받는다. 실패하면 { ok: false, error }
export async function askHelper({ messages, cfg, fetchImpl = globalThis.fetch }) {
  if (!helperEnabled(cfg)) return { ok: false, error: 'off' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), cfg.timeoutMs || 15000);
  try {
    const res = await fetchImpl(cfg.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }), signal: ctl.signal,
    });
    if (!res.ok) return { ok: false, error: `서버 ${res.status}` };
    return parseAnswer(await res.text());
  } catch (e) {
    return { ok: false, error: e?.name === 'AbortError' ? '시간 초과' : String(e?.message || e) };
  } finally { clearTimeout(timer); }
}
