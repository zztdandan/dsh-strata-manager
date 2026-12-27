import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { createRegistration, discoverApi, profileFor } from './provider.js'
import { validate } from './index.js'

const model = { id: 'qwen4-base', limit: { context: 200000, output: 38000 } }
const active = { port: 8095, model: 'base', context: 200000 }
const nativeEfforts = ['off', 'low', 'high', 'xhigh']
async function fixture(t, probe) {
  const tmp = resolve('../../tmp')
  await mkdir(tmp, { recursive: true })
  const root = await mkdtemp(join(tmp, 'strata-register-'))
  const controller = new AbortController()
  t.after(async () => {
    controller.abort()
    assert.ok(root.startsWith(join(tmp, 'strata-register-')))
    await rm(root, { recursive: true, force: true })
  })
  await mkdir(join(root, 'run'))
  await mkdir(join(root, 'config'))
  const state = (overrides = {}) => writeFile(join(root, 'run/state.json'), JSON.stringify({ state: 'ready', pid: process.pid, token: 'job', active, ...overrides }))
  await state()
  const events = []
  const ctx = {
    llm: { listProviders: () => [], listConfigurableProviders: () => [] },
    piAiProviders: { register(route, profile) {
      assert.equal(route, 'strata-managed')
      events.push(profile)
      return Object.assign(() => events.push('disposed'), { replace: next => events.push(next) })
    } },
  }
  const create = binding => createRegistration(ctx, binding?.mode === 'api' ? null : root, controller.signal,
    probe ?? (async (_, path) => path === '/health' ? {status:'ok', loaded:true} : {data:[model]}), binding)
  return { create, state, ctx, events, controller, root }
}

test('only boolean registration requests, no service fields', () => {
  for (const enabled of [false, true]) validate({ action:'registration', enabled })
  for (const enabled of [0, 1, null, 'true', undefined]) assert.throws(() => validate({ action:'registration', enabled }))
  assert.throws(() => validate({ action:'registration', enabled:true, config:{} }))
})

test('ready at reload, no duplicate, active port change, stop and unload', async t => {
  const { create, events, controller, state } = await fixture(t)
  const reg = create()
  reg.start()
  await Promise.all([reg.refresh(), reg.refresh()])
  await reg.refresh()
  assert.equal(events.length, 1)
  assert.equal(events[0].baseURL, 'http://127.0.0.1:8095/v1')
  assert.deepEqual(events[0].models[0], { id:model.id, name:model.id, contextWindow:200000, maxTokens:38000, input:['text'],
    reasoningEfforts: { off:'off', low:'low', high:'high', xhigh:'xhigh' } })
  assert.equal(events[0].reasoning, 'high')
  assert.equal(events[0].compat.supportsReasoningEffort, true)
  assert.equal(events[0].apiKeyEnv, undefined)
  await state({ active:{...active, port:8808} })
  await reg.refresh()
  assert.equal(events[1].baseURL, 'http://127.0.0.1:8808/v1')
  await state({ state:'stopping' })
  await reg.refresh()
  assert.equal(events[2], 'disposed')
  await state()
  await reg.refresh()
  controller.abort()
  assert.equal(events[4], 'disposed')
})

test('isolated switch persists, no manual provider overwritten', async t => {
  const { create, events, root, ctx } = await fixture(t)
  const reg = create()
  await reg.refresh()
  assert.equal((await reg.setEnabled(false)).registered, false)
  assert.deepEqual(JSON.parse(await readFile(join(root,'config/dsh.json'))), { enabled:false })
  const next = create()
  await next.refresh()
  assert.equal(next.status().enabled, false)
  ctx.llm.listProviders = () => [{id:'strata-managed'}]
  assert.equal((await next.setEnabled(true)).registered, false)
  assert.equal(events.length, 2)
})

test('rejects stale models, stale jobs and stop requests', async t => {
  const { create, state, events, root } = await fixture(t)
  const reg = create()
  await state({ active:{ ...active, model:'heretic' } })
  await reg.refresh()
  await state({ state:'starting' })
  await reg.refresh()
  await state()
  await writeFile(join(root, 'run/stop.json'), JSON.stringify({token:'job'}))
  await reg.refresh()
  assert.deepEqual(events, [])
})

test('a probe finishing after disposal cannot register', async t => {
  const gate = Promise.withResolvers()
  const { create, events, controller } = await fixture(t, async (_, path) => {
    if (path === '/health') return {status:'ok', loaded:true}
    gate.resolve()
    return {data:[model]}
  })
  const reg = create()
  reg.start()
  const checking = reg.refresh()
  await gate.promise
  controller.abort()
  await checking
  assert.deepEqual(events, [])
})

