import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const base = __ENV.BASE_URL || 'http://127.0.0.1:18080';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) {
  throw new Error('Capacity tests require an isolated loopback lab. Do not target the public portfolio.');
}
const targets = (__ENV.STAGES || '10,50,100,200,0').split(',').map(Number);
const seconds = Number(__ENV.STAGE_SECONDS || 30);
const requestBudget = Number(__ENV.MAX_REQUESTS || 50000);
if (!targets.length || targets.length > 20 || targets.some(v => !Number.isInteger(v) || v < 0 || v > 10000) || Math.max(...targets) < 1 || !Number.isInteger(seconds) || seconds < 1 || seconds * targets.length > 600 || !Number.isInteger(requestBudget) || requestBudget < 1) {
  throw new Error('Use 1..10000 VUs, at most 20 stages, <=10 minutes total, and a positive request budget.');
}
const maxUsers = Math.max(...targets);
// Each iteration sends one request and sleeps >=2s; allow for graceful exits/control requests.
const upperBound = maxUsers * (Math.ceil((seconds * targets.length + 5 * (targets.length + 1)) / 2) + 1) + 3;
if (upperBound > requestBudget) throw new Error(`Conservative request bound ${upperBound} exceeds MAX_REQUESTS=${requestBudget}.`);
const latency = new Trend('redirect_duration', true);
const failures = new Rate('redirect_failures');

export const options = {
  systemTags: ['status', 'method', 'name', 'scenario', 'expected_response'],
  scenarios: {
    visitors: {
      executor: 'ramping-vus', startVUs: 0,
      stages: targets.map(target => ({ duration: `${seconds}s`, target })),
      gracefulRampDown: '5s', gracefulStop: '5s',
    },
  },
  thresholds: {
    redirect_duration: ['p(95)<300', 'p(99)<1000'],
    redirect_failures: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '10s' }],
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  if (http.get(`${base}/health`, { timeout: '5s' }).status !== 200) throw new Error('Lab is not ready.');
  const supplied = (__ENV.SLUGS || '').split(',').filter(Boolean);
  if (supplied.length) {
    if (supplied.some(slug => !/^[A-Za-z0-9_-]{1,64}$/.test(slug))) throw new Error('Invalid fixture slug.');
    return { slugs: supplied };
  }
  const response = http.post(`${base}/api/links`, JSON.stringify({ originalUrl: 'https://example.org/', expiresAt: new Date(Date.now() + 1800000).toISOString() }), {
    headers: { 'Content-Type': 'application/json', 'X-Workspace-Request': '1' }, timeout: '5s',
  });
  if (response.status !== 201) throw new Error(`Fixture creation failed (${response.status}); respect workspace quotas.`);
  const link = response.json();
  if (!link || typeof link.id !== 'string' || typeof link.slug !== 'string') throw new Error('Invalid fixture response.');
  return { slugs: [link.slug], ownedId: link.id };
}

export default function (data) {
  const slug = data.slugs[Math.floor(Math.random() * data.slugs.length)];
  const response = http.get(`${base}/r/${slug}`, { redirects: 0, timeout: '5s', tags: { name: 'GET /r/:slug' } });
  const valid = check(response, { 'issued redirect': r => r.status === 302 && /^https?:\/\//.test(r.headers.Location || '') });
  latency.add(response.timings.duration);
  failures.add(!valid);
  sleep(2 + Math.random() * 3);
}

export function teardown(data) {
  if (data && data.ownedId) {
    const response = http.del(`${base}/api/links/${data.ownedId}`, null, { headers: { 'X-Workspace-Request': '1' }, timeout: '5s' });
    if (response.status !== 204) console.warn(`Fixture cleanup failed (${response.status}).`);
  }
}
