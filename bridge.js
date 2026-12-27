// The browser supplies settings, never an executable, a script, or an engine argument list.
import { execFile } from 'node:child_process'
import { isIPv4 } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { candidates, inspectManaged } from './discovery.js'
import { discoverApi } from './provider.js'

const script = fileURLToPath(new URL('./adapter/manage.py', import.meta.url))
const fields = ['model','context','kv','port','reserve','chunk','output','access','allow']
const range = (v, lo, hi) => Number.isInteger(v) && lo <= v && v <= hi
function address(s) {
  if (typeof s !== 'string') return false
  const [ip, prefix, ...extra] = s.split('/')
  if (extra.length || !isIPv4(ip)) return false
  if (prefix === undefined) return true
  if (!/^(?:[1-9]|[12][0-9]|3[0-2])$/.test(prefix)) return false
  const value = ip.split('.').reduce((n, byte) => n * 256 + Number(byte), 0)
  return value % (2 ** (32 - Number(prefix))) === 0
}

export function validate(request, options = [], models = []) {
  const { action, config: c, confirmed } = request
  if (action === 'registration') {
    if (typeof request.enabled !== 'boolean' || Object.keys(request).length !== 2) throw Error('自动注册仅接受布尔开关')
    return
  }
  if (action === 'monitor') {
    if (Object.keys(request).length !== 1) throw Error('监控只接受读取操作')
    return
  }
  if (['status', 'logs', 'stop'].includes(action)) {
    if (c !== undefined) throw Error('此操作不接受配置')
    return
  }
  if (!['preview','save','start'].includes(action)) throw Error('无效操作')
  if (!c || typeof c !== 'object' || Array.isArray(c) || !fields.every(k => Object.hasOwn(c, k))) throw Error('配置字段不完整')
  const byKey = new Map(options.map(o => [o.key, o]))
  for (const [key, value] of Object.entries(c)) {
    if (fields.includes(key)) continue
    const o = byKey.get(key)
    if (!o) throw Error('未知配置字段：' + key)
    const valid = o.type === 'select' ? o.choices.includes(value)
      : o.type === 'bool' ? typeof value === 'boolean'
      : o.type === 'int' ? range(value, o.min, o.max)
      : o.type === 'float' && Number.isFinite(value) && value >= o.min && value <= o.max
    if (!valid) throw Error(`${o.label}：取值不在允许范围`)
  }
  if (!models.some(m => m.id === c.model)) throw Error('所选模型不在当前可用清单中，请刷新后重选')
  if (![16384,32768,65536,131072,200000].includes(c.context) || !['auto','fp16','int8','q4_0','k8v4','fp8'].includes(c.kv) ||
      ![512,1024,2048,4096].includes(c.chunk) || !range(c.port,1024,65535) || !range(c.reserve,512,8192) ||
      !range(c.output,0,Math.min(38000,c.context-8))) throw Error('推理参数超出范围')
  if (!['local','all','allow'].includes(c.access) || !Array.isArray(c.allow) || c.allow.length > 128 || !c.allow.every(address) ||
      (c.access === 'allow' && !c.allow.length)) throw Error('请检查 IPv4 地址或 CIDR 列表')
  if (action !== 'preview' && c.access !== 'local' && confirmed !== true) throw Error('必须确认网络开放范围')
  return JSON.stringify(c)
}

export function connection(input) {
  if (input.mode === 'api') {
    if (!range(input.port,1024,65535)) throw Error('端口须为 1024–65535 的整数')
    return {mode:'api', port:input.port}
  }
  if (input.mode !== 'managed') throw Error('请选择连接模式')
  const result = {mode:'managed'}
  for (const key of ['root','modelsPath','weights']) {
    const v = input[key] ?? ''
    if (typeof v !== 'string' || /[\x00-\x1f]/.test(v) || v.length > 2048) throw Error('请提供有效的本机目录')
    result[key] = v.trim()
  }
  if (!result.root) throw Error('请选择运行环境目录')
  return result
}

export async function inspect(input, signal, includeCandidates = true) {
  const base = {mode:'none',root:'',modelsPath:'',weights:'',platform:process.platform,port:8095,ready:false,issues:[],models:[],candidates:[]}
  if (includeCandidates) base.candidates = await candidates().catch(() => [])
  if (!input || input.mode === 'none') return base
  try {
    const cfg = connection(input)
    Object.assign(base, cfg)
    if (cfg.mode === 'managed') {
      if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('本地托管需要 Windows x64；可改用本机 API 模式。')
      return {...base,...await inspectManaged(cfg)}
    }
    const models = await discoverApi(cfg.port, signal)
    return {...base,models,reachable:true,ready:!!models.length,issues:models.length ? [] : ['服务可达，尚未返回可用模型。请先在服务端加载模型。']}
  } catch (error) { return {...base,issues:[String(error.message || error)]} }
}

export function publicSetup(setup) {
  return {...setup,models:setup.models.map(({id,label,description}) => ({id,label,description}))}
}

// Strip inherited provider credentials, Python startup overrides and environment tuning from the child.
function environment(s) {
  const keep = /^(systemroot|windir|comspec|path|pathext|temp|tmp|home|userprofile|localappdata|appdata|programdata|programfiles(?:\(x86\))?|number_of_processors|processor_architecture|systemdrive|homedrive|homepath|computername|username|cuda_path|cuda_visible_devices)$/i
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => keep.test(k)))
  const catalog = JSON.stringify(s.models.map(({id,label,dir,ple}) => ({id,label,dir,ple})))
  if (catalog.length > 30000) throw Error('模型目录过大，请选择更小的受管目录')
  return {...env, DSH_STRATA_ROOT:s.root, DSH_STRATA_CATALOG:catalog}
}

export function invoke(setup, action, input, signal) {
  if (!setup.ready || setup.mode !== 'managed') throw Error('请先连接受支持的本地环境')
  if (!['status','start','stop','logs','preview','save'].includes(action)) throw Error('未知管理操作')
  const py = join(setup.root,'runtime','python','python.exe')
  return new Promise((resolve,reject) => {
    const child=execFile(py,['-E','-s','-B','-X','utf8',script,action],{
      cwd:setup.root,env:environment(setup),shell:false,windowsHide:true,encoding:'utf8',signal,
      timeout:['start','stop'].includes(action)?120000:15000,maxBuffer:2*1024*1024,
    },(err,stdout)=>{
      let result
      try {result=JSON.parse(stdout)} catch { /* never send the process stderr to the client */ }
      if (result?.ok===false && typeof result.error==='string') return reject(Error(result.error))
      if (err || result?.ok!==true) return reject(Error(err?.killed?'管理程序超时，请刷新状态':`Strata 环境无法运行 (${err?.code ?? 'JSON'})，请检查版本和目录权限`))
      resolve(result)
    })
    child.stdin?.on('error',()=>{})
    child.stdin?.end(input)
  })
}
