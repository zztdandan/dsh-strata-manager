import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRegistration } from './provider.js'
import { connection, inspect, publicSetup, invoke, validate } from './bridge.js'
import { createMonitor } from './monitor.js'
export { validate } from './bridge.js'

// A binding is an explicit local-owner decision. Never execute a discovered candidate on activation.
export function createManager(ctx, config, signal, adapters = {}) {
  const scan = adapters.inspect ?? inspect, exec = adapters.invoke ?? invoke
  const bound = config.connection?.mode ? config.connection : null
  const monitor = createMonitor(signal, config, adapters.monitor)
  let target = null, checkedAt = -Infinity, apiSeenAt = -Infinity
  let registration, schema, reading, writing = false
  const persist = async patch => {
    const entry = ctx.fiber?.entry, editor = ctx.get?.('configEditor')
    if (entry === undefined || !editor) throw Error('当前 DSH 配置不支持保存连接，请使用可编辑的配置文件。')
    await editor.edit(entry, old => ({ ...old, ...patch }))
  }
  const initial = (async () => {
    if (!bound) return
    let cfg
    try { cfg = connection(bound) } catch { return }
    if (cfg.mode === 'managed') {
      const check = await scan(cfg,signal,false)
      if (!check.runtimeReady && !check.ready) return
    }
    if (signal.aborted) return
    registration = createRegistration(ctx,cfg.root,signal,undefined,{...cfg,enabled:config.autoRegister!==false})
    registration.start()
  })().catch(() => {})

  async function status() {
    await initial
    const s = await scan(bound,signal)
    let state = {ok:true,state:'unconfigured',pid:null,active:null,config:null,message:'请先连接 Strata'}
    if (s.ready && s.mode === 'managed') {
      try {
        state = await exec(s,'status',undefined,signal)
        schema = state.options ?? []
      } catch (e) {
        s.ready = false
        s.issues.push(e.message)
      }
    } else if (s.ready && s.mode === 'api') {
      Object.assign(state,{state:'ready',message:'已连接本机 API，仅管理模型注册'})
    }
    checkedAt = Date.now()
    if (s.mode === 'managed' && Number.isInteger(state.pid) && state.pid > 0 && state.active && !['stopped','external'].includes(state.state)) {
      target = { key:`managed-${state.pid}`, scope:'managed', pid:state.pid, port:state.active.port,
        online:['ready','sleeping'].includes(state.state) }
    } else if (s.mode === 'api' && (s.reachable || s.ready)) {
      apiSeenAt = checkedAt
      target = { key:`api-${s.port}`, scope:'api', port:s.port, online:true }
    } else if (s.mode === 'api' && target?.scope === 'api' && checkedAt - apiSeenAt <= 7000) {
      target = { ...target, online:false }
    } else target = null
    monitor.setTarget(target)
    if (s.ready && registration) await registration.refresh()
    return {...state,setup:publicSetup(s),registration:registration?.status(),monitorVisible:!!target,
      monitorInstance:target?.key ?? null,monitorOnline:target?.online ?? false}
  }
  function readStatus() {
    if (!reading) reading=status().finally(()=>{reading=undefined})
    return reading
  }
  async function checkSwitch() {
    if (bound?.mode !== 'managed') return
    const state = await readStatus()
    if (state.active || state.pid) throw Error('受管服务尚在运行，请先停止后再切换或断开。')
  }
  async function execute(req, requestSignal) {
    const {action} = req
    if (action === 'status') { validate(req); return readStatus() }
    if (action === 'monitor') {
      validate(req)
      if (Date.now() - checkedAt > 4200) await readStatus()
      return monitor.read()
    }
    if (action === 'inspect' || action === 'connect') {
      const cfg = connection(req)
      const s = await scan(cfg,requestSignal)
      if (action === 'inspect') return {ok:true,setup:publicSetup(s)}
      if (req.confirmed !== true) throw Error('请先确认这是可信的本地运行环境或服务')
      if (!s.ready) throw Error(s.issues.join('；') || '当前环境没有可用的模型')
      await checkSwitch()
      if (s.mode === 'managed') {
        const test = await exec(s,'status',undefined,signal)
        if (!test?.config || !Array.isArray(test.options)) throw Error('运行时不兼容，无法读取模型配置')
      }
      await persist({connection:cfg})
      return {ok:true,message:'已保存连接',setup:publicSetup(s)}
    }
    if (action === 'disconnect') {
      if (req.confirmed !== true) throw Error('断开前请确认')
      await checkSwitch()
      await persist({connection:null})
      return {ok:true,message:'已断开连接'}
    }
    if (action === 'registration') {
      validate(req)
      await initial
      if (!registration) throw Error('请先连接可用的服务')
      await persist({autoRegister:req.enabled})
      // Non-volatile config can recompose this plugin before the response is sent.
      const result = signal.aborted ? {enabled:req.enabled,registered:false,message:'正在刷新注册状态'} : await registration.setEnabled(req.enabled)
      return {ok:true,registration:result}
    }
    if (!['logs','stop','preview','save','start'].includes(action)) throw Error('无效操作')
    if (bound?.mode !== 'managed') throw Error('此连接不能执行本地服务操作')
    const s = await scan(bound,requestSignal,false)
    if (!s.ready) throw Error(s.issues.join('；') || '运行环境不可用')
    if (!schema && ['preview','save','start'].includes(action)) await readStatus()
    const data = validate(req,schema,s.models)
    const result = await exec(s,action,data,requestSignal)
    if (action === 'stop') await registration?.stopped()
    if (action === 'start') void registration?.refresh()
    return result
  }
  return async (req,requestSignal=signal) => {
    if (!req || typeof req !== 'object' || Array.isArray(req)) throw Error('请求格式错误')
    if (!['connect','disconnect','save','start','stop','registration'].includes(req.action)) return execute(req,requestSignal)
    if (writing) throw Error('已有操作进行中')
    writing = true
    try { return await execute(req,signal) } finally { writing=false }
  }
}