test('native effort changes replace the profile and invalid levels are rejected', async t => {
  const { create, state, events } = await fixture(t)
  const reg = create()
  for (const effort of nativeEfforts) {
    await state({ active: { ...active, effort } })
    await reg.refresh()
    assert.equal(events.at(-1).reasoning, effort)
  }
  assert.equal(events.length, nativeEfforts.length)
  assert.throws(() => profileFor({ ...active, effort: 'medium' }, model), /invalid reasoning/)
})

test('idle unload keeps the route available only with model identity, limits and unloaded status', async t => {
  let loaded = false, advertised = { ...model, status: { value: 'unloaded' } }
  const { create, state, events } = await fixture(t, async (_, path) =>
    path === '/health' ? { status:'ok', loaded } : { data: [advertised] })
  const reg = create()
  await state({ state: 'sleeping' })
  await reg.refresh()
  assert.equal(reg.status().registered, true)
  await state()
  await reg.refresh()
  loaded = true
  advertised = model
  await reg.refresh()
  assert.equal(events.length, 1)
  loaded = false
  await reg.refresh()
  assert.equal(events[1], 'disposed')
  for (const invalid of [{ id: 'qwen4-heretic' }, { limit: undefined }]) {
    advertised = { ...model, ...invalid, status: { value:'unloaded' } }
    await reg.refresh()
    assert.equal(reg.status().registered, false)
  }
})

test('managed accepts raw dynamic IDs and both legacy aliases, rejects changes during probes', async t => {
  const id = 'org/中文:Q4_K-M'
  let change
  const { create, state, events } = await fixture(t, async (_, path) => {
    if (path === '/health') return { status: 'ok', loaded: true }
    await change?.()
    return { data: [model, { ...model, id }] }
  })
  const reg = create({ mode: 'managed', enabled: true })
  await state({ active: { ...active, model: id } })
  await reg.refresh()
  assert.equal(events[0].models[0].id, id)
  change = () => state()
  await reg.refresh()
  assert.equal(events[1], 'disposed')
  assert.equal(profileFor({ ...active, model: 'heretic' }, { ...model, id: 'qwen4-heretic' }).models[0].id, 'qwen4-heretic')
})

test('API uses only the model list, replaces changed catalogs and withdraws on empty or failed discovery', async t => {
  const calls = []
  let data = [null, {}, { id: ' ' }, { id: 'a\nb' }, { id: '组织/model:4-bit' }, model, model]
  const { create, events, ctx } = await fixture(t, async (port, path) => {
    calls.push([port, path])
    return { data }
  })
  const reg = create({ mode: 'api', port: 12345 })
  await reg.refresh()
  await reg.refresh()
  assert.deepEqual(calls, [[12345, '/v1/models'], [12345, '/v1/models']])
  assert.equal(events.length, 1)
  assert.equal(events[0].baseURL, 'http://127.0.0.1:12345/v1')
  assert.equal(events[0].reasoning, undefined)
  assert.equal(events[0].compat.supportsReasoningEffort, false)
  assert.deepEqual(events[0].models.map(m => [m.id, m.reasoningEfforts]), [['组织/model:4-bit', false], [model.id, false]])
  assert.equal(events[0].models[1].maxTokens, model.limit.output)
  data = [{ id: 'other' }]
  await reg.refresh()
  assert.equal(events[1].models[0].id, 'other')
  data = []
  await reg.refresh()
  assert.equal(events[2], 'disposed')
  data = [model]
  ctx.llm.listConfigurableProviders = () => [{ provider: 'strata-managed' }]
  await reg.refresh()
  assert.equal(events.length, 3)
  ctx.llm.listConfigurableProviders = () => []
  await reg.refresh()
  data = null
  await reg.refresh()
  assert.equal(events[4], 'disposed')
})

for (const mode of ['managed', 'api']) test(`${mode} only persists via binding; failed saves preserve registration`, async t => {
  const { create, events, root } = await fixture(t)
  const saved = []
  const reg = create({ mode, port: 12345, enabled: false, async persistEnabled(value) {
    if (!value) throw Error('write failed')
    saved.push(value)
  } })
  assert.equal(reg.status().enabled, false)
  await reg.refresh()
  assert.deepEqual(events, [])
  assert.equal((await reg.setEnabled(true)).registered, true)
  assert.deepEqual(saved, [true])
  await assert.rejects(reg.setEnabled(false), /write failed/)
  assert.equal(reg.status().registered, true)
  await assert.rejects(readFile(join(root, 'config/dsh.json')), { code: 'ENOENT' })
})

