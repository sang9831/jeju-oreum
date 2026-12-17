# AI 연결 구조

> 결과 화면에 "AI 추천" 자리를 만들어 두었고, 지금은 **연결 안 함**(`config.js`의 `mode: 'off'`) 상태입니다. 연결하지 않았거나 AI가 답하지 못하면 규칙 추천([추천규칙.md](추천규칙.md))이 대신 나옵니다.

## 한눈에 보기

```
  [취향 입력 4문항]  ──────────────►  index.html  (결과 화면)
   누구와·컨디션·시간·풍경              │
                                        │ "AI에게 추천 받기" 누름
                                        ▼
                                   js/ai.js ───── config.js
                                        │          mode: 'off' | 'proxy'
                                        │          endpoint · model · timeoutMs
                  ┌─────────────────────┤
                  │ mode가 'off'이거나   │ mode가 'proxy'
                  │ 주소가 비어 있음     ▼
                  │          ① prompts/system-prompt.md 읽기 (고정 지시)
                  │          ② 요청 만들기 = 고정 지시 + 취향 + oreums.json 오름 목록
                  │                         │  POST (JSON)
                  │                         ▼
                  │                  [중계 서버]  ← API 키는 여기에만
                  │                         │
                  │                         ▼
                  │                    [AI 서비스]
                  │                         │  답 (JSON)
                  │                         ▼
                  │          ③ 답 확인하기 (1~3곳? 목록에 있는 오름? 안전 규칙? 글 길이?)
                  │                         │
                  │              맞음 ──────┴────── 틀림 · 오류 · 시간 초과
                  │               │                        │
                  ▼               ▼                        ▼
            js/logic.js      AI 추천 3곳 카드          js/logic.js
            recommend()      + 코스 설명               recommend()
            (규칙 추천)                                (규칙 추천) + "AI가 답하지 못해서
                                                        규칙 추천을 보여 드려요."
```

## 파일별 역할

| 파일 | 역할 | 바꾸는 때 |
|---|---|---|
| [config.js](../config.js) | **AI 연결 설정을 모은 한 곳.** 연결 여부(`mode`), 중계 서버 주소(`endpoint`), 모델 이름, 기다리는 시간(`timeoutMs`), 고정 지시 파일 경로 | AI를 켜거나 끌 때 |
| [prompts/system-prompt.md](../prompts/system-prompt.md) | **AI에게 매번 똑같이 보내는 고정 지시.** 추천 도우미 역할, oreums.json 안에서만 고르기, 말투, 답 형식 | 말투·기준·답 형식을 바꿀 때 |
| [js/ai.js](../js/ai.js) | 요청 만들기, 보내기, 받은 답 확인, 실패하면 규칙 추천으로 대신하기 | 요청·답 형식을 바꿀 때 |
| [js/logic.js](../js/logic.js) | 규칙 추천(`recommend()`). AI를 못 쓸 때의 대신 답 | 점수 규칙을 바꿀 때 |
| [oreums.json](../oreums.json) | 오름 데이터. 규칙 추천과 AI 요청이 **같은 데이터**를 쓴다 | 오름을 더하거나 고칠 때 |
| [index.html](../index.html) | 결과 화면의 "AI 추천" 자리와 카드. 어느 쪽 결과인지 보여 준다 | 화면을 바꿀 때 |
| [tests/ai.test.mjs](../tests/ai.test.mjs) | 요청 모양, 답 확인, 대신하기, 고정 지시 내용을 확인 | — |
| [추천규칙.md](추천규칙.md) | 규칙 추천의 점수표 | — |

## 요청 형식 (앱 → 중계 서버)

`POST {endpoint}` · `Content-Type: application/json`

```json
{
  "model": "(config.js의 model, 비우면 생략)",
  "system": "(prompts/system-prompt.md 전체 글)",
  "input": {
    "version": 1,
    "preferences": { "with": "커플", "walk": "보통이에요", "time": "반나절", "view": "노을" },
    "transport": "렌터카",
    "weather": { "kind": "rain", "until": "15:00" },
    "candidates": [
      { "id": 2, "name": "새별오름", "region": "서", "difficulty": "보통", "round_trip_minutes": 60,
        "companions": ["커플", "친구", "혼자"], "mood_tags": ["노을", "억새", "탁 트인 전망"],
        "rain_ok": false, "rain_note": "그늘 없는 비탈이라 비 오면 젖고 미끄러워요.",
        "summary": "가을 억새와 저녁 노을로 유명한 서쪽의 대표 오름.",
        "best_seasons": ["가을(억새)"], "notice": null,
        "unverified": ["round_trip_minutes"] }
    ]
  }
}
```

| 칸 | 값 |
|---|---|
| `preferences.with` | 혼자 · 커플 · 가족 · 친구 |
| `preferences.walk` | 좀 피곤해요 · 보통이에요 · 쌩쌩해요 |
| `preferences.time` | 2시간 안팎 · 반나절 · 하루 종일 |
| `preferences.view` | 일출 · 노을 · 억새 · 숲길 · 바다 전망 |
| `weather` | 맑으면 `{ "kind": "clear" }`, 비 오면 `{ "kind": "rain", "until": "비 그치는 시각" }` |
| `candidates` | oreums.json의 오름 전부. 걷는 시간은 왕복(분)으로 바꿔 보낸다. `needs_check`와 이야기 글(`story`)은 보내지 않는다 |

