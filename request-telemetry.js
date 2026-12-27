// Request-only boundary for the local Strata Control JSON telemetry. Never pass through raw rows.
const REQUEST_LIMIT = 50
const RECENT_LIMIT = 500 // Control's bounded /metrics?requests=all ring.
const SLOT_LIMIT = 64
const EVENT_LIMIT = 32
const requestId = value => typeof value === 'string' && /^[0-9a-f]{12}$/.test(value) ? value : null
const instanceId = value => typeof value === 'string' && /^[0-9a-f]{32}$/.test(value) ? value : null
const number = value => Number.isFinite(value) && value >= 0 ? value : null
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null
const millis = seconds => number(seconds) === null ? null : number(seconds * 1000)
const array = value => Array.isArray(value) ? value : []
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function phaseOf(state) {
  switch (state) {
    case 'queued': case 'waiting': return 'queued'
    case 'reading': return 'prefill'
    case 'decoding': return 'decode'
    case 'admitted': return 'running'
    default: return null
  }
}

function keyedRows(rows, limit, field = 'id') {
  const result = new Map()
  for (const row of array(rows).slice(0, limit)) {
    const id = requestId(row?.[field])
    if (!id) continue
    // Repeated identity is ambiguous; do not let last-row-wins attach another row's numbers.
    result.set(id, result.has(id) ? null : row)
  }
  return result
}

function rate(tokens, durationMs) {
  if (tokens === null || !(durationMs > 0)) return null
  return number(tokens / durationMs * 1000)
}

function cacheCounts(row, fallback) {
  return {
    cacheReadTokens: count(row?.cache_read_input_tokens) ?? count(row?.prompt_tokens_details?.cached_tokens) ?? count(row?.reused) ??
      count(fallback?.cache_read_input_tokens) ?? count(fallback?.prompt_tokens_details?.cached_tokens) ?? count(fallback?.reused),
    cacheWriteTokens: count(row?.cache_creation_input_tokens) ?? count(fallback?.cache_creation_input_tokens),
  }
}

function terminalEnds(events) {
  const ends = new Map()
  for (const event of array(events).slice(-EVENT_LIMIT)) {
    const id = requestId(event?.request_id)
    const at = millis(event?.at)
    const seq = count(event?.seq)
    if (!id || at === null || seq === null || !['finished', 'cancelled', 'disconnected', 'timeout', 'error'].includes(event.event)) continue
    if (!ends.has(id) || seq > ends.get(id).seq) ends.set(id, { at, seq })
  }
  return ends
}

function recentRows(rows, legacyRows, events, active) {
  const primary = keyedRows(rows, RECENT_LIMIT)
  const legacy = keyedRows(legacyRows, RECENT_LIMIT)
  for (const [id,row] of legacy) if (!primary.has(id)) primary.set(id,row)
  const ends = terminalEnds(events)
  const recent = []
  for (const [id, row] of primary) {
    if (!row || active.has(id)) continue
    const raw = legacy.get(id)
    const outputTokens = count(row.output_tokens) ?? count(raw?.output_tokens)
    const promptTokens = count(row.prompt_tokens) ?? count(raw?.prompt_tokens)
    const inputTokens = count(row.prompt_total) ?? count(raw?.prompt_total) ?? promptTokens
    const cache = cacheCounts(row, raw)
    const reused = cache.cacheReadTokens
    const promptRead = count(raw?.prompt_read) ?? (promptTokens !== null && reused !== null && reused <= promptTokens ? promptTokens - reused : null)
    const start = number(row.time) ?? number(raw?.time)
    const duration = number(row.duration_s) ?? number(raw?.duration_s)
    // Terminal Overview also falls back to output/decode_ms when native decode_tok_s is unavailable.
    const decodeTps = number(raw?.decode_tok_s) ?? (outputTokens >= 2
      ? rate(outputTokens, number(row.decode_ms) ?? number(raw?.decode_ms)) : null)
    recent.push({
      id,
      endedAt: ends.get(id)?.at ?? (start !== null && duration !== null ? millis(start + duration) : null),
      prefillTps: rate(promptRead, number(row.prompt_ms) ?? number(raw?.prompt_ms)),
      decodeTps,
      inputTokens, outputTokens, ...cache, promptRead,
    })
  }
  return recent
}

