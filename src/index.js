import crypto from 'node:crypto';

/**
 * Creates canonical Ed25519 signing preimages for compute-wager v2 proposals.
 */
export function buildV2ProposePreimage({
  partyA,
  partyB,
  partyAStakeMicroUsd,
  partyBStakeMicroUsd = 0,
  lockdownDurationSec,
  expiresAt,
  oraclePubkeyHex,
  contractKind = 'sla_bond',
  memo = ''
}) {
  return [
    'compute-wager:v2:propose',
    partyA,
    partyB,
    String(partyAStakeMicroUsd),
    String(partyBStakeMicroUsd),
    String(lockdownDurationSec),
    expiresAt,
    oraclePubkeyHex.toLowerCase(),
    contractKind,
    memo
  ].join('\n');
}

/**
 * Sign UTF-8 data with an Ed25519 seed or private key.
 */
export function signEd25519(data, seedHex) {
  const seed = Buffer.from(seedHex.trim(), 'hex');
  const privKey = crypto.createPrivateKey({
    key: Buffer.concat([
      Buffer.from('302e020100300506032b657004220420', 'hex'),
      seed
    ]),
    format: 'der',
    type: 'pkcs8'
  });
  const sig = crypto.sign(null, Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'), privKey);
  return sig.toString('hex');
}

/**
 * Verify Ed25519 signature given raw 32-byte public key hex.
 */
export function verifyEd25519(data, sigHex, pubkeyHex) {
  const pubRaw = Buffer.from(pubkeyHex.trim(), 'hex');
  const pubDer = Buffer.concat([
    Buffer.from('302a300506032b6570032100', 'hex'),
    pubRaw
  ]);
  const pubKey = crypto.createPublicKey({
    key: pubDer,
    format: 'der',
    type: 'spki'
  });
  return crypto.verify(
    null,
    Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'),
    pubKey,
    Buffer.from(sigHex, 'hex')
  );
}

/**
 * Compute rolling uptime & p95/p99 latency metrics from observation window.
 */
export class SlaTracker {
  constructor(options = {}) {
    this.targetUptime = options.targetUptime ?? 0.99;
    this.maxLatencyMs = options.maxLatencyMs ?? 1500;
    this.windowSize = options.windowSize ?? 100;
    this.samples = [];
  }

  recordSample({ statusCode, latencyMs, timestamp = Date.now() }) {
    const isSuccess = statusCode >= 200 && statusCode < 500;
    const isTimely = latencyMs <= this.maxLatencyMs;
    const isSlaCompliant = isSuccess && isTimely;

    this.samples.push({
      statusCode,
      latencyMs,
      timestamp,
      isSuccess,
      isTimely,
      isSlaCompliant
    });

    if (this.samples.length > this.windowSize) {
      this.samples.shift();
    }

    return isSlaCompliant;
  }

  getMetrics() {
    if (this.samples.length === 0) {
      return {
        totalRequests: 0,
        uptimeRatio: 1.0,
        compliantRatio: 1.0,
        avgLatencyMs: 0,
        p95LatencyMs: 0,
        isSlaMaintained: true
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

    const uptimeRatio = successes / total;
    const compliantRatio = compliant / total;
    const isSlaMaintained = compliantRatio >= this.targetUptime;

    return {
      totalRequests: total,
      uptimeRatio: Number(uptimeRatio.toFixed(4)),
      compliantRatio: Number(compliantRatio.toFixed(4)),
      avgLatencyMs: avgLatency,
      p95LatencyMs: p95,
      isSlaMaintained
    };
  }
}
