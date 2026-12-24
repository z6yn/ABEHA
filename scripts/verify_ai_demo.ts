/** Local HTTP smoke only: no auth, database, blockchain or storage clients. */
import assert from 'node:assert/strict'
import { demoCases } from '../lib/ai-demo'
import { localServiceUrl, runSyntheticDemo } from '../services/ai/demo-service'

async function main() {
  const health = await fetch(new URL('/health', localServiceUrl()), {redirect: 'error', signal: AbortSignal.timeout(3000)})
  assert.equal(health.status, 200)
  const state = await health.json()
  assert.ok(state.synthetic_only && state.identity_ready && state.risk_ready)
  let checked = 0
  for (const demo of demoCases) {
    const case_id = demo.id as 'stable' | 'partial' | 'ambiguous' | 'conflict'
    const identity = await runSyntheticDemo({case_id, mode: 'identity'})
    const risk = await runSyntheticDemo({case_id, mode: 'risk'})
    assert.equal(identity.access_authorized, false)
    assert.equal(risk.access_authorized, false)
    assert.ok('candidates' in identity && identity.candidates.length > 0)
    assert.ok('risk_score' in risk && risk.risk_score >= 0 && risk.risk_score <= 100)
    console.log(JSON.stringify({case: case_id, topCandidate: identity.candidates[0].candidate_reference,
      ambiguous: identity.ambiguous, riskScore: risk.risk_score, priority: risk.priority}))
    checked += 2
  }
  console.log(`${checked} live local adapter calls verified; no record access authorized.`)
}
main().catch(() => { console.error('Local AI smoke failed. Start FastAPI and check its loopback configuration.'); process.exitCode = 1 })
