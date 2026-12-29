/* global console, process */
// Local-only trial proxy: one origin (http://127.0.0.1:3080) for both Bulwark and Stalwart JMAP,
// so the browser needs no CORS from Stalwart and no cert exception. Changes nothing on the NAS.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
const STALWART = { host: process.env.STALWART_HOST || '127.0.0.1', port: Number(process.env.STALWART_PORT || 8443) };
const BULWARK = { host: '127.0.0.1', port: 3000 };
const toStalwart = (u) => u.startsWith('/jmap') || u.startsWith('/.well-known/jmap');
http.createServer((req, res) => {
  const s = toStalwart(req.url);
  const opts = { ...(s ? STALWART : BULWARK), path: req.url, method: req.method,
    headers: { ...req.headers, host: s ? `${STALWART.host}:${STALWART.port}` : req.headers.host }, rejectUnauthorized: false };
  const up = (s ? https : http).request(opts, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  // The mail server may drop a connection mid-reply (a long event stream, a restart).
  // Then the reply has started and only closing it is possible; answering twice
  // crashed the whole proxy, so every page failed until it was restarted.
  up.on('error', (e) => {
    console.log(new Date().toISOString(), 'upstream error', req.method, req.url.split('?')[0], e.code || e.message);
    if (res.headersSent) res.destroy();
    else { res.writeHead(502, { 'content-type': 'text/plain' }); res.end('proxy error: ' + e.message); }
  });
  req.on('error', () => up.destroy());
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  req.pipe(up);
}).on('upgrade', (req, sock, head) => {
  const s = toStalwart(req.url);
  const up = s ? tls.connect({ ...STALWART, rejectUnauthorized: false }) : net.connect(BULWARK);
  up.on(s ? 'secureConnect' : 'connect', () => {
    const h = Object.entries(req.headers).map(([k, v]) => `${k}: ${k === 'host' && s ? STALWART.host + ':' + STALWART.port : v}`).join('\r\n');
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${h}\r\n\r\n`); up.write(head); up.pipe(sock); sock.pipe(up);
  });
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
}).on('clientError', (e, sock) => sock.destroy()).listen(3080, '127.0.0.1', () => console.log('proxy on http://127.0.0.1:3080'));
