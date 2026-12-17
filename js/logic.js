// "오늘, 제주" 화면에서 쓰는 계산만 모은 파일 (화면 코드는 index.html)
// node --test tests/ 로 테스트합니다.

// ───────── S1 첫 실행 ─────────
export const LANGS = [
  { code: 'ko', label: '한국어', ready: true },
  { code: 'en', label: 'English', ready: false },
  { code: 'zh', label: '中文', ready: false },
];
export const TRANSPORTS = ['렌터카', '택시', '버스'];
export const COMPANIONS = ['혼자', '연인', '친구', '가족'];

// 휴대폰 언어로 미리 고를 언어
export function defaultLang(navLang = '') {
  const l = String(navLang).toLowerCase();
  if (l.startsWith('en')) return 'en';
  if (l.startsWith('zh')) return 'zh';
  return 'ko';
}

// 여행 정보 확인: 빠진 것이 있으면 안내 문구 목록을 돌려준다
export function checkTrip({ start, end, transport, companion } = {}) {
  const errors = [];
  if (!start || !end) errors.push('여행 날짜를 골라 주세요.');
  else if (end < start) errors.push('돌아가는 날이 오는 날보다 빨라요.');
  if (!TRANSPORTS.includes(transport)) errors.push('무엇으로 다니는지 골라 주세요.');
  if (!COMPANIONS.includes(companion)) errors.push('누구랑 왔는지 골라 주세요.');
  return errors;
}

// 몇째 날인지 (오는 날 = 1일째)
export function tripDay(start, today) {
  const d = (Date.parse(today) - Date.parse(start)) / 86400000;
  return Number.isFinite(d) ? Math.floor(d) + 1 : null;
}

// 받침에 맞는 조사 고르기: josa('연인', '과', '와') → '연인과'
export function josa(word, withFinal, withoutFinal) {
  const ch = String(word).at(-1) || '';
  const code = ch.charCodeAt(0) - 0xAC00;
  const hasFinal = code >= 0 && code <= 11171 && code % 28 !== 0;
  return word + (hasFinal ? withFinal : withoutFinal);
}

// 준비 끝 화면의 한 줄 소개
export function tripSummary({ companion, transport }) {
  const how = josa(transport, '으로', '로');
  return companion === '혼자' ? `혼자 ${how} 다니는 여행이군요.` : `${josa(companion, '과', '와')} ${how} 다니는 여행이군요.`;
}

// ───────── S2 오늘 탭 ─────────
// 시연용 날씨 (실제 앱에서는 기상청 예보로 바뀜)
export const WEATHER = {
  rain: { kind: 'rain', icon: '🌧️', from: '09:00', until: '15:00', wind: '약해요' },
  clear: { kind: 'clear', icon: '☀️', wind: '약해요' },
};

