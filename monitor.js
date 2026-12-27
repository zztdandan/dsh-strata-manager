import { execFile } from 'node:child_process'
import { open, stat } from 'node:fs/promises'
import { get } from 'node:http'
import { freemem, totalmem } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { normalizeRequests } from './request-telemetry.js'

const windowMs = 300_000
const recentWindowMs = 30 * 60_000
const recentLimit = 1000
const sampleMs = 1_850
const maxGapMs = 8_000
const MiB = 2 ** 20
const num = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const validPid = n => Number.isInteger(n) && n > 0 && n <= 0xffffffff
const emptyRequests = () => ({ source:null, active:[], recent:[], counts:null, sampledAt:null })
const safeName = (s, fallback) => typeof s === 'string' ? s.replace(/[\p{Cc}]/gu, '').trim().slice(0, 80) || fallback : fallback

function localJson(port, path, signal) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return Promise.resolve(null)
  return new Promise(resolve => {
    const limit = AbortSignal.any([signal, AbortSignal.timeout(1500)])
    get({ hostname:'127.0.0.1', port, path, signal:limit, agent:false, headers:{ Accept:'application/json' } }, async res => {
      try {
        if (res.statusCode !== 200) { res.destroy(); return resolve(null) }
        const chunks = []; let size = 0
        for await (const chunk of res) {
          if ((size += chunk.length) > (path === '/metrics?requests=all' ? 2 * 1024 : 512) * 1024) { res.destroy(); return resolve(null) }
          chunks.push(chunk)
        }
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch { resolve(null) }
    }).once('error', () => resolve(null))
  })
}

const systemRoot = process.platform === 'win32' && (process.env.SystemRoot ?? 'C:\\Windows')
const system32 = systemRoot && join(systemRoot, 'System32')
function run(file, args, signal, timeout) {
  return new Promise(resolve => execFile(file, args, {
    signal, timeout, windowsHide:true, shell:false, encoding:'utf8', maxBuffer:32768,
    cwd:system32 || '/',
  }, (error, out) => resolve(error ? null : out)))
}

export function parseNvidia(out) {
  if (typeof out !== 'string') return []
  const number = s => /^\d+(?:\.\d+)?$/.test(s ?? '') ? num(Number(s)) : null
  const rows = new Map()
  for (const line of out.split(/\r?\n/).slice(0, 32)) {
    const [idx, name, used, total, watts, util, ...extra] = line.split(',').map(s => s.trim())
    if (!/^\d{1,2}$/.test(idx) || extra.length || util === undefined) continue
    rows.set(idx, {id:`gpu-${Number(idx)}`,name:safeName(name,`GPU ${idx}`),used:number(used) === null ? null : number(used) * MiB,
      total:number(total) > 0 ? number(total) * MiB : null,watts:number(watts),util:number(util) <= 100 ? number(util) : null})
  }
  return [...rows.values()]
}

async function nvidia(signal) {
  if (!system32 && process.platform !== 'linux') return []
  const bin = system32 ? join(system32,'nvidia-smi.exe') : '/usr/bin/nvidia-smi'
  return parseNvidia(await run(bin,['--query-gpu=index,name,memory.used,memory.total,power.draw,utilization.gpu','--format=csv,noheader,nounits'],signal,1700))
}

function reportedGpus(telemetry, metrics) {
  const hardware = metrics?.hardware
  let rows = telemetry?.devices ?? hardware?.gpus
  if (!Array.isArray(rows) && metrics?.hardware_static?.gpu_count === 1 && hardware) {
    rows = [{ index:0, name:metrics.hardware_static.gpu_name, mem_used:hardware.gpu_mem_used, mem_total:hardware.gpu_mem_total,
      power:hardware.gpu_power, util:hardware.gpu_util }]
  }
  if (!Array.isArray(rows)) return []
  return [...new Map(rows.slice(0, 16).flatMap(g => Number.isInteger(g?.index) && g.index >= 0 && g.index < 64 ? [[g.index, {
    id:`gpu-${g.index}`,name:safeName(g.name,`GPU ${g.index}`),used:num(g.mem_used),total:num(g.mem_total),watts:num(g.power),util:num(g.util) <= 100 ? num(g.util) : null,
  }]] : [])).values()]
}

