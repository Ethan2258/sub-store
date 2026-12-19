import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
assert.equal(JSON.parse(read('package.json')).license, 'GPL-3.0-only');
assert.match(read('auth-gateway/Cargo.toml'), /^license\s*=\s*"GPL-3\.0-only"/m);
assert.match(read('LICENSE'), /GNU GENERAL PUBLIC LICENSE/);
assert.match(read('NOTICE'), /webauthn-browser.LICENSE.txt/);
const license = read('auth-gateway/public/webauthn-browser.LICENSE.txt').trim();
assert.match(license, /@simplewebauthn\/browser/);
assert.match(license, /Copyright \(c\) 2020 Matthew Miller/);
assert.match(license, /Permission is hereby granted, free of charge/);
assert.ok(read('auth-gateway/nginx.conf.example').includes('proxy_set_header X-Client-IP $remote_addr'));
console.log('Release checks passed: GPL metadata, original MIT text, proxy header override.');
