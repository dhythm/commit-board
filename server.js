import http from 'node:http';
import { readFile } from 'node:fs/promises';
import * as store from './src/store.js';

const root = new URL('./public/', import.meta.url);
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' };
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function body(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 65536) throw new store.InvalidInput('入力が長すぎます。');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new store.InvalidInput('JSONの形式を確認してください。'); }
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname: path, searchParams } = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && path === '/api/declarations') return json(res, 200, store.listDeclarations());
    if (req.method === 'GET') {
      if (path === '/api/activity') return json(res, 200, store.getActivity(searchParams.get('limit') ?? undefined));
      if (path === '/api/stats') return json(res, 200, store.getStats());
      const detail = path.match(/^\/api\/declarations\/([^/]+)$/);
      if (detail) {
        const record = store.getDeclaration(detail[1]);
        return record ? json(res, 200, record) : json(res, 404, { error: '見つかりませんでした。' });
      }
    }
    if (req.method === 'POST') {
      if (path === '/api/declarations') return json(res, 201, store.createDeclaration(await body(req)));
      if (path === '/api/demo/advance') return json(res, 200, store.advanceClock((await body(req))?.days));
      if (path === '/api/demo/reset') return json(res, 200, store.resetAll());
      const match = path.match(/^\/api\/declarations\/([^/]+)\/(checkin|cheer|pledge|witness|witness-cheer)$/);
      if (match) {
        const [, id, action] = match;
        let record;
        switch (action) {
          case 'checkin': record = store.addCheckin(id); break;
          case 'cheer': record = store.addCheer(id); break;
          case 'pledge': record = store.addPledge(id, await body(req)); break;
          case 'witness': record = store.setWitness(id, await body(req)); break;
          case 'witness-cheer': record = store.addWitnessCheer(id); break;
        }
        if (record) return json(res, 200, record);
      }
    }
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (['GET', 'HEAD'].includes(req.method) && /^[\w-]+\.(html|css|js|svg)$/.test(file)) {
      const data = await readFile(new URL(file, root));
      res.writeHead(200, { 'Content-Type': `${types[file.split('.').pop()]}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : data);
    }
    json(res, 404, { error: '見つかりませんでした。' });
  } catch (error) {
    if (error instanceof store.InvalidInput) return json(res, 400, { error: error.message });
    if (error.code === 'ENOENT') return json(res, 404, { error: '見つかりませんでした。' });
    console.error(error);
    json(res, 500, { error: '処理に失敗しました。' });
  }
});

server.listen(Number(process.env.PORT ?? 3001), () => console.log(`commit-board: http://localhost:${server.address().port}`));