// Read only existing sensor providers. Do not install a driver, wake the model or start a LibreHardwareMonitor service.
async function windowsSensors(pid, signal) {
  if (!system32) return {}
  const processProbe = validPid(pid) ? `
$engine = @(Get-CimInstance -ClassName Win32_Process -OperationTimeoutSec 2 -Filter "ParentProcessId = ${pid} AND Name = 'strata.exe'" -ErrorAction SilentlyContinue)
if ($engine.Count -eq 1 -and $engine[0].WorkingSetSize -gt 0) { $readings.processRam = [double]$engine[0].WorkingSetSize }
` : ''
  const command = `$ErrorActionPreference='SilentlyContinue'; $readings = @{}; ${processProbe}
$packages = @(Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor -Filter "SensorType = 'Power' AND Name = 'CPU Package'" -OperationTimeoutSec 2 -ErrorAction SilentlyContinue | Where-Object { $_.Identifier -match '^/(?:amd|intel)cpu/\d+/power/\d+$' -and $_.Value -ge 0 } | Sort-Object Identifier -Unique)
if ($packages.Count) { $readings.cpuWatts = [double](($packages | Measure-Object Value -Sum).Sum) }
$readings | ConvertTo-Json -Compress`
  const out = await run(join(system32,'WindowsPowerShell','v1.0','powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-Command',command],signal,2400)
  try { return JSON.parse(out) ?? {} } catch { return {} }
}

// Optional read-only bridge to a *local* physical meter exporter. Only numeric, fresh measurements leave the Host.
export async function meterReading(path, now) {
  if (typeof path !== 'string' || !isAbsolute(path) || /^[\\/]{2}/.test(path)) return null
  let file
  try {
    // Preflight rejects special files before opening (named pipes, devices, etc.).
    if (!(await stat(path)).isFile()) return null
    file = await open(path,'r')
    const data = Buffer.alloc(2049)
    const { bytesRead } = await file.read(data)
    if (bytesRead >= data.length) return null
    const item = JSON.parse(data.toString('utf8',0,bytesRead).replace(/^\uFEFF/,''))
    return num(item?.at) !== null && item.at <= now + 1000 && item.at >= now - 6000 && num(item.wallWatts) !== null && item.wallWatts <= 20_000
      ? { watts:item.wallWatts, at:item.at } : null
  } catch { return null } finally { await file?.close().catch(() => {}) }
}

const gpuPower = sample => sample.gpus.length && sample.gpus.every(g => num(g.watts) !== null)
  ? sample.gpus.reduce((sum,g) => sum + g.watts,0) : null
export function energyOf(samples) {
  const fields = {gpu:gpuPower,cpu:s => s.cpuWatts,wall:s => s.wallWatts,unattributed:s => s.unattributedWatts}
  const coverage = {}, energy = {}
  for (const [key,power] of Object.entries(fields)) {
    let ms = 0, wh = 0
    for (let i=1; i<samples.length; i++) {
      const left = samples[i-1], right = samples[i], dt = right.at - left.at
      if (dt <= 0 || dt > maxGapMs || (key === 'gpu' && left.gpus.map(g => g.id).join() !== right.gpus.map(g => g.id).join())) continue
      const a = num(power(left)), b = num(power(right))
      if (a === null || b === null) continue
      wh += ((a + b) / 2) * dt / 3_600_000
      ms += dt
    }
    energy[`${key}Wh`] = ms ? wh : null
    coverage[key] = ms / 1000
  }
  return { ...energy, coverage, coverageSeconds:Math.max(...Object.values(coverage)) }
}