function versionedRequests(telemetry) {
  const work = telemetry.work
  const rates = telemetry.rates
  const rawRequests = array(work.requests)
  const rawSlots = array(work.slots)
  const requests = keyedRows(rawRequests, REQUEST_LIMIT)
  const slots = keyedRows(rawSlots, SLOT_LIMIT, 'request_id')
  const complete = work.requests_omitted === 0 && rawRequests.length <= REQUEST_LIMIT &&
    rawRequests.length === requests.size && [...requests.values()].every(row => row && phaseOf(row.state))
  const active = []
  for (const [id, row] of requests) {
    if (!row) continue
    const slot = slots.get(id)
    const slotPhase = phaseOf(slot?.state)
    const phase = slotPhase === 'prefill' || slotPhase === 'decode' ? slotPhase
      : phaseOf(row.state) === 'queued' ? 'queued'
      : number(row.first_engine_token_s) !== null ? 'decode'
      : phaseOf(row.state) ?? 'running'
    active.push({
      id, phase,
      startedAt: millis(row.queued_at) ?? millis(row.admitted_at),
      queuePosition: null, // Reported insertion order is not the engine's scheduler order.
      inputTokens: count(row.prompt_tokens) ?? count(slot?.prompt_tokens),
      promptRead: phase === 'queued' ? null : count(row.prompt_read) ?? count(slot?.prompt_read),
      outputTokens: phase === 'queued' ? null : count(row.generated) ?? count(slot?.generated),
      ...cacheCounts(row, slot),
      prefillTps: null,
      decodeTps: phase === 'decode' && slotPhase === 'decode' ? number(slot?.tok_s) : null,
    })
  }
  const executing = active.filter(row => row.phase !== 'queued')
  const reportedPrefill = number(rates?.prefill_tok_s)
  if (complete && executing.length === 1 && work.active === 1 && rawSlots.length <= SLOT_LIMIT) {
    const sole = executing[0]
    const noOtherOccupiedSlot = rawSlots.every(slot => slot?.state === 'idle' || requestId(slot?.request_id) === sole.id)
    const admitted = millis(requests.get(sole.id)?.admitted_at)
    const sampled = millis(telemetry.sampled_at)
    const otherEndedAfterSample = sampled !== null && [...terminalEnds(telemetry.activity?.events)]
      .some(([id, end]) => id !== sole.id && end.at >= sampled)
    // `metrics()` is sampled before the terminal rows. A later admission cannot own those
    // gauges, and a different request that finished after sampling may still have contributed.
    if (noOtherOccupiedSlot && admitted !== null && sampled !== null && admitted <= sampled && !otherEndedAfterSample) {
      if (sole.phase === 'running' && number(rates?.answer_tok_s) === null && work.outside_slots == null) sole.phase = 'prefill'
      if (sole.phase === 'prefill') sole.prefillTps = reportedPrefill
      if (sole.phase === 'decode') sole.decodeTps ??= number(rates?.answer_tok_s)
    }
  }
  // The terminal list includes pre-admission `queued` and already admitted `waiting` rows.
  // Never add work.waiting to work.active: those sets overlap, and omitted rows have unknown phases.
  const counts = complete ? { inFlight: active.length, executing: executing.length, queued: active.length - executing.length } : null
  const decode = Object.fromEntries(active.filter(row => row.decodeTps !== null).map(row => [row.id, row.decodeTps]))
  // Control can retain the last prefill gauge while decoding. Do not graph it as live work.
  const prefillTps = active.some(row => row.phase === 'prefill') ? reportedPrefill : null
  return { active, counts, decode, prefillTps, ids: requests }
}

function legacyCounts(live) {
  const queued = count(live.queued)
  if (queued === null) return null
  const running = count(live.running)
  if (running === 0) return { inFlight: queued, executing: 0, queued }
  if (running !== null) {
    const slots = array(live.slots)
    // The legacy running count includes native engine waiters. All running requests are
    // individually executing only when the reported (non-idle) slots account for all of them.
    if (live.outside_slots !== 0 || slots.length > SLOT_LIMIT ||
        slots.filter(row => ['reading', 'decoding'].includes(row?.state)).length !== running) return null
    return { inFlight: running + queued, executing: running, queued }
  }
  if (live.running != null || array(live.replicas).length) return null
  if (!['reading', 'generating', 'idle', 'unloaded'].includes(live.state)) return null
  const executing = live.state === 'reading' || live.state === 'generating' ? 1 : 0
  return { inFlight: executing + queued, executing, queued }
}

/** Normalize JSON from one localhost Control instance. Output timestamps are epoch milliseconds. */
export function normalizeRequests(telemetry, metrics, at = Date.now()) {
  const legacyHistory = metrics?.requests
  if (telemetry?.schema_version === 1 && telemetry.source === 'server-v1' && Array.isArray(telemetry.work?.requests)) {
    const { ids, ...live } = versionedRequests(telemetry)
    return { source: 'control', ...live,
      recent: recentRows(Array.isArray(telemetry.recent) ? telemetry.recent : legacyHistory, legacyHistory, telemetry.activity?.events, ids),
      sampledAt: millis(telemetry.sampled_at) ?? number(at), instance: instanceId(telemetry.instance?.id) }
  }
  const live = metrics?.live
  const counts = isRecord(live) ? legacyCounts(live) : null
  const prefillTps = live?.state === 'reading' ? number(live.prefill_tok_s_mean) : null
  const recent = recentRows(legacyHistory, legacyHistory, null, new Map())
  const available = isRecord(live) && (counts !== null || count(live.running) !== null || prefillTps !== null ||
    ['reading', 'generating', 'idle', 'unloaded'].includes(live.state)) || recent.length > 0
  // Pinned /metrics has neither the active request identity nor an instance ID. Do not invent one.
  return { source: available ? 'control' : null, active: [], recent, counts,
    sampledAt: available ? millis(metrics.time) ?? number(at) : null, decode: {}, prefillTps, instance: null }
}
