import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMonitor, energyOf, meterReading, parseNvidia } from './monitor.js'
import { createManager } from './index.js'

const gpu = { id:'gpu-0', name:'NVIDIA A', used:0,total:16 * 2**30, watts:100,util:0 }
const point = (at,{watts=100,cpuWatts=20,wallWatts=150,unattributedWatts=30}={}) => ({ at,gpus:[{...gpu,watts}],cpuWatts,wallWatts,unattributedWatts })

test('sanitizes per-card NVIDIA telemetry with real zero and missing power', () => {
  assert.deepEqual(parseNvidia('0, NVIDIA A, 0, 16384, 100, 0\nfoo\n1, Second, 512, 1000, [N/A], 30'), [gpu,
    {id:'gpu-1',name:'Second',used:512 * 2**20,total:1000 * 2**20,watts:null,util:30}])
})

test('integrates numeric coverage only, leaving missing channels and long gaps out', () => {
  const result = energyOf([point(1000),point(7000),point(13000,{cpuWatts:null,wallWatts:null,unattributedWatts:null}),point(80_000)])
  assert.equal(result.gpuWh,100 / 300)
  assert.equal(result.cpuWh,20 / 600)
  assert.equal(result.wallWh,150 / 600)
  assert.equal(result.unattributedWh,30 / 600)
  assert.deepEqual(result.coverage,{gpu:12,cpu:6,wall:6,unattributed:6})
  assert.equal(energyOf([point(0,{wallWatts:null}),point(4000)]).wallWh,null)
})

test('wall meter bridge requires a fresh bounded local numeric measurement', async t => {
  const dir = await mkdtemp(join(tmpdir(),'strata-meter-test-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const path = join(dir,'meter.json'), now = 1_900_000_000_000
  await writeFile(path,JSON.stringify({at:now,wallWatts:0,prompt:'never returned'}))
  assert.deepEqual(await meterReading(path,now),{at:now,watts:0})
  assert.equal(await meterReading(path,now+6001),null)
  assert.equal(await meterReading(dir,now),null)
  assert.equal(await meterReading('relative.json',now),null)
  await writeFile(path,' '.repeat(4096))
  assert.equal(await meterReading(path,now),null)
})

test('monitor shares samples, preserves unknown counts, bounds history and resets across instances', async () => {
  let now = 1_900_000_000_000, samples = 0, probes = 0
  const m = createMonitor(new AbortController().signal,{}, {
    clock:() => now, gpus:async () => { samples++; return [gpu] }, sensors:async () => ({}), meter:async () => null,
    json:async () => { probes++; return null },
  })
  assert.equal((await m.read()).visible,false)
  m.setTarget({key:'a',scope:'api',online:true,port:8095})
  const [a,b] = await Promise.all([m.read(),m.read()])
  assert.equal(a,b); assert.equal(samples,1); assert.equal(probes,3)
  assert.equal(a.requests.counts,null); assert.equal(a.latest.wallWatts,null); assert.equal(a.latest.unattributedWatts,null)
  assert.equal((await m.read()).samples.length,1)
  now += 2000
  assert.equal((await m.read()).samples.length,2); assert.equal(probes,3)
  now += 301000
  assert.equal((await m.read()).samples.length,1); assert.equal(probes,6)
  m.setTarget({key:'b',scope:'managed',online:false,pid:2,port:8095})
  assert.equal((await m.read()).instance,'b'); assert.equal((await m.read()).samples.length,1)
  m.setTarget(null)
  const gone = await m.read(); assert.equal(gone.visible,false); assert.deepEqual(gone.samples,[])
})

test('in-flight scrape cannot reappear on a stopped instance', async () => {
  let resolveGpu
  const m = createMonitor(new AbortController().signal,{}, {
    gpus:() => new Promise(resolve => {resolveGpu = resolve}), sensors:async () => ({}), meter:async () => null, json:async () => null,
  })
  m.setTarget({key:'managed-34',scope:'managed',online:false,pid:34})
  const request = m.read()
  m.setTarget(null)
  resolveGpu([gpu])
  const result = await request
  assert.equal(result.visible,false); assert.deepEqual(result.samples,[])
})

test('backfills native history, retains it across short scrapes and expires records at 30 minutes', async () => {
  let now = 1_900_000_000_000, allCalls = 0, upstream = 'a'.repeat(32)
  const full = Array.from({length:42},(_,i) => ({ id:i.toString(16).padStart(12,'0'),
    time:now / 1000 - (i === 0 ? 1802 : 300 + i), duration_s:1, prompt_total:100, reused:50, prompt_read:50, output_tokens:10 }))
  const m = createMonitor(new AbortController().signal,{}, {
    clock:() => now, gpus:async () => [], sensors:async () => ({}), meter:async () => null,
    json:async (_,path) => path === '/metrics?requests=all' ? (++allCalls,{live:{},engine:{},time:now/1000,requests:full}) : ({
      schema_version:1,source:'server-v1',work:{requests:[],requests_omitted:0},rates:{},instance:{id:upstream},recent:[],sampled_at:now/1000,
    }),
  })
  m.setTarget({key:'test',scope:'api',online:true,port:8095})
  const first = await m.read(); assert.equal(first.requests.recent.length,41)
  assert.equal(first.requests.recent[0].cacheReadTokens,50)
  now += 2000
  assert.equal((await m.read()).requests.recent.length,41); assert.equal(allCalls,1)
  upstream = 'b'.repeat(32); now += 2000
  assert.deepEqual((await m.read()).requests.recent,[])
  now += 30 * 60_000
  assert.deepEqual((await m.read()).requests.recent,[]); assert.equal(allCalls,2)
})

test('manager exposes monitor during managed startup and hides it when the process exits', async t => {
  let state = {pid:34,active:{port:8095},state:'starting'}
  const controller = new AbortController(); t.after(() => controller.abort())
  const ctx = { llm:{listProviders:()=>[],listConfigurableProviders:()=>[]},piAiProviders:{register:()=>()=>{}} }
  const call = createManager(ctx,{connection:{mode:'managed',root:'X:\\Strata'},autoRegister:false},controller.signal,{
    inspect:async cfg => ({...cfg,ready:true,models:[]}), invoke:async () => ({ok:true,...state}),
    monitor:{gpus:async () => [],sensors:async () => ({}),meter:async () => null, json:async () => null},
  })
  assert.equal((await call({action:'status'})).monitorVisible,true)
  assert.equal((await call({action:'monitor'})).instance,'managed-34')
  await assert.rejects(call({action:'monitor',port:9000}))
  state = {pid:null,active:null,state:'failed'}
  assert.equal((await call({action:'status'})).monitorVisible,false)
  assert.equal((await call({action:'monitor'})).visible,false)
})
