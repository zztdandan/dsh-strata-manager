import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createManager} from './index.js'
import {connection, validate} from './bridge.js'
import {createServer} from 'node:http'

function fixture(t, config={}, adapters={}) {
  const changes=[], controller=new AbortController(), profiles=[]
  const ctx={fiber:{entry:'test'},get: name=>name==='configEditor' ? {edit:async(entry,fn)=>{assert.equal(entry,'test');changes.push(fn({untouched:42}))}} : undefined,
    llm:{listProviders:()=>[],listConfigurableProviders:()=>[]},piAiProviders:{register(k,p){profiles.push(p);return Object.assign(()=>{}, {replace:n=>profiles.push(n)})}}}
  t.after(()=>controller.abort())
  return {changes,profiles,call:createManager(ctx,config,controller.signal,adapters)}
}

test('fresh install never executes candidate Python; host opens without credentials or a model',async t=>{
  const f=fixture(t,{}, {invoke:()=>assert.fail('unexpected launch')})
  const s=await f.call({action:'status'})
  assert.equal(s.setup.mode,'none');assert.equal(s.setup.ready,false);assert.deepEqual(s.setup.models,[])
  for(const action of ['start','save','preview','stop','logs','registration']) await assert.rejects(f.call({action,enabled:true}))
  assert.deepEqual(f.changes,[])
})
test('bad installation remains editable, no execution or saved path',async t=>{
  const f=fixture(t,{}, {invoke:()=>assert.fail('unexpected launch')})
  const input={mode:'managed',root:'not-absolute'}
  const result=await f.call({...input,action:'inspect'})
  assert.equal(result.setup.ready,false);assert.ok(result.setup.issues.length)
  await assert.rejects(f.call({...input,action:'connect',confirmed:true}))
  assert.deepEqual(f.changes,[])
})
test('inspect stays read only, connect requires consent, no user supplied shell, state persists via editor',async t=>{
  let calls=0
  const f=fixture(t,{}, {inspect:async cfg=>({...cfg,ready:true,models:[{id:'test01',label:'One',dir:'hidden',ple:'hidden'}]}),invoke:async(_,a)=>{calls++;assert.equal(a,'status');return {config:{},options:[]}}})
  const input={mode:'managed',root:'X:\\机器 A\\Strata',bin:'something.exe',args:['--something']}
  const scan=await f.call({...input,action:'inspect'})
  assert.equal(scan.setup.models[0].dir,undefined)
  await assert.rejects(f.call({...input,action:'connect',confirmed:'yes'}));assert.equal(calls,0)
  await f.call({...input,action:'connect',confirmed:true});assert.equal(calls,1)
  assert.deepEqual(f.changes,[{untouched:42,connection:{mode:'managed',root:input.root,weights:'',modelsPath:''}}])
})
test('local API works with custom model, no Python, explicit switch off and disconnect',async t=>{
  const server=createServer((req,res)=>{assert.equal(req.url,'/v1/models');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{id:'family/version-01',limit:{context:16384,output:1024}}]}))})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close())
  const cfg={mode:'api',port:server.address().port}
  const f=fixture(t,{connection:cfg},{invoke:()=>assert.fail('unexpected launch')})
  const s=await f.call({action:'status'})
  assert.equal(s.setup.models[0].id,'family/version-01');assert.equal(s.registration.registered,true)
  assert.equal(f.profiles[0].models[0].id,'family/version-01')
  await assert.rejects(f.call({action:'stop'}));await assert.rejects(f.call({action:'start'}))
  await f.call({action:'registration',enabled:false});assert.equal(f.changes[0].autoRegister,false)
  await f.call({action:'disconnect',confirmed:true});assert.equal(f.changes[1].connection,null)
  for(const port of ['8095',0,65536,80]) assert.throws(()=>connection({mode:'api',port}))
})
test('custom id is accepted only if discovered and settings are declared',()=>{
  const model='q4-home-A', catalog=[{id:model}]
  const c={model,context:16384,kv:'auto',port:8095,reserve:1280,chunk:1024,output:0,access:'local',allow:[],effort:'high'}
  const schema=[{key:'effort',type:'select',choices:['off','high']}]
  assert.equal(JSON.parse(validate({action:'preview',config:c},schema,catalog)).model,model)
  assert.throws(()=>validate({action:'preview',config:c},schema,[]))
  assert.throws(()=>validate({action:'start',config:{...c,extra:'unsafe'}},schema,catalog))
})