export const inject = ['webServer','skills','llm','piAiProviders']
export function apply(ctx, config = {}) {
  const path = fileURLToPath(new URL('./skills/strata-tuning/SKILL.md', import.meta.url))
  const text = readFileSync(path,'utf8').replace(/^\uFEFF/,'')
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  const description = front?.[1].match(/^description:[ \t]*(.+)$/m)?.[1].trim()
  ctx.skills.register({name:'strata-tuning',source:'bundled',path,description,
    content:text.slice(front?.[0].length ?? 0).trim(),resourceBase:{kind:'directory',path:dirname(path)}})
  const controller = new AbortController()
  ctx.effect(() => () => controller.abort())
  const dispatch = createManager(ctx,config,controller.signal)
  const unregister = ctx.webServer.register({ kind:'exact',path:'/api/strata-manager/v1',auth:'required',
    async handler(req,res,peer) {
      const reply=(code,body)=>{
        if (res.destroyed || res.writableEnded) return
        res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
        res.end(JSON.stringify(body))
      }
      if (peer?.principal?.kind!=='owner' || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? '') || req.headers['x-strata-manager']!=='1' ||
        req.headers['sec-fetch-site']==='cross-site') return reply(403,{ok:false,error:'仅限本机 DSH 所有者操作'})
      if (req.method!=='POST') return reply(405,{ok:false,error:'POST only'})
      try {
        const chunks=[]; let size=0
        for await (const chunk of req) {
          if ((size+=chunk.length)>32768) return reply(413,{ok:false,error:'配置过长'})
          chunks.push(chunk)
        }
        const request=JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const cancel=new AbortController()
        res.once?.('close',()=>cancel.abort())
        reply(200,await dispatch(request,AbortSignal.any([controller.signal,cancel.signal])))
      } catch(e) { reply(400,{ok:false,error:e instanceof SyntaxError ? 'JSON 格式错误' : e.message}) }
    },
  })
  ctx.effect(()=>unregister)
}