중계 서버가 할 일: ① `system`과 `input`(JSON 글자로)을 AI 서비스에 전달 ② 서비스 키를 서버에 보관 ③ AI의 답을 아래 형식 그대로 돌려주기.

## 답 형식 (중계 서버 → 앱)

```json
{
  "recommendations": [
    { "id": 2, "reason": "노을 풍경이 좋고 둘이 가기 좋아요.", "course_note": "왕복 1시간이에요. 해 지기 40분 전에 오르면 좋아요." },
    { "id": 4, "reason": "…", "course_note": "…" },
    { "id": 5, "reason": "…", "course_note": "…" }
  ],
  "course_summary": "서쪽 새별오름에서 노을을 보고, 다음 날 동쪽 오름 두 곳을 이어 가요."
}
```

| 칸 | 규칙 |
|---|---|
| `recommendations` | 1~3개, 가장 잘 맞는 순서. 보통 3개이고, 안전 규칙 때문에 못 채우면 1~2개. 앞에서부터 1·2·3위 |
| `id` | `candidates`에 있는 오름 번호. 서로 달라야 한다 |
| `reason` | 왜 추천하는지, 고른 답에 맞춘 한 줄. 100자 안 |
| `course_note` | 이 오름을 어떻게 다녀오면 좋은지. 160자 안. 비 오는 날은 비 그친 시각, 예약·입장료·통제 안내를 넣는다 |
| `course_summary` | 세 곳을 어떻게 고르면 좋은지 코스 설명. 200자 안 |

글자 그대로의 JSON뿐 아니라 `{ "text": "…JSON 글…" }`, 코드 울타리(```)가 붙은 글도 받아 줍니다.

## 대신하기 (실패했을 때)

| 상황 | 화면 |
|---|---|
| `mode: 'off'` 또는 주소가 비어 있음 | 규칙 추천 카드 3장. 버튼은 "AI 추천 (연결 안 함)"으로 눌리지 않음 |
| 서버 오류, 연결 끊김, `timeoutMs` 초과 | 규칙 추천 카드 3장 + "AI가 답하지 못해서 규칙 추천을 보여 드려요." |
| 답이 0곳·4곳 이상이거나, 목록에 없는 오름·같은 오름 중복, **안전 규칙을 어긴 오름**, 이유·코스 설명이 비었거나 너무 김 | 위와 같음. AI가 목록 밖의 오름을 지어내도 화면에 나오지 않는다 |
| 답이 맞음 | AI 카드 3장(이유·코스 설명 포함) + 위쪽에 `course_summary` |

## 안전 규칙 (AI 답도, 규칙 추천도 똑같이 지킨다)

| 규칙 | 내용 | 어디서 지키나 |
|---|---|---|
| 비 오는 날 | `weather`가 비이면 `rain_ok`가 false인 오름은 추천하지 않는다. `course_note`에 비 그친 시각을 알린다 | 시스템 프롬프트 + `js/logic.js`의 `eligible()` + AI 답 확인 |
| 컨디션이 좋지 않을 때 | "좀 피곤해요"이면 난이도 어려움이거나 왕복 90분을 넘는 오름은 추천하지 않는다 | 위와 같음 |
| 예약·입장료·통제 | `notice`에 들어 있으면 `course_note`에 넣고 "가기 전에 확인해 주세요."를 붙인다. AI가 빼먹으면 앱이 붙인다 | 시스템 프롬프트 + `js/ai.js`의 답 확인 + 결과 카드의 ⚠️ 줄 |

AI가 프롬프트를 어기고 위 오름을 골라도 앱이 답을 버리고 규칙 추천으로 대신하므로 화면에는 나오지 않습니다.

## AI를 켜는 방법

1. 중계 서버를 만든다 (키는 서버에만 둔다. `config.js`에는 적지 않는다).
2. [config.js](../config.js)에서 `mode: 'proxy'`, `endpoint: '서버 주소'`로 바꾼다.
3. 서버는 앱이 열리는 주소의 요청을 받을 수 있게(CORS) 해 둔다.
4. 결과 화면에서 "AI에게 추천 받기"를 눌러 본다. 안 되면 규칙 추천이 나온다. 이유는 브라우저 콘솔에 남는다.

## 알아 둘 점

- AI의 답은 목록·글자 수·안전 규칙만 확인합니다. 이유 문장이 사실과 맞는지(예: 걷는 시간)까지는 확인하지 않습니다.
- 취향 답과 오름 목록이 AI 서비스로 나가므로, 이름·위치 같은 개인 정보는 요청에 넣지 않았습니다.
- 한 번 누를 때마다 AI 서비스 사용량이 듭니다. 결과 화면에 들어올 때 자동으로 부르지 않고, 버튼을 눌렀을 때만 부릅니다.