test('read-only discovery: loopback GET, sanitized response, no redirects, abort and strict ports', async t => {
  const calls = []
  const server = createServer((req, res) => {
    calls.push([req.method, req.url, req.headers.authorization])
    if (calls.length > 1) res.writeHead(302, { Location: '/redirect' })
    res.end(JSON.stringify({ data: [{ id: 'org/test', private: 'omit' }, model] }))
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  t.after(() => { server.close(); server.closeAllConnections() })
  const { port } = server.address()
  for (const invalid of [0, 1023, 65536, 1.1, `${port}`, `${port}@example.org`]) await assert.rejects(discoverApi(invalid), /端口/)
  await assert.rejects(discoverApi(port, AbortSignal.abort()), { name: 'AbortError' })
  assert.deepEqual(await discoverApi(port), [
    { id: 'org/test', label: 'org/test', description: '本机 API' },
    { id: model.id, label: model.id, description: '上下文 200000 tokens' },
  ])
  await assert.rejects(discoverApi(port), /HTTP/)
  assert.deepEqual(calls, Array(2).fill(['GET', '/v1/models', undefined]))
})

// Point DSH_INSTALL_DIR at the built DSH CLI package (or use Desktop's
// ELECTRON_RUN_AS_NODE=1 runtime). Only a loopback fixture is contacted.
test('Desktop adapter advertises and sends exact efforts and separates streamed thinking', {
  skip: !process.env.DSH_INSTALL_DIR || (!process.versions.electron && process.env.STRATA_TEST_DSH !== '1'),
  timeout: 15000,
}, async t => {
  const wire = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    wire.push(JSON.parse(body).reasoning_effort)
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const delta of [{ reasoning_content: 'trace' }, { content: 'answer' }, {}]) {
      const choice = { index: 0, delta, finish_reason: Object.keys(delta).length ? null : 'stop' }
      res.write(`data: ${JSON.stringify({ choices: [choice] })}\n\n`)
    }
    res.end('data: [DONE]\n\n')
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
  t.after(() => { server.close(); server.closeAllConnections() })
  const profile = profileFor({ ...active, port: server.address().port, effort: 'low' }, model)
  const provider = 'strata-managed'
  const profiles = { [provider]: profile }
  const { apply } = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))('@deepseek-ai/dsh-llm-pi-ai')
  let adapter
  const loadAdapter = config => apply({
    fiber: {}, inject() {}, on() {}, get() {}, reflect: { provide() {} },
    waterfall: (_, request, headers) => headers,
    llm: { registerConfigurableProviders() {}, registerModelDiscovery() {}, registerAdapter(_, value) { adapter = value } },
  }, { providers: { get: () => config } })
  loadAdapter(profiles)
  const info = await adapter.resolveModel(provider, model.id)
  assert.deepEqual(info.reasoning.efforts.map(e => e.id), nativeEfforts)
  assert.equal(info.reasoning.defaultEffort, 'low')
  const request = { provider, model: model.id, messages: [{ role: 'user', content: [{ type: 'text', text: 'test' }] }] }
  for (const reasoningEffort of [undefined, ...nativeEfforts]) {
    const chunks = await Array.fromAsync(adapter.stream({ ...request, reasoningEffort }))
    assert.equal(wire.at(-1), reasoningEffort ?? 'low')
    assert.deepEqual(chunks.filter(c => c.type.endsWith('-delta')).map(c => [c.type, c.text]),
      [['reasoning-delta', 'trace'], ['text-delta', 'answer']])
  }
  await assert.rejects(Array.fromAsync(adapter.stream({ ...request, reasoningEffort: 'medium' })), { code: 'UNSUPPORTED_REASONING_EFFORT' })
  assert.deepEqual(wire, ['low', ...nativeEfforts])

  const id = 'org/中文:4-bit'
  const { create, events } = await fixture(t, async () => ({ data: [{ id }, model] }))
  await create({ mode: 'api', port: server.address().port }).refresh()
  loadAdapter({ [provider]: events[0] })
  const generic = await adapter.resolveModel(provider, id)
  assert.ok(generic)
  assert.ok(!generic.reasoning?.efforts?.length)
  assert.deepEqual(wire, ['low', ...nativeEfforts]) // resolving does not infer
})
