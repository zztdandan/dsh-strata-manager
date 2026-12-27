import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { get } from 'node:http'
import { join } from 'node:path'

const route = 'strata-managed'
const validPort = port => Number.isInteger(port) && port >= 1024 && port <= 65535
const validId = id => typeof id === 'string' && id.length > 0 && id === id.trim() && !/\p{Cc}/u.test(id)
const positive = n => Number.isSafeInteger(n) && n > 0
const managedId = id => id === 'base' || id === 'heretic' ? `qwen4-${id}` : id
const available = state => state === 'ready' || state === 'sleeping'
// pi-ai translates an omitted stream reasoning option back to this explicit
// off wire value. A null mapping would instead leave Strata's default on.
const efforts = { off: 'off', low: 'low', high: 'high', xhigh: 'xhigh' }
async function readJson(path, fallback) {
  try { return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')) }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error }
}

// No proxy, credentials or redirects for readiness checks.
function probe(port, path, signal) {
  return new Promise((resolve, reject) => {
    get({ hostname: '127.0.0.1', port, path, signal, agent: false }, async res => {
      try {
        if (res.statusCode !== 200) { res.destroy(); throw Error('HTTP') }
        const chunks = []
        let size = 0
        for await (const chunk of res) {
          if ((size += chunk.length) > 262144) throw Error('response too large')
          chunks.push(chunk)
        }
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (error) { reject(error) }
    }).on('error', reject)
  })
}

function localProfile(port, models, reasoning) {
  if (!validPort(port)) throw Error('无效的本机端口')
  return {
    displayName: 'Strata · 本机', api: 'openai-completions', baseURL: `http://127.0.0.1:${port}/v1`,
    // pi-ai requires a key or an Authorization header even for unauthenticated endpoints.
    headers: { Authorization: 'Bearer strata-local' },
    ...(reasoning ? { reasoning } : {}),
    compat: { supportsDeveloperRole: false, supportsStore: false, maxTokensField: 'max_tokens', supportsReasoningEffort: Boolean(reasoning) },
    models,
  }
}

function deadline(signal) {
  const timeout = AbortSignal.timeout(2500)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

async function apiModels(port, signal, request) {
  if (!validPort(port)) throw Error('无效的本机端口')
  const timeout = deadline(signal)
  timeout.throwIfAborted()
  const response = await request(port, '/v1/models', timeout)
  timeout.throwIfAborted()
  if (!Array.isArray(response?.data)) throw Error('无效的模型列表')
  const models = new Map()
  for (const model of response.data) {
    const id = model?.id
    if (!validId(id) || models.has(id)) continue
    const { context, output } = model.limit ?? {}
    const item = { id, name: id, input: ['text'], reasoningEfforts: false }
    if (positive(context)) {
      item.contextWindow = context
      if (positive(output) && output <= context) item.maxTokens = output
    }
    models.set(id, item)
  }
  return [...models.values()]
}

export async function discoverApi(port, signal) {
  const models = await apiModels(port, signal, probe)
  return models.map(({ id, contextWindow }) => ({
    id, label: id, description: contextWindow ? `上下文 ${contextWindow} tokens` : '本机 API',
  }))
}

export function profileFor(active, model) {
  const { context, output } = model?.limit ?? {}
  const reasoning = active.effort ?? 'high'
  if (typeof reasoning !== 'string' || !Object.hasOwn(efforts, reasoning)) throw Error('invalid reasoning effort')
  if (!validId(active.model) || (model?.id !== active.model && model?.id !== managedId(active.model)) ||
      !positive(context) || context !== active.context || !positive(output) || output > context) throw Error('model mismatch')
  return localProfile(active.port, [{ id: model.id, name: model.id, contextWindow: context, maxTokens: output, input: ['text'], reasoningEfforts: { ...efforts } }], reasoning)
}

export function createRegistration(ctx, root, signal, request = probe, binding = {}) {
  const { mode = 'managed', port, persistEnabled } = binding
  if (!['managed', 'api'].includes(mode)) throw Error('无效的接入模式')
  const legacy = !Object.keys(binding).length
  const path = legacy && join(root, 'config', 'dsh.json')
  const waiting = mode === 'api' ? '等待本机 API 提供模型' : '等待受管服务就绪'
  let handle, signature, pending, timer
  let enabled = binding.enabled === undefined || binding.enabled === true
  let message = enabled ? waiting : '已关闭自动注册'
  const status = () => ({ enabled, registered: Boolean(handle), message })
  function withdraw(reason) {
    message = reason
    const dispose = handle
    handle = signature = undefined
    dispose?.()
  }
  const initial = legacy && readJson(path, {}).then(config => {
    if (typeof config.enabled !== 'boolean' && config.enabled !== undefined) throw Error('invalid preference')
    enabled = config.enabled ?? true
    if (!enabled) message = '已关闭自动注册'
  }).catch(() => { enabled = false; message = '无法读取自动注册设置' })

  async function managedProfile() {
    const statePath = join(root, 'run', 'state.json')
    const stopPath = join(root, 'run', 'stop.json')
    const state = await readJson(statePath)
    const active = state?.active
    if (!available(state?.state) || !Number.isInteger(state.pid) || state.pid <= 0 || !state.token ||
        !validPort(active?.port) || !validId(active.model) || (await readJson(stopPath))?.token === state.token) return
    process.kill(state.pid, 0) // existence check only, no signal sent
    const timeout = deadline(signal)
    const health = await request(active.port, '/health', timeout)
    if (health?.status !== 'ok' || typeof health.loaded !== 'boolean') return
    const models = await request(active.port, '/v1/models', timeout)
    const model = models?.data?.find(item => item?.id === active.model) ??
      models?.data?.find(item => item?.id === managedId(active.model))
    // Control still advertises the model and its limits during idle unload.
    if (!health.loaded && model?.status?.value !== 'unloaded') return
    if (health.loaded && model?.status?.value === 'unloaded') return
    const profile = profileFor(active, model)
    const latest = await readJson(statePath)
    if (!available(latest?.state) || latest.token !== state.token || latest.pid !== state.pid ||
        JSON.stringify(latest.active) !== JSON.stringify(active) || (await readJson(stopPath))?.token === state.token) return
    return profile
  }

  async function reconcile() {
    await initial
    if (!enabled || signal.aborted) return
    try {
      const profile = mode === 'api' ? localProfile(port, await apiModels(port, signal, request)) : await managedProfile()
      if (signal.aborted || !enabled) return
      if (!profile?.models.length) return withdraw(waiting)
      const key = JSON.stringify(profile)
      if (signature === key) return
      if (!handle && (ctx.llm.listProviders().some(p => p.id === route) ||
          ctx.llm.listConfigurableProviders().some(p => p.provider === route))) {
        return withdraw('同名提供商已存在，未覆盖手动配置')
      }
      if (handle) handle.replace(profile)
      else handle = ctx.piAiProviders.register(route, profile)
      signature = key
      const summary = profile.models.length === 1 ? profile.models[0].id : `${profile.models.length} 个模型`
      message = `已注册 ${summary} · ${new URL(profile.baseURL).port}`
    } catch {
      if (!signal.aborted && enabled) withdraw('服务检查或模型注册失败，稍后重试')
    }
  }
  function refresh() {
    if (!pending) pending = reconcile().finally(() => { pending = undefined })
    return pending
  }
  async function persistLegacy(value) {
    const config = await readJson(path, {})
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('自动注册配置无效')
    const tmp = `${path}.${randomUUID()}.tmp`
    try {
      await writeFile(tmp, JSON.stringify({ ...config, enabled: value }, null, 2) + '\n', { flag: 'wx', signal })
      await rename(tmp, path)
    } finally { await unlink(tmp).catch(() => {}) }
  }
  async function setEnabled(value) {
    if (typeof value !== 'boolean') throw Error('自动注册配置无效')
    await initial
    signal.throwIfAborted()
    if (legacy) await persistLegacy(value)
    else await persistEnabled?.(value)
    signal.throwIfAborted()
    enabled = value
    if (!value) withdraw('已关闭自动注册')
    else { await pending; await refresh() }
    return status()
  }
  function start() {
    if (signal.aborted || timer) return
    timer = setInterval(refresh, 8000)
    timer.unref()
    void refresh()
  }
  signal.addEventListener('abort', () => { clearInterval(timer); withdraw(waiting) }, { once: true })
  return { status, setEnabled, refresh, start, async stopped() { await pending; if (enabled) withdraw(waiting) } }
}
