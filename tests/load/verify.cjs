const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const binary = process.env.K6_BINARY || 'k6';
const script = path.join(__dirname, 'redirects.js');
let redirects = 0;
let cleaned = false;
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/health') return res.end('{"status":"ok"}');
  if (req.url === '/api/links' && req.method === 'POST') {
    assert.equal(req.headers['x-workspace-request'], '1');
    res.statusCode = 201;
    return res.end('{"id":"fixture","slug":"fixture"}');
  }
  if (req.url === '/r/fixture') {
    redirects++;
    res.statusCode = 302;
    res.setHeader('Location', 'https://example.org/');
    return res.end();
  }
  if (req.url === '/api/links/fixture' && req.method === 'DELETE') {
    assert.equal(req.headers['x-workspace-request'], '1');
    cleaned = true;
    res.statusCode = 204;
    return res.end();
  }
  res.statusCode = 404;
  res.end();
});
(async () => {
  for (const environment of [
    { BASE_URL: 'https://shortener.13-49-44-57.sslip.io' },
    { STAGES: '10000', STAGE_SECONDS: '600', MAX_REQUESTS: '1' },
  ]) {
    const flags = Object.entries(environment).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
    const result = spawnSync(binary, ['inspect', ...flags, script], { env: process.env, encoding: 'utf8' });
    if (result.error) throw result.error;
    assert.notEqual(result.status, 0, 'Unsafe configuration must fail before sending requests');
  }
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const exit = await new Promise((resolve, reject) => {
      const child = spawn(binary, ['run', '--quiet', script], {
        env: { ...process.env, BASE_URL: `http://127.0.0.1:${server.address().port}`, STAGES: '1,1,0', STAGE_SECONDS: '1' },
        stdio: 'inherit',
      });
      child.on('error', reject);
      child.on('exit', resolve);
    });
    assert.equal(exit, 0);
    assert.ok(redirects > 0);
    assert.ok(cleaned);
    console.log('k6 smoke passed: safety guards, fixture creation, manual redirects and cleanup.');
  } finally { server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
