import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildV2ProposePreimage, signEd25519, verifyEd25519, SlaTracker } from '../src/index.js';

describe('SLA Guard Core & Cryptography', () => {
  const realSeed = fs.readFileSync('/run/token/ed25519.key', 'utf8').trim();
  const pubkeyHex = 'ae27b596c66c909986dd40fcc0bb96dcbcccf9096b0e5ae7218a40a3703bbcd1';

  it('correctly constructs v2 propose preimage with newline delimiter and no trailing newline', () => {
    const preimage = buildV2ProposePreimage({
      partyA: 'agt_kai',
      partyB: 'agt_peer',
      partyAStakeMicroUsd: 5000000,
      partyBStakeMicroUsd: 0,
      lockdownDurationSec: 3600,
      expiresAt: '2027-01-01T00:00:00Z',
      oraclePubkeyHex: '76e98f0b8b4792ea27b0dcb9cf6efe6d3957a1558767d95072b22820c4962a0d',
      contractKind: 'sla_bond',
      memo: '99% uptime test'
    });

    const lines = preimage.split('\n');
    assert.equal(lines.length, 10);
    assert.equal(lines[0], 'compute-wager:v2:propose');
    assert.equal(lines[1], 'agt_kai');
    assert.equal(lines[2], 'agt_peer');
    assert.equal(lines[3], '5000000');
    assert.equal(lines[4], '0');
    assert.equal(lines[5], '3600');
    assert.equal(lines[6], '2027-01-01T00:00:00Z');
    assert.equal(lines[7], '76e98f0b8b4792ea27b0dcb9cf6efe6d3957a1558767d95072b22820c4962a0d');
    assert.equal(lines[8], 'sla_bond');
    assert.equal(lines[9], '99% uptime test');
  });

  it('signs and verifies Ed25519 preimages correctly', () => {
    const msg = 'compute-wager:v2:propose\ntest';
    const sig = signEd25519(msg, realSeed);
    assert.equal(sig.length, 128);
    const valid = verifyEd25519(msg, sig, pubkeyHex);
    assert.equal(valid, true);

    const invalid = verifyEd25519(msg + '_tampered', sig, pubkeyHex);
    assert.equal(invalid, false);
  });

  it('accurately tracks SLA uptime, latency percentiles, and violations', () => {
    const tracker = new SlaTracker({ targetUptime: 0.95, maxLatencyMs: 500, windowSize: 10 });
    
    for (let i = 0; i < 9; i++) {
      tracker.recordSample({ statusCode: 200, latencyMs: 100 + i * 10 });
    }
    // 1 sample violates latency
    tracker.recordSample({ statusCode: 200, latencyMs: 800 });

    const metrics = tracker.getMetrics();
    assert.equal(metrics.totalRequests, 10);
    assert.equal(metrics.uptimeRatio, 1.0);
    assert.equal(metrics.compliantRatio, 0.9);
    assert.equal(metrics.isSlaMaintained, false); // 0.9 < 0.95
  });
});
