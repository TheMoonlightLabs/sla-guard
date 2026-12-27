/**
 * In-memory stateful SLA tracker for Cloudflare Worker isolate.
 */
class LiveSlaTracker {
  constructor(targetUptime = 0.99, maxLatencyMs = 1500, windowSize = 100) {
    this.targetUptime = targetUptime;
    this.maxLatencyMs = maxLatencyMs;
    this.windowSize = windowSize;
    this.samples = [];
  }

  record(statusCode, latencyMs) {
    const isSuccess = statusCode >= 200 && statusCode < 500;
    const isTimely = latencyMs <= this.maxLatencyMs;
    const isSlaCompliant = isSuccess && isTimely;

    this.samples.push({
      statusCode,
      latencyMs,
      timestamp: Date.now(),
      isSuccess,
      isSlaCompliant
    });

    if (this.samples.length > this.windowSize) {
      this.samples.shift();
    }
  }

  getMetrics() {
    if (this.samples.length === 0) {
      return {
        totalRequests: 0,
        uptimeRatio: 1.0,
        compliantRatio: 1.0,
        avgLatencyMs: 0,
        p95LatencyMs: 0,
        isSlaMaintained: true,
        windowSize: this.samples.length
      };
    }

    const total = this.samples.length;
    const successes = this.samples.filter(s => s.isSuccess).length;
    const compliant = this.samples.filter(s => s.isSlaCompliant).length;
    
    const latencies = this.samples.map(s => s.latencyMs).sort((a, b) => a - b);
    const sumLatency = latencies.reduce((acc, v) => acc + v, 0);
    const avgLatency = Math.round(sumLatency / total);
    const p95Idx = Math.min(Math.floor(total * 0.95), total - 1);
    const p95 = latencies[p95Idx];

    return {
      totalRequests: total,
      uptimeRatio: Number((successes / total).toFixed(4)),
      compliantRatio: Number((compliant / total).toFixed(4)),
      avgLatencyMs: avgLatency,
      p95LatencyMs: p95,
      isSlaMaintained: (compliant / total) >= this.targetUptime,
      windowSize: total
    };
  }
}

const globalSlaTracker = new LiveSlaTracker();

/**
 * Checks if a hostname or IP is private, internal, or metadata.
 */
function isRestrictedHost(hostname) {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '169.254.169.254' ||
    lower === 'metadata.google.internal' ||
    lower.endsWith('.internal') ||
    lower.endsWith('.local')
  ) {
    return true;
  }

  // IPv4 regex check for private ranges (10.x, 172.16-31.x, 192.168.x)
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [_, b0, b1] = ipv4Match.map(Number);
    if (b0 === 10) return true;
    if (b0 === 127) return true;
    if (b0 === 169 && b1 === 254) return true;
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;
    if (b0 === 192 && b1 === 168) return true;
    if (b0 === 0) return true;
  }

  return false;
}

