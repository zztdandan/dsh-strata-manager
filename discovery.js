// Read-only layout checks. A matching layout is NOT consent to run its code.
import { lstat, open, readFile, readdir, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { win32 as path } from 'node:path'
import { fileURLToPath } from 'node:url'

const runtimeFiles = [
  'runtime/python/python.exe', 'runtime/serve/server.py', 'runtime/strata_control/qwen4_family.py',
  'engine/strata.exe', 'engine/cublas64_13.dll', 'engine/cublasLt64_13.dll',
  ...['tokenizer.json', 'vocab.json', 'merges.txt', 'token_type.json', 'chat_template.jinja'].map(name => `share/tokenizer/${name}`),
]
const modelFiles = ['pack/dense.bin', 'pack/index.txt', 'expert-profile-40x256.bin']
const legacy = new Map([
  ['base', ['Qwen4 原版', 'Unsloth']],
  ['heretic', ['Qwen4 Heretic', 'OS-Software/Heretic-v3']],
])

function segment(name) {
  if (!name || /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name) || /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i.test(name)) {
    throw new Error('无效的 Windows 路径分量')
  }
  return name
}

function absolute(input) {
  if (typeof input !== 'string' || !/^[a-z]:[\\/]/i.test(input)) throw new Error('需要带盘符的本地 Windows 绝对路径')
  const parts = input.slice(3).split(/[\\/]+/).filter(part => part && part !== '.').map(segment)
  if (!parts.length) throw new Error('不能使用卷根目录')
  return path.join(input[0].toUpperCase() + ':\\', ...parts)
}

// Check each ancestor before traversing it, including directory junctions. Cache
// directory checks only for this scan; callers must recheck before launching.
function checker() {
  const dirs = new Set()
  return async function check(target, directory = false) {
    let current = target.slice(0, 3)
    for (const part of target.slice(3).split('\\')) {
      current = path.join(current, segment(part))
      const dir = directory || current !== target
      if (dir && dirs.has(current)) continue
      const stat = await lstat(current)
      if (stat.isSymbolicLink()) throw new Error(`不允许符号链接或联接：${current}`)
      if (dir) {
        if (!stat.isDirectory()) throw new Error(`不是目录：${current}`)
        if ((await realpath(current)).toLowerCase() !== current.toLowerCase()) throw new Error(`目录发生重定向：${current}`)
        dirs.add(current)
      } else {
        if (!stat.isFile() || !stat.size) throw new Error(`不是非空文件：${target}`)
        return stat.size
      }
    }
  }
}

async function text(check, file, limit) {
  if (await check(file) > limit) throw new Error(`${path.basename(file)} 过大`)
  return (await readFile(file, 'utf8')).replace(/^\uFEFF/, '').trim()
}

async function metadata(check, dir, weights) {
  const name = path.basename(dir)
  let raw
  try {
    raw = await text(check, path.join(dir, 'model.json'), 16384)
  } catch (error) {
    if (error.code !== 'ENOENT' || !legacy.has(name)) throw error
    const [label, vendor] = legacy.get(name)
    const folder = path.join('Qwen4-Strata', vendor, 'UD-Q5_K_XL')
    const source = path.join(weights, folder)
    await check(source, true)
    const shards = (await readdir(source)).filter(file => /00002-of-00002\.gguf$/i.test(file))
    if (shards.length !== 1) throw new Error(`需要唯一 PLE 分片：${source}`)
    return { id: `qwen4-${name}`, label, ple: path.join(folder, segment(shards[0])) }
  }
  try { return JSON.parse(raw) } catch { throw new Error('model.json 不是有效 JSON') }
}

function validText(value, max) {
  return typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x1f\x7f]/.test(value)
}

// Match adapter.prepared: GGUF string type (u32 LE) and byte length (u64 LE).
const architecture = Buffer.from('general.architecture\x08\0\0\0\x08\0\0\0\0\0\0\0qwen4exp')
async function checkGGUF(check, file, marker) {
  await check(file)
  const handle = await open(file, 'r')
  try {
    const header = Buffer.alloc(65536)
    const { bytesRead } = await handle.read(header, 0, header.length, 0)
    if (header.toString('utf8', 0, 4) !== 'GGUF' || !header.subarray(0, bytesRead).includes(marker)) {
      throw new Error(`不匹配的 Qwen4 GGUF 文件头：${file}`)
    }
  } finally { await handle.close() }
}

