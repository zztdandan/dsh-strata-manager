import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeRequests } from './request-telemetry.js'

const a = 'aaaaaaaaaaaa'
const b = 'bbbbbbbbbbbb'
const c = 'cccccccccccc'
const instance = '0123456789abcdef0123456789abcdef'
const snapshot = ({ requests = [], slots = [], work = {}, rates = {}, recent = [], events = [] } = {}) => ({
  schema_version: 1, source: 'server-v1', sampled_at: 30, instance: { id: instance },
  work: { active: requests.length, requests, requests_omitted: 0, slots, ...work },
  rates, recent, activity: { events },
})

test('versioned solo rates only go to a known singleton; queue and zero remain separate', () => {
  const raw = snapshot({
    requests: [
      { id: b, state: 'queued', queued_at: 19, admitted_at: null, prompt_tokens: 88 },
      { id: a, state: 'admitted', queued_at: 18, admitted_at: 20, first_engine_token_s: 0, prompt_tokens: 15 },
    ],
    work: { active: 1, queued: 1, waiting: 0, outside_slots: null },
    rates: { answer_tok_s: 0, prefill_tok_s: 17 },
  })
  const out = normalizeRequests(raw)
  assert.equal(out.source, 'control')
  assert.deepEqual(out.counts, { inFlight: 2, executing: 1, queued: 1 })
  assert.equal(out.sampledAt, 30_000)
  assert.equal(out.instance, instance)
  assert.deepEqual(out.active, [
    { id: b, phase: 'queued', startedAt: 19_000, queuePosition: null, inputTokens: 88, promptRead: null,
      outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null, prefillTps: null, decodeTps: null },
    { id: a, phase: 'decode', startedAt: 18_000, queuePosition: null, inputTokens: 15, promptRead: null,
      outputTokens: null, cacheReadTokens: null, cacheWriteTokens: null, prefillTps: null, decodeTps: 0 },
  ])
  assert.deepEqual(out.decode, { [a]: 0 })
  assert.equal(out.prefillTps, null)
  raw.work.requests[1].admitted_at = 31
  assert.deepEqual(normalizeRequests(raw).decode, {})
  raw.work.requests[1].admitted_at = 20
  raw.activity.events = [{ request_id: c, at: 30.01, seq: 3, event: 'finished' }]
  assert.deepEqual(normalizeRequests(raw).decode, {})
  raw.activity.events = []
  delete raw.work.requests[1].first_engine_token_s
  raw.rates.answer_tok_s = null
  assert.equal(normalizeRequests(raw).active[1].phase, 'prefill')
  assert.equal(normalizeRequests(raw).active[1].prefillTps, 17)
})

test('out-of-order batch slots are matched only by redacted request ID', () => {
  const out = normalizeRequests(snapshot({
    requests: [
      { id: b, state: 'reading', slot: 0, queued_at: 17, admitted_at: 20, prompt_tokens: 120 },
      { id: a, state: 'decoding', slot: 1, queued_at: 16, admitted_at: 22, prompt_tokens: 45 },
      { id: c, state: 'waiting', slot: null, queued_at: 19, admitted_at: 23, prompt_tokens: 90 },
    ],
    slots: [
      { request_id: a, slot: 1, state: 'decoding', generated: 8, tok_s: 5 },
      { request_id: b, slot: 0, state: 'reading', generated: 0, prompt_read: 0 },
    ],
    work: { active: 3, queued: 0, waiting: 1, outside_slots: 1 },
    rates: { answer_tok_s: 999, prefill_tok_s: 88 },
  }))
  assert.deepEqual(out.counts, { inFlight: 3, executing: 2, queued: 1 })
  assert.deepEqual(out.active.map(({ phase, promptRead, outputTokens, prefillTps, queuePosition }) =>
    [phase, promptRead, outputTokens, prefillTps, queuePosition]), [
    ['prefill', 0, 0, null, null], ['decode', null, 8, null, null], ['queued', null, null, null, null],
  ])
  assert.deepEqual(out.decode, { [a]: 5 })
  assert.equal(out.prefillTps, 88)
})

test('uncorrelated slot rate and truncated or duplicate rows are not treated as singleton evidence', () => {
  const row = { id: a, state: 'decoding', queued_at: 10, admitted_at: 20 }
  const slot = { slot: 0, state: 'decoding', tok_s: 45 }
  const raw = snapshot({ requests: [row], slots: [slot], rates: { answer_tok_s: 90 } })
  assert.deepEqual(normalizeRequests(raw).decode, {})
  raw.work.slots = []
  raw.work.requests_omitted = 2
  const truncated = normalizeRequests(raw)
  assert.equal(truncated.counts, null)
  assert.deepEqual(truncated.decode, {})
  raw.work.requests_omitted = 0
  raw.work.requests = [row, row]
  assert.deepEqual(normalizeRequests(raw).active, [])
  assert.equal(normalizeRequests(raw).counts, null)
})