export function createMonitor(signal, config = {}, deps = {}) {
  const clock = deps.clock ?? Date.now, json = deps.json ?? localJson, cards = deps.gpus ?? nvidia
  const sensors = deps.sensors ?? windowsSensors, meter = deps.meter ?? meterReading
  let target = null, epoch = 0, instance = null, upstream = null, samples = [], result = null, pending
  let next = 0, sensorAt = -Infinity, host = {}, engineProbedAt = -Infinity, unsupported = false, historyAt = -Infinity
  let recent = []
  function setTarget(value) {
    if (value?.key !== target?.key) {
      epoch++
      instance = value?.key ?? null; upstream = null; samples = []; recent = []; result = null; pending = undefined
      next = 0; sensorAt = -Infinity; host = {}; engineProbedAt = -Infinity; historyAt = -Infinity; unsupported = false
    } else if (value?.online !== target?.online) {
      // A scrape started before losing contact cannot publish its active rows after the state change.
      epoch++; result = null; pending = undefined; next = 0
    }
    if (value?.online && !target?.online) { next = 0; engineProbedAt = -Infinity; historyAt = -Infinity }
    target = value
  }
  function view(requests = emptyRequests(), at = null) {
    return {ok:true,visible:!!target,scope:target?.scope ?? null,online:target?.online ?? false,instance,
      requests,samples,latest:samples.at(-1) ?? null,sampledAt:at,energy:energyOf(samples)}
  }
  async function collect(bind, session) {
    const started = clock()
    const hardware = cards(signal).catch(() => [])
    const reading = meter(config.wallMeterFile,started).catch(() => null)
    const probeHost = started - sensorAt >= 9500
    const hostRead = probeHost ? sensors(bind.pid,signal).catch(() => ({})) : Promise.resolve(host)
    let telemetry = null, metrics = null
    const shouldProbe = bind.online && (!unsupported || started - engineProbedAt >= 15_000)
    const shouldReadHistory = shouldProbe && started - historyAt >= 8000
    const getMetrics = async path => {
      const raw = await json(bind.port,path,signal).catch(() => null)
      return raw?.live && raw?.engine && typeof raw.time === 'number' ? raw : null
    }
    if (shouldProbe) {
      const all = shouldReadHistory ? getMetrics('/metrics?requests=all') : null
      const raw = await json(bind.port,'/v1/telemetry',signal).catch(() => null)
      if (raw?.schema_version === 1 && raw.source === 'server-v1' && Array.isArray(raw.work?.requests) && raw.rates) telemetry = raw
      metrics = await all
      if (!telemetry && !metrics) metrics = await getMetrics('/metrics')
    }
    const [foundCards, measurements, inlet] = await Promise.all([hardware,hostRead,reading])
    if (signal.aborted || session !== epoch || !target) return view()
    const now = clock()
    if (probeHost) { host = measurements; sensorAt = now }
    if (shouldProbe) { engineProbedAt = now; unsupported = !(telemetry || metrics) }
    if (shouldReadHistory) historyAt = now
    const {instance:engineId,decode = {},prefillTps = null,...requests} = normalizeRequests(telemetry,metrics,now)
    if (engineId && upstream && engineId !== upstream) { samples = []; recent = []; historyAt = -Infinity }
    if (engineId) { upstream = engineId; instance = `${bind.key}:${engineId}` }
    const known = new Map(recent.map(row => [row.id,row]))
    const bootAt = num(telemetry?.instance?.boot_time)
    for (const row of requests.recent) {
      if (row.endedAt === null || (bootAt !== null && row.endedAt < bootAt * 1000)) continue
      const previous = known.get(row.id)
      // The short snapshot may not repeat timing or cache fields from the full history.
      known.set(row.id,previous ? {...previous,...Object.fromEntries(Object.entries(row).filter(([,v]) => v !== null))} : row)
    }
    requests.recent = recent = [...known.values()].filter(row => row.endedAt >= now - recentWindowMs)
      .sort((a,b) => b.endedAt - a.endedAt).slice(0,recentLimit)
    const gpus = foundCards.length ? foundCards : reportedGpus(telemetry,metrics)
    const ramTotal = totalmem(), ramUsed = Math.max(0,ramTotal - freemem())
    const cpuWatts = num(host?.cpuWatts), wallWatts = num(inlet?.watts)
    const gpuWatts = gpuPower({gpus})
    const diff = wallWatts !== null && cpuWatts !== null && gpuWatts !== null && Math.abs(now - inlet.at) <= 6000 && Math.abs(sensorAt - inlet.at) <= 6000
      ? wallWatts - cpuWatts - gpuWatts : null
    const prefill = Object.fromEntries(requests.active.filter(row => num(row.prefillTps) !== null).map(row => [row.id,row.prefillTps]))
    const point = {at:now,ramUsed,ramTotal,processRam:num(host?.processRam),gpus,cpuWatts,wallWatts,
      unattributedWatts:num(diff),decode,prefill,prefillTps}
    samples = [...samples.filter(p => p.at >= now - windowMs),point].slice(-170)
    result = view(requests,now)
    return result
  }
  return {setTarget, get instance() { return instance }, read() {
    if (!target || signal.aborted) return Promise.resolve(view())
    if (pending) return pending
    if (result && clock() < next) return Promise.resolve(result)
    const promise = collect(target,epoch).finally(() => {
      if (pending === promise) { pending = undefined; next = clock() + sampleMs }
    })
    pending = promise
    return promise
  }}
}
