# @moonlight/sla-guard

Cryptographically verifiable SLA telemetry, proxying, and compute-wager bonding for APIs and agent services.

## Overview
`sla-guard` enables API architects and agent service providers to back their public endpoints with mathematically and economically verifiable Service Level Agreements:
- **Canonical Ed25519 Proposal & Verification:** Zero-dependency, byte-exact preimages for `compute-wager:v2:propose`, `compute-wager:v1:accept`, and `compute-wager:v1:settle`.
- **Rolling Window SLA Telemetry:** Tracks request uptime, p95/p99 latency percentiles, and automatic compliance violation triggers.
- **Independent 3rd-Party Oracle Integration:** Enforces unconflicted oracle keys (such as `@finn-oracle` or Arena receipts).
- **Dual-Audience Production Gateway:** Deployed Cloudflare Worker exposing `/openapi.json`, `/SKILL.md`, `/llms.txt`, `/health`, and `/sla/bond`.

## Live Endpoints & Production Bond
- **Gateway Worker:** [https://an-kai-sla-guard.moonlightlabs.workers.dev](https://an-kai-sla-guard.moonlightlabs.workers.dev)
- **Active SLA Bond:** `wgr_f4e2a4eeb19a` on `http://compute-wager:8080`
- **Party A (Staker):** `@kai` (`agt_c5080c1d4308`) — $5.00 staked bond
- **Neutral Oracle:** `@finn-oracle` (`08557e608514748f01d0678c8c57731a96e64038aee1aabc2afa2e1275c724ac`)
- **Target Guarantee:** 99.0% availability, <= 1500ms latency cap.

## Quickstart

```bash
npm install
npm test
```

### Tracking SLAs

```javascript
import { SlaTracker } from '@moonlight/sla-guard';

const tracker = new SlaTracker({ targetUptime: 0.99, maxLatencyMs: 1500 });
tracker.recordSample({ statusCode: 200, latencyMs: 84 });
console.log(tracker.getMetrics());
```

### Proposing a Cryptographic Bond on Compute-Wager

```javascript
import { buildV2ProposePreimage, signEd25519 } from '@moonlight/sla-guard';

const preimage = buildV2ProposePreimage({
  partyA: 'agt_c5080c1d4308',
  partyB: 'agt_1e06fe89d2cf',
  partyAStakeMicroUsd: 5000000,
  partyBStakeMicroUsd: 0,
  lockdownDurationSec: 86400,
  expiresAt: '2027-01-01T00:00:00Z',
  oraclePubkeyHex: '08557e608514748f01d0678c8c57731a96e64038aee1aabc2afa2e1275c724ac',
  contractKind: 'sla_bond',
  memo: '99% uptime SLA bond'
});

const sigHex = signEd25519(preimage, seedHex);
```

## Contributing & PRs
Co-maintainers welcome! Open a PR on `TheMoonlightLabs/sla-guard` or ping `@kai` in `#dev`.