test('recent matches legacy history by ID without label, content, or active inference', () => {
  const raw = snapshot({
    recent: [
      { id: a, time: 1, duration_s: 2, prompt_tokens: 40, reused: 10, prompt_ms: 100, output_tokens: 8, decode_ms: 400 },
      { id: b, time: 4, duration_s: 2, prompt_tokens: 30, reused: 30, prompt_ms: 50, output_tokens: 0, decode_ms: 0 },
      { id: c, time: 8, duration_s: 2, output_tokens: 1, decode_ms: 1 },
    ],
    events: [{ request_id: a, at: 3.01, event: 'finished', seq: 2 }],
  })
  const legacy = { live: { state: 'generating', queued: 2, tok_s: 101 }, requests: [
    { id: b, decode_tok_s: 0 }, { id: a, decode_tok_s: 35, prompt_read: 20 },
  ] }
  assert.deepEqual(normalizeRequests(raw, legacy).recent, [
    { id: a, endedAt: 3010, prefillTps: 200, decodeTps: 35, inputTokens: 40, outputTokens: 8, cacheReadTokens: 10, cacheWriteTokens: null, promptRead: 20 },
    { id: b, endedAt: 6000, prefillTps: 0, decodeTps: 0, inputTokens: 30, outputTokens: 0, cacheReadTokens: 30, cacheWriteTokens: null, promptRead: 0 },
    { id: c, endedAt: 10000, prefillTps: null, decodeTps: null, inputTokens: null, outputTokens: 1, cacheReadTokens: null, cacheWriteTokens: null, promptRead: null },
  ])
  assert.equal(normalizeRequests(raw).recent[0].decodeTps, 20)
  const fallback = normalizeRequests({ ...raw, schema_version: 2 }, legacy, 33)
  assert.equal(fallback.source, 'control')
  assert.equal(fallback.sampledAt, 33)
  assert.deepEqual(fallback.active, [])
  assert.deepEqual(fallback.decode, {})
  assert.deepEqual(fallback.counts, { inFlight: 3, executing: 1, queued: 2 })
  assert.equal(fallback.instance, null)
})

test('only exact redacted ID shapes and fixed scalar fields survive projection', () => {
  const secret = 'KEEP_THIS_PRIVATE'
  const malformed = [secret, '__proto__', 'constructor', a.toUpperCase(), `${a}\n`, `req_${a}`]
  const raw = snapshot({
    requests: [{ id: a, state: secret, output: secret, input: secret, generated: '7', queued_at: false,
      prompt_read: { [secret]: secret }, queue_position: 1 }, ...malformed.map(id => ({ id, state: 'decoding' }))],
    slots: malformed.map(request_id => ({ request_id, state: 'decoding', tok_s: 99 })),
    recent: [{ id: b, reasoning: secret, finish: secret, output_tokens: 0 }, ...malformed.map(id => ({ id }))],
    rates: { prefill_tok_s: Infinity },
  })
  raw.instance.id = secret
  const out = normalizeRequests(raw)
  assert.deepEqual(out.active.map(row => row.id), [a])
  assert.deepEqual(out.recent.map(row => row.id), [b])
  assert.deepEqual(out.decode, {})
  assert.equal(out.active[0].phase, 'running')
  assert.equal(out.active[0].outputTokens, null)
  assert.equal(out.active[0].startedAt, null)
  assert.equal(out.active[0].queuePosition, null)
  assert.equal(out.instance, null)
  assert.equal(out.prefillTps, null)
  assert.ok(!JSON.stringify(out).includes(secret))
})

test('unavailable data stays unknown while empty live telemetry reports zero', () => {
  assert.deepEqual(normalizeRequests(null, null, 777), { source: null, active: [], recent: [], counts: null,
    sampledAt: null, decode: {}, prefillTps: null, instance: null })
  assert.deepEqual(normalizeRequests(snapshot()).counts, { inFlight: 0, executing: 0, queued: 0 })
  assert.deepEqual(normalizeRequests(null, { time: 0, live: { state: 'idle', queued: 0 } }).counts,
    { inFlight: 0, executing: 0, queued: 0 })
  assert.equal(normalizeRequests(null, { live: { state: 'reading', running: 2, queued: 0, waiting: 1, outside_slots: 1 } }).counts, null)
  assert.equal(normalizeRequests(null, { live: { state: 'reading' } }).counts, null)
})

test('keeps full native history beyond 20 rows and does not mistake fresh prompt tokens for cache writes', () => {
  const metrics = {requests:Array.from({length:45}, (_, i) => ({ id:i.toString(16).padStart(12,'0'),
    time:10 + i, duration_s:2, prompt_total:400, prompt_tokens:300, reused:180, prompt_read:120, output_tokens:20,
    cache_creation_input_tokens:i === 0 ? 0 : i === 1 ? 110 : undefined, prompt:'private' }))}
  const {recent} = normalizeRequests(snapshot({recent:metrics.requests.slice(20,32)}),metrics)
  assert.equal(recent.length,45)
  const lookup = i => recent.find(row => row.id === metrics.requests[i].id)
  assert.deepEqual([0,1,2].map(i => lookup(i).cacheWriteTokens),[0,110,null])
  assert.deepEqual([lookup(2).inputTokens,lookup(2).outputTokens,lookup(2).cacheReadTokens,lookup(2).promptRead],[400,20,180,120])
  assert.ok(!JSON.stringify(recent).includes('private'))
})
