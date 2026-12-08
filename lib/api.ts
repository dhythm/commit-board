import { NextResponse } from 'next/server';
import { InvalidInput, LoginRequired } from './errors';

export async function readBody(
  request: Request,
): Promise<Record<string, unknown>> {
  const chunks = [];
  let length = 0;
  for await (const chunk of request.body ?? []) {
    length += chunk.byteLength;
    if (length > 65536) throw new InvalidInput('入力が長すぎます。');
    chunks.push(chunk);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString());
    return isObject(parsed) ? parsed : {};
  } catch {
    throw new InvalidInput('JSONの形式を確認してください。');
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function json(value: unknown, status: number) {
  return NextResponse.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function respond(operation: () => unknown, status = 200) {
  try {
    const value = await operation();
    if (value instanceof NextResponse) {
      value.headers.set('Cache-Control', 'no-store');
      return value;
    }
    return value === null
      ? json({ error: '見つかりませんでした。' }, 404)
      : json(value, status);
  } catch (error) {
    if (error instanceof LoginRequired)
      return json({ error: error.message }, 401);
    if (error instanceof InvalidInput)
      return json({ error: error.message }, 400);
    console.error(error);
    return json({ error: '処理に失敗しました。' }, 500);
  }
}
