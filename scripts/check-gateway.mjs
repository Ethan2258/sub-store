import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'substore-check-'));
const password = crypto.randomBytes(24).toString('hex');
const salt = crypto.randomBytes(16);
const exeSuffix = process.platform === 'win32' ? '.exe' : '';

function resolveGatewayBinary() {
  if (process.env.GATEWAY_BIN) return process.env.GATEWAY_BIN;
  const candidates = [
    path.join(root, 'auth-gateway', 'target', 'release', `substore-auth${exeSuffix}`),
    path.join(root, 'auth-gateway', 'target', 'debug', `substore-auth${exeSuffix}`),
  ];
  for (const candidate of candidates) {
    if (fsSync.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Gateway binary not found. Run: cargo build --release --manifest-path auth-gateway/Cargo.toml`,
  );
}

function cborHeader(major, len) {
  const mt = major << 5;
  if (len < 24) return Buffer.from([mt | len]);
  if (len < 256) return Buffer.from([mt | 24, len]);
  if (len < 65536) {
    const b = Buffer.alloc(3);
    b[0] = mt | 25;
    b.writeUInt16BE(len, 1);
    return b;
  }
  const b = Buffer.alloc(5);
  b[0] = mt | 26;
  b.writeUInt32BE(len, 1);
  return b;
}

function cborEncode(val) {
  if (typeof val === 'number') {
    return val >= 0 ? cborHeader(0, val) : cborHeader(1, -1 - val);
  }
  if (Buffer.isBuffer(val)) return Buffer.concat([cborHeader(2, val.length), val]);
  if (typeof val === 'string') {
    const buf = Buffer.from(val, 'utf8');
    return Buffer.concat([cborHeader(3, buf.length), buf]);
  }
  if (Array.isArray(val)) {
    return Buffer.concat([
      cborHeader(5, val.length),
      ...val.flatMap(([k, v]) => [cborEncode(k), cborEncode(v)]),
    ]);
  }
  throw new Error('Unsupported CBOR value');
}

const gatewayBin = resolveGatewayBinary();
let child;

async function start(trustProxy) {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  child = spawn(gatewayBin, [], {
    cwd: root, windowsHide: true, stdio: 'ignore',
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), ORIGIN: origin,
      TRUST_PROXY: String(trustProxy), STATE_FILE: path.join(temporary, 'state.json'),
      PASSWORD_SALT: salt.toString('base64url'), PASSWORD_HASH: crypto.scryptSync(password, salt, 32).toString('base64url'),
      SESSION_SECRET: crypto.randomBytes(32).toString('base64url'),
    },
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    try { await fetch(origin + '/check'); return origin; } catch { await new Promise(resolve => setTimeout(resolve, 50)); }
  }
  throw new Error('Gateway failed to start');
}

async function stop() {
  if (child && child.exitCode === null) {
    const stopped = once(child, 'exit');
    child.kill();
    await stopped;
  }
}

try {
  let origin = await start(true);
  const request = (endpoint, body, ip = '198.51.100.1', cookie, customOrigin = origin) => fetch(origin + endpoint, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', origin: customOrigin, 'x-client-ip': ip, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // 1. 基础会话、IP 绑定、CSRF 防护、注销吊销
  assert.equal((await request('/check')).status, 401);
  const login = await request('/login', { password });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'), /Max-Age=86400/);
  assert.equal((await request('/check', undefined, '198.51.100.1', cookie)).status, 204);
  assert.equal((await request('/check', undefined, '198.51.100.8', cookie)).status, 401);
  assert.equal((await request('/logout', {}, '198.51.100.1', cookie, 'https://invalid.example')).status, 403);
  assert.equal((await request('/logout', {}, '198.51.100.1', cookie)).status, 200);
  assert.equal((await request('/check', undefined, '198.51.100.1', cookie)).status, 401);

  // 2. 顺序与并发速率限制
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await request('/login', { password: 'wrong' }, '198.51.100.2')).status, 401);
  assert.equal((await request('/login', { password: 'wrong' }, '198.51.100.2')).status, 429);
  const senders = [];
  const pending = Array.from({ length: 8 }, () => new Promise((resolve, reject) => {
    const req = http.request(origin + '/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-ip': '198.51.100.3', origin } }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject); req.write('{"password":'); senders.push(() => req.end('"wrong"}'));
  }));
  await new Promise(resolve => setTimeout(resolve, 100));
  senders.forEach(send => send());
  const statuses = await Promise.all(pending);
  assert.ok(statuses.filter(status => status === 401).length <= 5);
  assert.ok(statuses.includes(429));
  assert.ok(statuses.every(status => status === 401 || status === 429));

  // 3. Passkey 校验接口速率限制
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await request('/passkey/auth/verify', { credential: {} }, '198.51.100.9')).status, 400);
  assert.equal((await request('/passkey/auth/verify', { credential: {} }, '198.51.100.9')).status, 429);

  // 4. 真实 P-256 Passkey 注册、认证与防重放端到端测试
  const adminLogin = await request('/login', { password }, '198.51.100.50');
  assert.equal(adminLogin.status, 200);
  const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];

  const regOptRes = await request('/passkey/register/options', {}, '198.51.100.50', adminCookie);
  assert.equal(regOptRes.status, 200);
  const regOpt = await regOptRes.json();
  assert.equal(regOpt.rp.id, '127.0.0.1');
  assert.ok(regOpt.challenge);
  assert.ok(Array.isArray(regOpt.pubKeyCredParams) && regOpt.pubKeyCredParams.length >= 2);

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const xBuf = Buffer.from(jwk.x, 'base64url');
  const yBuf = Buffer.from(jwk.y, 'base64url');
  const coseKey = cborEncode([[1, 2], [3, -7], [-1, 1], [-2, xBuf], [-3, yBuf]]);
  const credId = crypto.randomBytes(32);
  const credIdB64 = credId.toString('base64url');
  const rpIdHash = crypto.createHash('sha256').update('127.0.0.1').digest();
  const regCounter = Buffer.alloc(4);
  regCounter.writeUInt32BE(1, 0);
  const credIdLen = Buffer.alloc(2);
  credIdLen.writeUInt16BE(credId.length, 0);
  const regAuthData = Buffer.concat([rpIdHash, Buffer.from([0x45]), regCounter, Buffer.alloc(16), credIdLen, credId, coseKey]);
  const attestationObject = cborEncode([['fmt', 'none'], ['attStmt', []], ['authData', regAuthData]]);
  const regClientData = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: regOpt.challenge, origin, crossOrigin: false }));

  const regVerify = await request('/passkey/register/verify', {
    id: credIdB64,
    rawId: credIdB64,
    type: 'public-key',
    response: {
      clientDataJSON: regClientData.toString('base64url'),
      attestationObject: attestationObject.toString('base64url'),
      transports: ['internal'],
    },
  }, '198.51.100.50', adminCookie);
  assert.equal(regVerify.status, 200);
  assert.equal((await regVerify.json()).ok, true);

  // 退出密码会话，改用 Passkey 登录
  assert.equal((await request('/logout', {}, '198.51.100.50', adminCookie)).status, 200);

  async function passkeyAuthenticate(currentOrigin, ip, counterValue) {
    const authOptRes = await fetch(currentOrigin + '/passkey/auth/options', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: currentOrigin, 'x-client-ip': ip },
      body: '{}',
    });
    assert.equal(authOptRes.status, 200);
    const authOpt = await authOptRes.json();
    assert.equal(authOpt.rpId, '127.0.0.1');

    const cBuf = Buffer.alloc(4);
    cBuf.writeUInt32BE(counterValue, 0);
    const authData = Buffer.concat([rpIdHash, Buffer.from([0x05]), cBuf]);
    const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: authOpt.challenge, origin: currentOrigin, crossOrigin: false }));
    const clientHash = crypto.createHash('sha256').update(clientData).digest();
    const signature = crypto.sign('sha256', Buffer.concat([authData, clientHash]), privateKey);

    return fetch(currentOrigin + '/passkey/auth/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: currentOrigin, 'x-client-ip': ip },
      body: JSON.stringify({
        return: '/subs',
        credential: {
          id: credIdB64,
          rawId: credIdB64,
          type: 'public-key',
          response: {
            clientDataJSON: clientData.toString('base64url'),
            authenticatorData: authData.toString('base64url'),
            signature: signature.toString('base64url'),
          },
        },
      }),
    });
  }

  const pkLogin = await passkeyAuthenticate(origin, '198.51.100.51', 2);
  assert.equal(pkLogin.status, 200);
  assert.equal((await pkLogin.json()).redirect, '/subs');
  const pkCookie = pkLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/check', undefined, '198.51.100.51', pkCookie)).status, 204);

  // 5. Open Redirect 防护 & 重启网关后会话失效但持久化 Passkey 仍可用且防重放
  const newLogin = await request('/login', { password, return: '//invalid.example' }, '198.51.100.1');
  assert.equal((await newLogin.json()).redirect, '/');
  const restartCookie = newLogin.headers.get('set-cookie').split(';')[0];

  await stop();
  origin = await start(true);
  assert.equal((await request('/check', undefined, '198.51.100.1', restartCookie)).status, 401);

  // 重启后旧 counter=2 应被防克隆拒绝 (401)，递增 counter=3 应登录成功 (200)
  const replayRes = await passkeyAuthenticate(origin, '198.51.100.52', 2);
  assert.equal(replayRes.status, 401);
  const afterRestartRes = await passkeyAuthenticate(origin, '198.51.100.52', 3);
  assert.equal(afterRestartRes.status, 200);

  // 6. TRUST_PROXY=false 时必须忽略客户端伪造的 X-Client-IP
  await stop();
  origin = await start(false);
  assert.equal((await request('/check', undefined, '198.51.100.1', restartCookie)).status, 401);
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await request('/login', { password: 'wrong' }, '198.51.100.' + (attempt + 10))).status, 401);
  assert.equal((await request('/login', { password: 'wrong' }, '198.51.100.99')).status, 429);

  console.log('Gateway checks passed: logout revocation, origin protection, sequential/concurrent limits, P-256 Passkey e2e & persistence, untrusted proxy headers.');
} finally {
  await stop();
  await fs.rm(temporary, { recursive: true, force: true });
}
