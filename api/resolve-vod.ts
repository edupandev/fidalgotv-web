import type { IncomingMessage, ServerResponse } from 'node:http';
import { onRequestGet } from '../functions/api/resolve-vod';

export const config = {
  runtime: 'nodejs',
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const host = req.headers.host ?? 'localhost';
  const proto = (req.headers['x-forwarded-proto'] as string | undefined) ?? 'https';
  const url = `${proto}://${host}${req.url ?? '/api/resolve-vod'}`;

  const response = await onRequestGet({
    request: new Request(url, { method: req.method ?? 'GET' }),
  });

  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(await response.text());
}
