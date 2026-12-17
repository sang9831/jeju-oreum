// 앱 설정을 모아 두는 곳. 지금은 AI를 연결하지 않은 상태('off')예요.
//
// AI를 켜려면:
//   1) mode를 'proxy'로, endpoint를 내 중계 서버 주소로 바꾼다.
//   2) 중계 서버가 AI 서비스 키를 들고 있다가 요청을 대신 보낸다. (docs/AI연결구조.md)
// ⚠️ API 키는 이 파일(브라우저에 그대로 내려가는 파일)에 절대 적지 않는다.
export const AI_CONFIG = {
  mode: 'off',                                   // 'off' = 연결 안 함(규칙 추천만) · 'proxy' = 중계 서버로 AI 요청
  endpoint: '',                                  // 중계 서버 주소. 예: 'https://example.com/api/recommend'
  model: '',                                     // 중계 서버에 알려 줄 모델 이름. 비우면 서버가 정한다
  timeoutMs: 15000,                              // 이 시간 안에 답이 없으면 규칙 추천으로 대신한다
  systemPromptPath: 'prompts/system-prompt.md',  // 매번 똑같이 보낼 고정 지시
};
