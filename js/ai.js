// AI 추천: 요청 만들기 → 보내기 → 답 확인하기. 안 되면 규칙 추천으로 대신한다.
// 형식은 docs/AI연결구조.md, 고정 지시는 prompts/system-prompt.md.
import { recommend, walkTotal, eligible, needsConfirm } from './logic.js';

export const REQUEST_VERSION = 1;
export const LIMIT = { reason: 100, courseNote: 160, courseSummary: 200 };

export const aiEnabled = cfg => cfg?.mode === 'proxy' && !!cfg.endpoint;

// '확인 필요' 표시에서 걸린 칸 이름을 뽑는다. 예: "확인 필요 — walking_minutes: 50분 확인" → walking_minutes
// (모든 오름에 붙은 '일반 확인'은 칸이 아니라서 뺀다.)
export function flaggedFields(o) {
  const out = new Set();
  for (const t of o.needs_check || []) { const m = String(t).match(/^확인 필요\s*[—-]\s*([a-z_]+)\s*:/); if (m) out.add(m[1]); }
  return out;
}

// 오름 데이터에서 AI에게 보낼 칸만 골라 담는다 (이야기 글은 뺀다).
// '확인 필요'가 걸린 칸은 글에 쓰지 못하게 unverified로 알려 주고, 글로 옮기기 쉬운 설명은 아예 뺀다.
export function candidatesFor(oreums) {
  return oreums.map(o => {
    const f = flaggedFields(o), unverified = [];
    if (f.has('walking_minutes')) unverified.push('round_trip_minutes');
    if (f.has('rain_ok')) unverified.push('rain_ok', 'rain_note');
    if (f.has('mood_tags')) unverified.push('mood_tags');
    if (f.has('best_seasons')) unverified.push('best_seasons');
    return {
      id: o.id, name: o.name, region: o.region, difficulty: o.difficulty,
      round_trip_minutes: walkTotal(o), companions: o.companions, mood_tags: o.mood_tags,
      rain_ok: o.rain_ok, rain_note: f.has('rain_ok') ? null : o.rain_note, summary: o.summary,
      best_seasons: f.has('best_seasons') ? [] : o.best_seasons, notice: o.notice ?? null,
      unverified,
    };
  });
}

// 날씨는 비인지와 비 그치는 시각만 보낸다
export const weatherFor = w => w?.kind === 'rain' ? { kind: 'rain', until: w.until } : { kind: 'clear' };

// 중계 서버로 보낼 요청: { model, system, input }
export function buildRequest({ prefs, oreums, transport = '렌터카', weather = null, systemPrompt, cfg = {} }) {
  return {
    model: cfg.model || undefined,
    system: systemPrompt,
    input: { version: REQUEST_VERSION, preferences: { ...prefs }, transport, weather: weatherFor(weather), candidates: candidatesFor(oreums) },
  };
}

// 받은 답을 확인한다. 문자열·{text}·코드 울타리가 붙은 답도 받아 준다.
// 맞으면 { ok: true, value: { recs: [{ id, reason, course_note }], course_summary } }, 아니면 { ok: false, error }
export function parseAnswer(raw, oreums, { prefs = null, weather = null } = {}) {
  let data = raw;
  if (data && typeof data === 'object' && typeof data.text === 'string' && !data.recommendations) data = data.text;
  if (typeof data === 'string') {
    const m = data.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try { data = JSON.parse(m); } catch { return { ok: false, error: '답을 JSON으로 읽을 수 없어요' }; }
  }
  const list = data?.recommendations;
  if (!Array.isArray(list) || list.length < 1 || list.length > 3) return { ok: false, error: '추천은 1~3곳이어야 해요' };
  const ids = new Set(), recs = [];
  for (const r of list) {
    if (!oreums.some(o => o.id === r?.id)) return { ok: false, error: `목록에 없는 오름이에요: ${r?.id}` };
    if (ids.has(r.id)) return { ok: false, error: `같은 오름이 두 번 나왔어요: ${r.id}` };
    ids.add(r.id);
    const oreum = oreums.find(o => o.id === r.id);
    if (prefs && !eligible(oreum, prefs, weather)) return { ok: false, error: `지금 상황에 맞지 않는 오름이에요: ${oreum.name}` };   // 비 오는 날 비에 약한 곳, 피곤한데 먼 곳
    const reason = text(r.reason, LIMIT.reason), note = text(r.course_note, LIMIT.courseNote);
    if (!reason || !note) return { ok: false, error: `이유나 코스 설명이 비었거나 너무 길어요: ${r.id}` };
    recs.push({ id: r.id, reason, course_note: needsConfirm(oreum) && !note.includes('확인') ? `${note} 가기 전에 확인해 주세요.` : note });
  }
  const summary = text(data.course_summary, LIMIT.courseSummary);
  if (!summary) return { ok: false, error: '코스 설명이 비었거나 너무 길어요' };
  return { ok: true, value: { recs, course_summary: summary } };
}
const text = (s, max) => typeof s === 'string' && s.trim() && s.trim().length <= max ? s.trim() : '';

let promptCache = null;
export async function loadSystemPrompt(path, fetchImpl = fetch) {
  if (promptCache?.path === path) return promptCache.text;
  const r = await fetchImpl(path);
  if (!r.ok) throw new Error(`시스템 프롬프트를 못 읽었어요 (${r.status})`);
  const t = await r.text();
  promptCache = { path, text: t };
  return t;
}

// AI 추천을 받아 온다. 연결이 없거나 실패하면 규칙 추천을 대신 돌려준다.
// 돌려주는 값: { source: 'ai' | 'rule', recs: [{ oreum, reason, course_note?, score? }], summary?, notice? }
export async function getRecommendations({ prefs, oreums, transport = '렌터카', weather = null, cfg, fetchImpl = fetch }) {
  const byRule = notice => ({ source: 'rule', recs: recommend(oreums, prefs, { transport, weather }), notice });
  if (!aiEnabled(cfg)) return byRule('');   // 연결 안 함: 조용히 규칙 추천

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), cfg.timeoutMs ?? 15000);
  try {
    const systemPrompt = await loadSystemPrompt(cfg.systemPromptPath, fetchImpl);
    const res = await fetchImpl(cfg.endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify(buildRequest({ prefs, oreums, transport, weather, systemPrompt, cfg })),
    });
    if (!res.ok) throw new Error(`AI 서버가 ${res.status}로 답했어요`);
    const parsed = parseAnswer(await res.json(), oreums, { prefs, weather });
    if (!parsed.ok) throw new Error(parsed.error);
    return {
      source: 'ai', summary: parsed.value.course_summary,
      recs: parsed.value.recs.map(r => ({ oreum: oreums.find(o => o.id === r.id), reason: r.reason, course_note: r.course_note })),
    };
  } catch (e) {
    console.warn('AI 추천을 못 받아 규칙 추천으로 대신해요:', e);
    return byRule('AI가 답하지 못해서 규칙 추천을 보여 드려요.');
  } finally {
    clearTimeout(timer);
  }
}
