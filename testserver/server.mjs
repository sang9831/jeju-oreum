// 내 컴퓨터용 AI 테스트 서버 (개발 전용, 저장소에 키 없음)
//  - 프로젝트 파일을 보여 주고, config.js만 'AI 연결함' 설정으로 바꿔서 내려준다 (실제 config.js는 그대로)
//  - POST /api/recommend 요청을 .testai/queue/<id>.req.json 으로 적어 두고,
//    AI 역할을 맡은 하위 에이전트가 <id>.res.json 을 써 주면 그 내용을 화면에 돌려준다
import http from 'node:http';
import { readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUEUE = path.join(ROOT, '.testai', 'queue');
const PORT = Number(process.env.PORT || 5600);
const WAIT_MS = 170000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
await mkdir(QUEUE, { recursive: true });

const TEST_CONFIG = `export const AI_CONFIG = {
  mode: 'proxy', endpoint: '/api/recommend', model: '', timeoutMs: ${WAIT_MS + 10000},
  systemPromptPath: 'prompts/system-prompt.md',
};\n`;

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
