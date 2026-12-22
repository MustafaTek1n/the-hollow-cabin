/**
 * Browsers only hand over a microphone on https or on localhost. So that friends on the same network can talk too, the server also
 * listens on https with a certificate it makes for itself. Browsers warn about such a certificate once; that is expected.
 */
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { RequestListener } from 'node:http';
import { join } from 'node:path';

const DIR = join(process.cwd(), '.cert'), KEY = join(DIR, 'key.pem'), CERT = join(DIR, 'cert.pem');

export async function secureServer(handler: RequestListener, ips: string[]): Promise<Server> {
  const key = existsSync(KEY) ? readFileSync(KEY, 'utf8') : '', cert = existsSync(CERT) ? readFileSync(CERT, 'utf8') : '';
  if (key && cert) { const c = new X509Certificate(cert); if (Date.parse(c.validTo) - Date.now() > 7 * 86_400_000 && ips.every((ip) => c.checkIP(ip))) return createServer({ key, cert }, handler); }
  const { generate } = await import('selfsigned'), until = new Date(); until.setFullYear(until.getFullYear() + 2);
  const made = await generate([{ name: 'commonName', value: 'The Hollow Cabin' }], { keyType: 'ec', algorithm: 'sha256', notAfterDate: until, extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...['127.0.0.1', ...ips].map((ip) => ({ type: 7 as const, ip }))] }] });
  mkdirSync(DIR, { recursive: true }); writeFileSync(KEY, made.private, { mode: 0o600 }); writeFileSync(CERT, made.cert);
  return createServer({ key: made.private, cert: made.cert }, handler);
}