// '15:00' → '오후 3시', '09:30' → '오전 9시 30분'
export function hourLabel(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ampm} ${h12}시${m ? ` ${m}분` : ''}`;
}

// '2026-12-17' → '12월 17일 (목)'
export function dateLabel(iso) {
  const d = new Date(iso + 'T00:00:00');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
}

export function seasonOf(month) {
  if ([12, 1, 2].includes(month)) return '겨울';
  if ([3, 4, 5].includes(month)) return '봄';
  if ([6, 7, 8].includes(month)) return '여름';
  return '가을';
}

// 비 예보일 때만 플랜 B 배너를 띄운다
export function todayBanner(weather, count) {
  if (!weather || weather.kind !== 'rain') return null;
  return { title: `${hourLabel(weather.until)}까지 비`, text: count ? `비 오는 동안은 실내, 그친 뒤엔 오름. 하루 코스 ${count}개를 준비했어요.` : '비 그친 뒤 다녀올 오름 코스를 준비했어요.' };
}

export function weatherLine(weather) {
  if (weather.kind === 'rain') {
    const from = Number(weather.from.split(':')[0]), until = Number(weather.until.split(':')[0]);
    return { main: `${from}시부터 ${until % 12 || 12}시까지 비 · 바람은 ${weather.wind}`, after: `${until % 12 || 12}시 이후엔 오름도 괜찮아요.` };
  }
  return { main: `하루 종일 맑아요 · 바람은 ${weather.wind}`, after: '오름 오르기 좋은 날이에요.' };
}

// 원래 일정이 비 시간과 겹치는지
export function clashesWithRain(time, weather) {
  return weather?.kind === 'rain' && time >= weather.from && time < weather.until;
}

// 계절에 맞는 오름을 먼저, 같은 계절이면 짧게 걷는 순서로
export function seasonalPicks(oreums, month) {
  const season = seasonOf(month);
  const fits = o => (o.best_seasons || []).some(s => s.startsWith(season));
  return [...oreums].sort((a, b) => (fits(b) - fits(a)) || (walkTotal(a) - walkTotal(b)));
}

// 다녀오는 데 걷는 시간 (편도면 두 배)
export function walkTotal(o) {
  return o.walking_type === '편도' ? o.walking_minutes * 2 : o.walking_minutes;
}

// ───────── S3 플랜 B 코스 ─────────
// 지도(360×230 개략도) 위 위치. oreums.json의 location(읍·면·리)으로 찾는다.
export const PLACES = [
  // 실내 장소 (indoor.json) — '고성리'는 '성산읍'보다 먼저 찾아야 해서 앞에 둔다
  { key: '노형동', x: 138, y: 78 },
  { key: '연동', x: 158, y: 92 },
  { key: '이도1동', x: 182, y: 60 },
  { key: '건입동', x: 200, y: 50 },
  { key: '상천리', x: 102, y: 160 },
  { key: '고성리', x: 322, y: 122 },
  // 오름 (oreums.json) — 읍·면 이름보다 구체적인 리·동은 앞에 둔다
  { key: '유수암리', x: 108, y: 100 },
  { key: '금악리', x: 68, y: 125 },
  { key: '교래리', x: 215, y: 90 },
  { key: '선흘리', x: 244, y: 80 },
  { key: '한남리', x: 232, y: 150 },
  { key: '수망리', x: 242, y: 148 },
  { key: '도두1동', x: 148, y: 55 },
  { key: '상모리', x: 70, y: 188 },
  { key: '삼달리', x: 316, y: 128 },
  { key: '동종달리', x: 283, y: 106 },
  { key: '창천리', x: 85, y: 172 },
  { key: '해안동', x: 140, y: 98 },
  { key: '하원동', x: 150, y: 142 },
  { key: '애월읍', x: 95, y: 105 },
  { key: '세화리', x: 275, y: 84 },
  { key: '종달리', x: 289, y: 96 },
  { key: '송당리', x: 254, y: 100 },
  { key: '성산읍', x: 330, y: 112 },
  { key: '가시리', x: 262, y: 142 },
];
export const STAY = { name: '숙소 (제주시)', x: 165, y: 60 };
export const SUNSET = '17:25';           // 12월 중순 제주 해 지는 시각 (대략)
const KM_PER_UNIT = 0.235, ROAD = 1.3;

export function placeOf(location = '') {
  return PLACES.find(p => location.includes(p.key)) || null;
}

export function roadKm(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y) * KM_PER_UNIT * ROAD;
}

// 이동 시간(분): 렌터카·택시 시속 45km, 버스 시속 25km + 기다림 15분
export function travelMin(km, transport) {
  if (transport === '버스') return Math.round(km / 25 * 60) + 15;
  return Math.round(km / 45 * 60);
}

export const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const toHHMM = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// 오름 목록으로 하루 코스 시간표 만들기
// 실내는 머무는 시간(visit_minutes), 오름은 걷는 시간
export const isIndoor = o => o?.visit_minutes != null;
export const stayMin = o => isIndoor(o) ? o.visit_minutes : walkTotal(o);

// 하루 시간표: am(비 오는 동안 갈 실내) → 비 그칠 때까지 쉬기 → pm(비 그친 뒤 갈 오름)
export function buildDay(am, pm, { amStart = '10:00', pmStart = '15:00', transport = '렌터카', from = STAY } = {}) {
  let t = toMin(am.length ? amStart : pmStart), here = from, travel = 0, gap = null;
  const leg = o => {
    const pos = placeOf(o.location);
    const move = travelMin(roadKm(here, pos), transport);
    travel += move; t += move;
    const arrive = t; t += stayMin(o); here = pos;
    return { id: o.id, name: o.name, kind: isIndoor(o) ? 'indoor' : 'oreum', move, arrive: toHHMM(arrive), leave: toHHMM(t), walk: stayMin(o), notice: o.notice };
  };
  const stops = am.map(leg);
  if (am.length && pm.length && t < toMin(pmStart)) { gap = { from: toHHMM(t), to: pmStart, min: toMin(pmStart) - t }; t = toMin(pmStart); }
  stops.push(...pm.map(leg));
  return { stops, start: am.length ? amStart : pmStart, end: toHHMM(t), travel, transport, amStart, pmStart, gap, beforeSunset: t <= toMin(SUNSET) };
}

// 오름 목록으로 하루 코스 시간표 만들기
export function buildCourse(stops, { start = '15:00', transport = '렌터카', from = STAY } = {}) {
  return buildDay([], stops, { pmStart: start, transport, from });
}

export function courseTags(course, oreums, month) {
  const season = seasonOf(month);
  const os = course.stops.map(s => oreums.find(o => o.id === s.id));
  const tags = [];
  if (course.stops.some(s => s.kind === 'indoor')) tags.push({ t: '비 올 땐 실내', k: '' });
  if (course.beforeSunset) tags.push({ t: '해 지기 전 끝', k: '' });
  const walks = course.stops.filter(s => s.kind !== 'indoor');
  if (walks.length && walks.every(s => s.walk <= 40)) tags.push({ t: '짧은 산책', k: '' });
  if (os.some(o => (o?.best_seasons || []).some(x => x.startsWith(season)))) tags.push({ t: '지금 제철', k: 'hot' });
  if (course.stops.some(s => s.notice)) tags.push({ t: '주의할 점 있음', k: 'warn' });
  return tags;
}

// 플랜 B 코스: 오름 1~2곳, 해 지기 전에 끝나는 것만, 서로 겹치지 않게 최대 3개
// exclude: 원래 일정에 이미 있는 오름 id (같은 곳을 두 번 권하지 않게)
export function planBCourses(oreums, { start = '15:00', transport = '렌터카', month = 12, max = 3, exclude = [] } = {}) {
  oreums = oreums.filter(o => !exclude.includes(o.id));
  const sets = [];
  oreums.forEach((a, i) => {
    sets.push([a]);
    oreums.slice(i + 1).forEach(b => sets.push([a, b]));
  });
  const season = seasonOf(month);
  const scored = sets
    .map(stops => {
      // 두 곳이면 숙소에서 가까운 곳부터
      const ordered = stops.length === 2 && roadKm(STAY, placeOf(stops[1].location)) < roadKm(STAY, placeOf(stops[0].location)) ? [stops[1], stops[0]] : stops;
      return buildCourse(ordered, { start, transport });
    })
    .filter(c => c.beforeSunset)
    .map(c => {
      const seasonal = c.stops.some(s => (oreums.find(o => o.id === s.id).best_seasons || []).some(x => x.startsWith(season)));
      return { c, score: c.travel - (c.stops.length === 2 ? 25 : 0) - (seasonal ? 15 : 0) };
    })
    .sort((x, y) => x.score - y.score);
  const used = new Set(), out = [];
  for (const { c } of scored) {
    if (c.stops.some(s => used.has(s.id))) continue;
    c.stops.forEach(s => used.add(s.id));
    out.push(c);
    if (out.length === max) break;
  }
  return out;
}

// ───────── S4 주변 지도 ─────────
// 숙소에서 얼마나 걸리는지
export function fromStay(o, transport = '렌터카') {
  const km = roadKm(STAY, placeOf(o.location));
  return { km: Math.round(km), min: travelMin(km, transport) };
}

// 담기/빼기
export function togglePick(ids, id) {
  return ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
}

// 담은 오름을 숙소에서 가까운 차례로 잇기 (가장 가까운 곳부터)
export function orderByNearest(oreums) {
  const left = [...oreums], out = [];
  let here = STAY;
  while (left.length) {
    left.sort((a, b) => roadKm(here, placeOf(a.location)) - roadKm(here, placeOf(b.location)));
    const next = left.shift();
    out.push(next); here = placeOf(next.location);
  }
  return out;
}

// ───────── S5 코스 상세 ─────────
// 한 곳을 빼고 시간표를 다시 짠다
export function removeStop(course, id, places) {
  const left = course.stops.filter(s => s.id !== id).map(s => places.find(o => o.id === s.id));
  return buildDay(left.filter(isIndoor), left.filter(o => !isIndoor(o)), { amStart: course.amStart, pmStart: course.pmStart, transport: course.transport });
}

// 함께 가는 사람에게 보낼 글
export function shareText(course, dateIso) {
  const lines = course.stops.map(s => `${s.arrive} ${s.name} (${s.walk}분 ${s.kind === 'indoor' ? '둘러보기' : '걷기'})`);
  return [`[오늘, 제주] ${dateLabel(dateIso)} 일정`, `${course.start} 숙소 출발`, ...lines, `${course.end} 끝`].join('\n');
}

// 결과 화면 '결과 복사하기'로 복사되는 글 (카톡·문자에 그대로 붙여 넣는 용도)
// 제목 한 줄 → 오름마다 이름·한 줄 이유·오르는 시간 → 마지막 줄 서비스 이름과 주소
export function firstSentence(text) {
  const t = String(text || '').trim();
  const m = t.match(/^.*?[.!?。](?=\s|$)/);
  return (m ? m[0] : t).trim();
}
export function resultShareText(recs, { name = '', serviceName = '오늘, 제주', url = '' } = {}) {
  const who = String(name).trim();
  const lines = [who ? `${who} 님을 위한 오늘의 오름 ${recs.length}곳` : `오늘의 오름 ${recs.length}곳`, ''];
  recs.forEach((r, i) => {
    lines.push(`${i + 1}. ${r.oreum.name}`, `   ${firstSentence(r.reason)}`, `   오르는 시간: 왕복 ${walkTotal(r.oreum)}분`, '');
  });
  lines.push([serviceName, url].filter(Boolean).join(' '));
  return lines.join('\n');
}

// ───────── 비 오는 오전 채우기 ─────────
// 비 오는 동안 갈 실내 코스: 1~2곳, 비 그치기 전에 끝나는 것만, 겹치지 않게
export function morningCourses(places, { start = '10:00', until = '15:00', transport = '렌터카', max = 3 } = {}) {
  const sets = [];
  places.forEach((a, i) => { sets.push([a]); places.slice(i + 1).forEach(b => sets.push(orderByNearest([a, b]))); });
  const ok = sets.map(st => buildDay(st, [], { amStart: start, pmStart: until, transport }))
    .filter(c => toMin(c.end) <= toMin(until))
    .sort((x, y) => (y.stops.length - x.stops.length) || (x.travel - y.travel));
  const used = new Set(), out = [];
  for (const c of ok) {
    if (c.stops.some(s => used.has(s.id))) continue;
    c.stops.forEach(s => used.add(s.id)); out.push(c);
    if (out.length === max) break;
  }
  return out;
}

// 비 오는 날 하루 코스: 오전 실내 + 비 그친 뒤 오름 (해 지기 전에 끝나는 것만)
export function dayPlans(places, oreums, { amStart = '10:00', pmStart = '15:00', transport = '렌터카', month = 12, exclude = [], max = 3 } = {}) {
  const ams = morningCourses(places, { start: amStart, until: pmStart, transport, max });
  const pms = planBCourses(oreums, { start: pmStart, transport, month, exclude, max: 99 });
  const used = new Set();
  return ams.map(am => {
    const amStops = am.stops.map(s => places.find(p => p.id === s.id));
    const pick = pms
      .filter(pm => !pm.stops.some(s => used.has(s.id)))
      .map(pm => buildDay(amStops, pm.stops.map(s => oreums.find(o => o.id === s.id)), { amStart, pmStart, transport }))
      .filter(d => d.beforeSunset)
      .sort((a, b) => a.travel - b.travel)[0];
    if (!pick) return am;                       // 오름까지 가기 어려우면 실내만
    pick.stops.forEach(s => used.add(s.id));
    return pick;
  });
}

// ───────── 취향 입력 (질문 4개) ─────────
// 질문마다 버튼으로 고른다. 말투는 docs/콘셉트.md (귤이: 짧은 존댓말, 문장 하나에 정보 하나)
export const PREF_QUESTIONS = [
  { key: 'with', title: '누구와 가나요?', say: '먼저 같이 가는 사람을 알려 주세요.',
    options: [{ v: '혼자', icon: '🙋' }, { v: '커플', icon: '💑' }, { v: '가족', icon: '👨‍👩‍👧' }, { v: '친구', icon: '🧑‍🤝‍🧑' }] },
  { key: 'walk', title: '오늘 컨디션은 어때요?', say: '몸 상태에 맞는 길로 골라 드릴게요.',
    options: [{ v: '좀 피곤해요', sub: '30분 안쪽으로 걸어요' }, { v: '보통이에요', sub: '1시간 안팎으로 걸어요' }, { v: '쌩쌩해요', sub: '2시간 넘게 걸어도 좋아요' }] },
  { key: 'time', title: '시간은 얼마나 있나요?', say: '오늘 쓸 수 있는 시간만 알려 주세요.',
    options: [{ v: '2시간 안팎' }, { v: '반나절', sub: '3~4시간' }, { v: '하루 종일' }] },
  { key: 'view', title: '어떤 풍경을 보고 싶나요?', say: '마지막이에요. 풍경 하나만 골라 주세요.',
    options: [{ v: '일출', icon: '🌅' }, { v: '노을', icon: '🌇' }, { v: '억새', icon: '🌾' }, { v: '숲길', icon: '🌲' }, { v: '바다 전망', icon: '🌊' }] },
];
export const emptyPrefs = () => ({ with: '', walk: '', time: '', view: '' });

// ───────── 취향 추천 (규칙 점수) ─────────
// 점수 규칙은 docs/추천규칙.md 표와 같다. 바꾸면 문서도 함께 고친다.
export const REC_RULES = { view: 4, walk: 2, with: 2, time: 2, walkNear: 1 };   // 맞을 때 더하는 점수 (최대 10점). walkNear는 한도를 조금 넘을 때
export const WALK_LIMIT = { '좀 피곤해요': 40, '보통이에요': 70, '쌩쌩해요': Infinity };   // 왕복 걷는 시간 한도(분)
export const TIME_BUDGET = { '2시간 안팎': 120, '반나절': 240, '하루 종일': 480 };         // 쓸 수 있는 시간(분)
export const WALK_NEAR_RATIO = 1.5;        // 한도의 1.5배까지는 '조금 넘음'으로 1점
export const WALK_TARGET = { '좀 피곤해요': 40, '보통이에요': 70, '쌩쌩해요': 100 };   // 동점일 때 이 길이에 가까운 코스 먼저
const WITH_PHRASE = { '혼자': '혼자 가기 좋', '커플': '둘이 가기 좋', '가족': '가족과 가기 좋', '친구': '친구와 가기 좋' };
const WALK_PHRASE = { '좀 피곤해요': '부담 없', '보통이에요': '무리 없', '쌩쌩해요': '쌩쌩한 날 걷기 좋' };

// 오름 하나가 답과 얼마나 맞는지: { score, matched: ['view','walk','with','time'] }
export function scoreOreum(o, prefs, transport = '렌터카') {
  const matched = [];
  if ((o.mood_tags || []).includes(prefs.view)) matched.push('view');
  const lim = WALK_LIMIT[prefs.walk] ?? 0;
  if (walkTotal(o) <= lim) matched.push('walk');
  else if (walkTotal(o) <= lim * WALK_NEAR_RATIO) matched.push('walkNear');
  if ((o.companions || []).includes(prefs.with)) matched.push('with');
  if (walkTotal(o) + 2 * fromStay(o, transport).min <= (TIME_BUDGET[prefs.time] ?? 0)) matched.push('time');
  return { score: matched.reduce((n, k) => n + REC_RULES[k], 0), matched };
}

// 고른 답에 맞춘 추천 이유 한 줄 (많아야 세 가지, 풍경 → 체력 → 동행 → 시간 순)
export function reasonLine(o, prefs, matched) {
  // [이어지는 말, 끝나는 말]
  const part = {
    view: [`${prefs.view} 풍경이 좋고`, `${prefs.view} 풍경이 좋아요`],
    walk: [`왕복 ${walkTotal(o)}분이라 ${WALK_PHRASE[prefs.walk]}고`, `왕복 ${walkTotal(o)}분이라 ${WALK_PHRASE[prefs.walk]}어요`],
    walkNear: [`왕복 ${walkTotal(o)}분, 조금 길지만 천천히 걸으면 되고`, `왕복 ${walkTotal(o)}분, 조금 길지만 천천히 걸으면 돼요`],
    with: [`${WITH_PHRASE[prefs.with]}고`, `${WITH_PHRASE[prefs.with]}아요`],
    time: [`${prefs.time}이면 충분하고`, `${prefs.time}이면 충분해요`],
  };
  const parts = ['view', 'walk', 'walkNear', 'with', 'time'].filter(k => matched.includes(k)).slice(0, 3);
  if (!parts.length) return '고른 답과 딱 맞진 않지만 무난하게 다녀오기 좋아요.';
  return parts.map((k, i) => part[k][i === parts.length - 1 ? 1 : 0]).join(', ') + '.';
}

// 추천에서 아예 빼는 오름 (점수와 별개의 안전 규칙)
export const TIRED_MAX_ROUND_TRIP = 90;   // '좀 피곤해요'면 어려움이거나 왕복 이 시간을 넘는 오름은 뺀다
export function eligible(o, prefs, weather) {
  if (prefs.walk === '좀 피곤해요' && (o.difficulty === '어려움' || walkTotal(o) > TIRED_MAX_ROUND_TRIP)) return false;
  if (weather?.kind === 'rain' && !o.rain_ok) return false;   // 비 오는 날은 비에 약한 오름을 뺀다
  return true;
}
// 예약·입장료·통제처럼 가기 전에 확인해야 하는 안내인지
export const needsConfirm = o => /예약|입장료|통제|제한/.test(o?.notice || '');

// 점수 높은 순 3곳. 점수가 같으면 걷는 길이가 고른 컨디션의 목표 길이에 가까운 곳, 그래도 같으면 oreums.json 순서
export function recommend(oreums, prefs, { transport = '렌터카', max = 3, weather = null } = {}) {
  const gap = o => Math.abs(walkTotal(o) - (WALK_TARGET[prefs.walk] ?? 60));
  return oreums
    .filter(o => eligible(o, prefs, weather))
    .map((o, i) => ({ o, i, ...scoreOreum(o, prefs, transport) }))
    .sort((a, b) => b.score - a.score || gap(a.o) - gap(b.o) || a.i - b.i)
    .slice(0, max)
    .map(({ o, score, matched }) => ({ oreum: o, score, matched, reason: reasonLine(o, prefs, matched) }));
}
