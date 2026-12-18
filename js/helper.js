// 오름 도우미(챗봇): 질문을 보내고 답을 받는다. 형식은 prompts/helper-prompt.md.
// 도우미는 oreums.json에 저장된 정보만으로 답한다. 데이터와 고정 지시는 서버가 붙이므로 화면은 대화만 보낸다.

export const GREETING = '안녕하세요, 오름 도우미예요. 궁금한 오름을 물어보세요.';
export const WAITING = '생각하는 중…';
export const OFF_NOTICE = '지금은 연결하지 않았어요.';
export const FAIL_TEXT = '지금은 답하지 못했어요. 잠시 뒤에 다시 물어보세요.';

export const LIMIT = { question: 200, answer: 500, turns: 10 };

export const helperEnabled = cfg => cfg?.mode === 'proxy' && !!cfg.endpoint;

// 화면의 대화(인사 포함)에서 서버로 보낼 대화만 고른다: 인사·실패 안내는 빼고, 마지막 몇 개만.
export function messagesForRequest(chat, question) {
  const past = chat
    .filter(m => !m.local && (m.role === 'user' || m.role === 'assistant') && m.text)
    .map(m => ({ role: m.role, text: m.text }));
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
  return { ok: true, answer };
}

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
