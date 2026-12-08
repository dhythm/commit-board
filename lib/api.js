import { NextResponse } from 'next/server';
import { InvalidInput } from './store.js';

export async function readBody(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request.body ?? []) {
    length += chunk.byteLength;
    if (length > 65536) throw new InvalidInput('入力が長すぎます。');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new InvalidInput('JSONの形式を確認してください。'); }
}

function json(value, status) {
  return NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function respond(operation, status = 200) {
  try {
    const value = await operation();
    return value === null ? json({ error: '見つかりませんでした。' }, 404) : json(value, status);
  } catch (error) {
    if (error instanceof InvalidInput) return json({ error: error.message }, 400);
    console.error(error);
    return json({ error: '処理に失敗しました。' }, 500);
  }
}
