// 내 컴퓨터용 AI 테스트 서버 (개발 전용, 저장소에 키 없음)
//  - 프로젝트 파일을 보여 주고, config.js만 'AI 연결함' 설정으로 바꿔서 내려준다 (실제 config.js는 그대로)
//  - POST /api/recommend 요청을 .testai/queue/<id>.req.json 으로 적어 두고,
//    AI 역할을 맡은 하위 에이전트가 <id>.res.json 을 써 주면 그 내용을 화면에 돌려준다
//  - POST /api/chat 은 오름 도우미(챗봇): 서버가 prompts/helper-prompt.md 와 oreums.json 을 읽어 붙여
//    .testai/chat/<id>.req.json 으로 적어 두고, 챗봇 역할 에이전트가 <id>.res.json({answer})을 써 주면 돌려준다
import http from 'node:http';
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { flaggedFields } from '../js/ai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUEUE = path.join(ROOT, '.testai', 'queue');
const PORT = Number(process.env.PORT || 5600);
const WAIT_MS = 170000;
const CHAT = path.join(ROOT, '.testai', 'chat');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
await mkdir(QUEUE, { recursive: true });
await mkdir(CHAT, { recursive: true });

const TEST_CONFIG = `export const AI_CONFIG = {
  mode: 'proxy', endpoint: '/api/recommend', model: '', timeoutMs: ${WAIT_MS + 10000},
  systemPromptPath: 'prompts/system-prompt.md',
};
export const HELPER_CONFIG = { mode: 'proxy', endpoint: '/api/chat', timeoutMs: ${WAIT_MS + 10000} };\n`;

const send = (res, code, body, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
const readBody = req => new Promise((ok, no) => { let s = ''; req.on('data', c => { s += c; if (s.length > 2e6) req.destroy(); }); req.on('end', () => ok(s)); req.on('error', no); });

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/api/recommend') {
      const body = JSON.parse(await readBody(req));
      if (!body?.system || !body?.input?.candidates) return send(res, 400, JSON.stringify({ error: 'system·input이 없어요' }));
      const id = Date.now() + '-' + randomUUID().slice(0, 6);
      const resFile = path.join(QUEUE, `${id}.res.json`);
      await writeFile(path.join(QUEUE, `${id}.req.json`), JSON.stringify({ system: body.system, input: body.input }, null, 2));
      console.log(`[요청] ${id} ${JSON.stringify(body.input.preferences)} 날씨=${body.input.weather?.kind}`);
      const t0 = Date.now();
      while (Date.now() - t0 < WAIT_MS) {
        if (existsSync(resFile)) {
          await sleep(100);   // 파일을 다 쓸 때까지 잠깐
          const text = await readFile(resFile, 'utf8');
          console.log(`[답] ${id} ${Math.round((Date.now() - t0) / 1000)}초`);
          return send(res, 200, text);
        }
        await sleep(500);
      }
      console.log(`[시간 초과] ${id}`);
      return send(res, 504, JSON.stringify({ error: 'AI 역할 에이전트가 제때 답하지 않았어요' }));
    }
    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const body = JSON.parse(await readBody(req));
      const msgs = body?.messages;
      const okMsgs = Array.isArray(msgs) && msgs.length >= 1 && msgs.length <= 20
        && msgs.every(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text.length <= 500);
      if (!okMsgs || msgs[msgs.length - 1].role !== 'user') return send(res, 400, JSON.stringify({ error: 'messages가 올바르지 않아요' }));
      // 챗봇은 서버에 저장된 oreums.json과 helper-prompt.md만 근거로 삼는다 (화면이 보낸 데이터는 쓰지 않는다)
      // needs_check에서 걸린 칸 이름은 unverified로 따로 알려 준다(같은 데이터에서 뽑은 것, 새 정보는 아님)
      const data = JSON.parse(await readFile(path.join(ROOT, 'oreums.json'), 'utf8')).map(o => ({ ...o, unverified: [...flaggedFields(o)] }));
      const system = await readFile(path.join(ROOT, 'prompts', 'helper-prompt.md'), 'utf8');
      const id = Date.now() + '-' + randomUUID().slice(0, 6);
      const resFile = path.join(CHAT, `${id}.res.json`);
      await writeFile(path.join(CHAT, `${id}.req.json`), JSON.stringify({ system, data, messages: msgs }, null, 2));
      console.log(`[챗 요청] ${id} "${msgs[msgs.length - 1].text.slice(0, 40)}"`);
      const t0 = Date.now();
      while (Date.now() - t0 < WAIT_MS) {
        if (existsSync(resFile)) {
          await sleep(100);
          const text = await readFile(resFile, 'utf8');
          console.log(`[챗 답] ${id} ${Math.round((Date.now() - t0) / 1000)}초`);
          return send(res, 200, text);
        }
        await sleep(500);
      }
      console.log(`[챗 시간 초과] ${id}`);
      return send(res, 504, JSON.stringify({ error: '챗봇 역할 에이전트가 제때 답하지 않았어요' }));
    }
    if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, JSON.stringify({ ok: true, queue: QUEUE }));
    if (req.method !== 'GET') return send(res, 405, '{}');
    if (url.pathname === '/config.js') return send(res, 200, TEST_CONFIG, TYPES['.js']);

    let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT + path.sep) || /[\\/]\.(git|testai)[\\/]/.test(file)) return send(res, 403, 'forbidden', 'text/plain');
    if (!(await stat(file).catch(() => null))?.isFile()) return send(res, 404, 'not found', 'text/plain');
    send(res, 200, await readFile(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) { console.error(e); send(res, 500, JSON.stringify({ error: String(e.message) })); }
}).listen(PORT, '127.0.0.1', () => console.log(`AI 테스트 서버: http://localhost:${PORT}/  (요청 대기열: ${QUEUE})`));
