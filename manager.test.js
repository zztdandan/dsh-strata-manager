import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { apply, validate as check, createManager } from './index.js'
const validate = req => check(req, [], [{id:'base'},{id:'heretic'}])

const base = { model:'base', context:16384, kv:'auto', port:8095, reserve:1280, chunk:4096, output:0, access:'local', allow:[] }
const request = config => ({ action:'preview', config:{ ...base, ...config } })

test('strict action and input boundary', () => {
  for (const action of ['cmd','worker','start & dir','constructor',null,{},'']) assert.throws(() => validate({ action }))
  for (const action of ['status','logs','stop']) {
    assert.equal(validate({ action }), undefined)
    assert.throws(() => validate({ action, config:base }))
  }
  for (const action of ['preview','save','start']) {
    assert.deepEqual(JSON.parse(validate({action, config:base})), base)
    assert.throws(() => validate({ action }))
  }
})
test('numeric limits, contexts and fixed options', () => {
  for (const context of [16384,32768,65536,131072,200000]) {
    const output = Math.min(38000, context-8)
    validate(request({ context, output }))
    assert.throws(() => validate(request({ context, output:output+1 })))
  }
  for (const fields of [{shell:'dir'},{port:1023},{port:65536},{port:'8095'},{output:-1},{output:1.1},{model:'cmd'},{context:8192},{reserve:511},{reserve:8193},{chunk:0},{kv:'q8'},{access:'internet'}]) assert.throws(() => validate(request(fields)))
  validate(request({ model:'heretic', port:65535, reserve:8192, chunk:512, kv:'q4_0' }))
})
test('nonlocal actions require explicit confirmation; reject /0, non-networks and excess entries', () => {
  for (const access of ['all','allow']) {
    const req = request({ access, allow:['10.0.0.0/24','127.0.0.1'] })
    validate(req)
    for (const action of ['save','start']) {
      assert.throws(() => validate({ ...req, action, confirmed:'true' }))
      validate({ ...req, action, confirmed:true })
    }
  }
  for (const allow of [[],['::1'],['0.0.0.0/0'],['10.0.0.1/24'],['10.0.0.0/33'],['127.0.0.1;dir'],Array(129).fill('127.0.0.1')]) assert.throws(() => validate(request({ access:'allow', allow })))
  validate(request({access:'allow',allow:Array(128).fill('10.0.0.1/32')}))
})
test('bundle and activation register skill + protected owner route, no service start', async () => {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
  for (const path of ['client.js','index.js','icon.svg','cordis.patch.yml','locale/zh.json','locale/en.json']) assert.ok(statSync(new URL(path, import.meta.url)).size)
  assert.equal(pkg.name, 'dsh-strata-manager')
  let skill, route, removed = false
  const cleanup = []
  apply({ skills:{ register(v){ skill=v } }, webServer:{ register(v){ route=v; return () => { removed=true } } }, effect(f){ cleanup.push(f()) } })
  assert.equal(route.path, '/api/strata-manager/v1')
  assert.equal(skill.name,'strata-tuning'); assert.match(skill.content,/Strata/); assert.match(skill.description,/Strata/)
  assert.equal(route.auth,'required'); assert.equal(route.kind,'exact')
  for (const [kind,ip,marker,expected] of [['guest','127.0.0.1','1',403],['owner','192.168.1.2','1',403],['owner','127.0.0.1','',403],['owner','127.0.0.1','1',400]]) {
    const req=Object.assign(Readable.from([Buffer.from('{"action":"cmd"}')]), { method:'POST', socket:{remoteAddress:ip}, headers:{host:'127.0.0.1:8330','x-strata-manager':marker} })
    let status
    await route.handler(req,{ writeHead(code){ status=code }, end(){} },{ principal:{kind} })
    assert.equal(status,expected)
  }
  for (const dispose of cleanup.reverse()) dispose()
  assert.equal(removed, true)
})
