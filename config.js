// 앱 설정을 모아 두는 곳. 지금은 AI를 연결하지 않은 상태('off')예요.
//
// AI를 켜려면:
//   1) mode를 'proxy'로, endpoint를 내 중계 서버 주소로 바꾼다.
//   2) 중계 서버가 AI 서비스 키를 들고 있다가 요청을 대신 보낸다. (docs/AI연결구조.md)
// ⚠️ API 키는 이 파일(브라우저에 그대로 내려가는 파일)에 절대 적지 않는다.
// 친구에게 보내는 '결과 복사' 글의 마지막 줄에 들어갈 서비스 이름과 인터넷 주소.
// 아직 배포한 주소가 없으면 url을 비워 두세요. 비어 있으면 이름만 들어가요.
export const SHARE_CONFIG = {
  serviceName: '오늘, 제주',
  url: '',
};

// 오름 도우미(챗봇) 연결 설정. 지금은 '연결 안 함'이에요. 키는 여기에 적지 않아요.
export const HELPER_CONFIG = {
  mode: 'off',          // 'off' = 연결 안 함 · 'proxy' = 중계 서버로 질문을 보냄
  endpoint: '',         // 중계 서버 주소. 예: 'https://example.com/api/chat'
  timeoutMs: 15000,     // 이 시간 안에 답이 없으면 실패 안내를 보여 준다
};

export const AI_CONFIG = {
  mode: 'off',                                   // 'off' = 연결 안 함(규칙 추천만) · 'proxy' = 중계 서버로 AI 요청
  endpoint: '',                                  // 중계 서버 주소. 예: 'https://example.com/api/recommend'
  model: '',                                     // 중계 서버에 알려 줄 모델 이름. 비우면 서버가 정한다
  timeoutMs: 15000,                              // 이 시간 안에 답이 없으면 규칙 추천으로 대신한다
  systemPromptPath: 'prompts/system-prompt.md',  // 매번 똑같이 보낼 고정 지시
};