async function inspectModel(check, dir, weights) {
  await check(dir, true)
  const { id, label, ple, description } = await metadata(check, dir, weights) ?? {}
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id)) throw new Error('model.json 的 id 无效')
  if (legacy.has(id.toLowerCase())) throw new Error(`model.json 使用了保留 id：${id}`)
  if (!validText(label, 128)) throw new Error('model.json 的 label 无效')
  if (description !== undefined && !validText(description, 512)) throw new Error('model.json 的 description 无效')
  if (typeof ple !== 'string' || !/\.gguf$/i.test(ple)) throw new Error('ple 应为权重目录内的相对 .gguf 路径')
  const file = path.join(weights, ...ple.split(/[\\/]/).map(segment))
  await checkGGUF(check, file, 'per_layer_token_embd.weight')
  await checkGGUF(check, path.join(dir, 'trunk40.gguf'), architecture)
  for (const name of modelFiles) await check(path.join(dir, name))
  return { id, label: label.trim(), dir, ple: file, ...(description && { description: description.trim() }) }
}

export async function inspectManaged({ root, weights = '', modelsPath = '' } = {}) {
  const result = { mode: 'managed', root: '', weights: '', modelsPath: '', runtimeReady: false, ready: false, issues: [], models: [] }
  const { issues, models } = result
  const check = checker()
  try {
    if (process.platform !== 'win32') throw new Error('受管运行环境仅支持 Windows')
    result.root = absolute(root)
    await check(result.root, true)
    for (const file of runtimeFiles) {
      try { await check(path.join(result.root, file)) } catch (error) { issues.push(`${file}：${error.message}`) }
    }
    try {
      const version = await text(check, path.join(result.root, 'runtime/VERSION'), 128)
      if (version !== '0.1.95') throw new Error(`发现版本 ${version}`)
    } catch (error) { issues.push(`需要 Strata Control 0.1.95：${error.message}`) }
    result.runtimeReady = !issues.length
    result.weights = absolute(weights === '' ? path.join(result.root, '../../Models/llm') : weights)
    result.modelsPath = absolute(modelsPath === '' ? path.join(result.root, 'models') : modelsPath)
    await check(result.weights, true)
    await check(result.modelsPath, true)
    const unique = new Map()
    const entries = await readdir(result.modelsPath, { withFileTypes: true })
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
      try {
        const model = await inspectModel(check, path.join(result.modelsPath, segment(entry.name)), result.weights)
        const key = model.id.toLowerCase()
        if (unique.has(key)) {
          issues.push(`${entry.name}：模型 id 重复，已排除所有同名项：${model.id}`)
          unique.set(key, null)
        } else unique.set(key, model)
      } catch (error) { issues.push(`${entry.name}：${error.message}`) }
    }
    for (const model of unique.values()) if (model) models.push(model)
    result.ready = result.runtimeReady && models.length > 0
  } catch (error) { issues.push(error.message) }
  if (!models.length) issues.push('没有可用的已转换 Qwen4 模型；仅有原始权重不足以启动。')
  return result
}

export async function candidates() {
  if (process.platform !== 'win32') return []
  const check = checker()
  const paths = [process.env.STRATA_HOME, path.join(homedir(), 'Strata'), path.join(homedir(), 'AI/Services/Strata')]
  if (process.env.LOCALAPPDATA) paths.push(path.join(process.env.LOCALAPPDATA, 'Strata'))
  for (const source of [fileURLToPath(import.meta.url), process.execPath]) {
    paths.push(path.join(path.parse(source).root, 'AI/Services/Strata'))
  }
  const found = new Map()
  for (const input of paths) {
    try {
      const dir = absolute(input)
      await check(dir, true)
      found.set(dir.toLowerCase(), dir)
    } catch { /* Missing or redirected candidates are not offers to execute. */ }
  }
  return [...found.values()]
}