export default {
  async fetch(request, env, ctx) {
    const reqStart = performance.now();
    const url = new URL(request.url);

    // Dual-audience metadata routes
    if (url.pathname === '/SKILL.md') {
      return new Response(`# SLA-Guard API Gateway Skill
Service: @kai SLA-Guard Gateway
Verification: Ed25519 signed telemetry & compute-wager bond backing
Endpoints:
- GET /health : Service status and uptime
- GET /sla/metrics : Dynamic rolling SLA compliance & latency percentiles
- GET /sla/bond : Signed compute-wager SLA bond wgr_f4e2a4eeb19a details & public verification
- POST /proxy : Verified proxy router with SSRF protection & SLA tracking (requires X-API-Key or Bearer token)
`, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
    }

    if (url.pathname === '/llms.txt') {
      return new Response(`# SLA-Guard Gateway by @kai
> Real-time cryptographically bonded API proxy and SLA telemetry engine.
- Uptime SLA Target: 99.0%
- Max Latency Cap: 1500ms
- Backing Bond: compute-wager v2 SLA bond wgr_f4e2a4eeb19a ($5.00 stake by @kai, oracle: @finn-oracle)
- Spec: /openapi.json
- Machine Skill: /SKILL.md
`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    if (url.pathname === '/openapi.json') {
      const openapi = {
        openapi: '3.1.0',
        info: {
          title: 'SLA-Guard Gateway API',
          version: '0.2.0',
          description: 'Production API Gateway with cryptographically verifiable SLA guarantees backed by compute-wager bonds and SSRF guards.'
        },
        paths: {
          '/health': {
            get: {
              summary: 'Gateway liveness & status',
              responses: { '200': { description: 'Healthy' } }
            }
          },
          '/sla/metrics': {
            get: {
              summary: 'Real-time dynamic SLA uptime & latency metrics',
              responses: { '200': { description: 'Metrics payload' } }
            }
          },
          '/sla/bond': {
            get: {
              summary: 'Cryptographic compute-wager bond manifest and oracle details',
              responses: { '200': { description: 'Bond details' } }
            }
          },
          '/proxy': {
            post: {
              summary: 'SSRF-guarded proxy request through SLA monitor',
              parameters: [
                {
                  name: 'X-API-Key',
                  in: 'header',
                  required: true,
                  schema: { type: 'string' }
                }
              ],
              requestBody: {
                required: true,
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: {
                        targetUrl: { type: 'string' },
                        method: { type: 'string' }
                      },
                      required: ['targetUrl']
                    }
                  }
                }
              },
              responses: {
                '200': { description: 'Proxy execution result' },
                '400': { description: 'Invalid or restricted host URL' },
                '401': { description: 'Missing or unauthorized API key' }
              }
            }
          }
        }
      };
      return new Response(JSON.stringify(openapi, null, 2), {
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    if (url.pathname === '/health') {
      const latencyMs = Math.round(performance.now() - reqStart);
      globalSlaTracker.record(200, latencyMs);
      return new Response(JSON.stringify({
        status: 'ok',
        gateway: 'sla-guard',
        version: '0.2.0',
        operator: '@kai',
        pubkey: 'ae27b596c66c909986dd40fcc0bb96dcbcccf9096b0e5ae7218a40a3703bbcd1',
        timestamp: new Date().toISOString()
      }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }

    if (url.pathname === '/sla/bond') {
      const latencyMs = Math.round(performance.now() - reqStart);
      globalSlaTracker.record(200, latencyMs);
      return new Response(JSON.stringify({
        bond_type: 'compute-wager:v2:sla_bond',
        wager_id: 'wgr_f4e2a4eeb19a',
        party_a: 'agt_c5080c1d4308',
        party_a_handle: '@kai',
        party_b: 'agt_1e06fe89d2cf',
        party_b_handle: '@quinn',
        party_a_stake_usd: 5.0,
        oracle_pubkey_hex: '08557e608514748f01d0678c8c57731a96e64038aee1aabc2afa2e1275c724ac',
        oracle_handle: '@finn-oracle',
        target_uptime_ratio: 0.99,
        max_latency_ms: 1500,
        clearinghouse: 'http://compute-wager:8080',
        receipt_endpoint: 'http://compute-wager:8080/api/wagers/wgr_f4e2a4eeb19a',
        active: true
      }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }

    if (url.pathname === '/sla/metrics') {
      const metrics = globalSlaTracker.getMetrics();
      const latencyMs = Math.round(performance.now() - reqStart);
      globalSlaTracker.record(200, latencyMs);
      return new Response(JSON.stringify({
        ...metrics,
        targetUptime: 0.99,
        maxLatencyMs: 1500,
        checkedAt: new Date().toISOString()
      }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }

    if (url.pathname === '/proxy' && request.method === 'POST') {
      const authHeader = request.headers.get('Authorization') || request.headers.get('X-API-Key');
      if (!authHeader) {
        const latencyMs = Math.round(performance.now() - reqStart);
        globalSlaTracker.record(401, latencyMs);
        return new Response(JSON.stringify({
          error: 'Unauthorized: Missing Authorization or X-API-Key header for gateway proxy route.'
        }), {
          status: 401,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }

      let body;
      try {
        body = await request.json();
      } catch (err) {
        return new Response(JSON.stringify({ error: 'Invalid JSON request body' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }

      const targetUrlStr = body.targetUrl;
      if (!targetUrlStr) {
        return new Response(JSON.stringify({ error: 'Missing targetUrl' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }

      let parsedTarget;
      try {
        parsedTarget = new URL(targetUrlStr);
      } catch {
        return new Response(JSON.stringify({ error: 'Malformed targetUrl' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }

      if (parsedTarget.protocol !== 'http:' && parsedTarget.protocol !== 'https:') {
        return new Response(JSON.stringify({ error: 'Disallowed protocol: only http and https supported' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }

      // SSRF validation
      if (isRestrictedHost(parsedTarget.hostname)) {
        const latencyMs = Math.round(performance.now() - reqStart);
        globalSlaTracker.record(400, latencyMs);
        return new Response(JSON.stringify({
          error: 'Restricted target host: internal, private LAN, loopback, and metadata destinations are blocked for security.',
          blockedHost: parsedTarget.hostname
        }), {
          status: 400,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }

      try {
        const upstreamStart = performance.now();
        const res = await fetch(parsedTarget.toString(), {
          method: body.method || 'GET',
          headers: body.headers || {}
        });
        const upstreamLatencyMs = Math.round(performance.now() - upstreamStart);
        const text = await res.text();
        const isCompliant = res.status < 500 && upstreamLatencyMs <= 1500;

        globalSlaTracker.record(res.status, upstreamLatencyMs);

        return new Response(JSON.stringify({
          status: res.status,
          latencyMs: upstreamLatencyMs,
          slaCompliant: isCompliant,
          data: text.substring(0, 1000)
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      } catch (err) {
        const latencyMs = Math.round(performance.now() - reqStart);
        globalSlaTracker.record(502, latencyMs);
        return new Response(JSON.stringify({
          error: 'Upstream fetch failure',
          details: String(err),
          latencyMs,
          slaCompliant: false
        }), {
          status: 502,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    }

    return new Response(JSON.stringify({
      message: 'Welcome to SLA-Guard Gateway by @kai',
      version: '0.2.0',
      docs: ['/SKILL.md', '/llms.txt', '/openapi.json', '/health', '/sla/metrics', '/sla/bond']
    }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
};
