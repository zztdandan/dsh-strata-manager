import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { candidates, inspectManaged } from './discovery.js'

const windows = { skip: process.platform !== 'win32' }
const shard = 'GGUFper_layer_token_embd.weight'
const typeAndLength = Buffer.alloc(12)
typeAndLength.writeUInt32LE(8)
typeAndLength.writeBigUInt64LE(8n, 4)
const trunk = Buffer.concat([Buffer.from('GGUFgeneral.architecture'), typeAndLength, Buffer.from('qwen4exp')])

async function put(dir, file, content = 'fixture') {
  const dest = join(dir, file)
  await mkdir(join(dest, '..'), { recursive: true })
  await writeFile(dest, content)
}

async function fixture(t) {
  const base = await mkdtemp(join(tmpdir(), 'Strata 发现-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, '服务', '便携 环境')
  const weights = join(base, 'Models', 'llm')
  const modelsPath = join(root, 'models')
  await mkdir(modelsPath, { recursive: true })
  await put(weights, '共享 权重/分片.gguf', shard)
  await put(root, 'runtime/VERSION', '0.1.95\r\n')
  for (const file of [
    'runtime/python/python.exe', 'runtime/strata_control/qwen4_family.py', 'runtime/serve/server.py',
    'engine/strata.exe', 'engine/cublas64_13.dll', 'engine/cublasLt64_13.dll',
    'share/tokenizer/tokenizer.json', 'share/tokenizer/merges.txt', 'share/tokenizer/token_type.json',
    'share/tokenizer/vocab.json', 'share/tokenizer/chat_template.jinja',
  ]) await put(root, file)
  return { root, weights, modelsPath, base }
}

async function add(modelsPath, name, overrides = {}) {
  const dir = join(modelsPath, name)
  await put(dir, 'trunk40.gguf', trunk)
  for (const file of ['pack/index.txt', 'pack/dense.bin', 'expert-profile-40x256.bin']) await put(dir, file)
  if (overrides) await put(dir, 'model.json', '\uFEFF' + JSON.stringify({ id: name, label: `模型 ${name}`, ple: '共享 权重/分片.gguf', ...overrides }))
  return dir
}

test('中文、空格、默认目录和多模型；候选只发现，不运行', windows, async t => {
  const { root, weights, modelsPath } = await fixture(t)
  await add(modelsPath, '甲 模型', { id: 'q4-A', description: '短描述' })
  await add(modelsPath, 'second')
  const found = await inspectManaged({ root: root.replaceAll('\\', '/') + '/' })
  assert.equal(found.runtimeReady && found.ready, true)
  assert.deepEqual(found.issues, [])
  assert.equal(found.weights, weights)
  assert.equal(found.modelsPath, modelsPath)
  assert.equal(found.models.length, 2)
  assert.deepEqual(found.models.find(m => m.id === 'q4-A'), {
    id: 'q4-A', label: '模型 甲 模型', description: '短描述', dir: join(modelsPath, '甲 模型'), ple: join(weights, '共享 权重/分片.gguf'),
  })
  const previous = process.env.STRATA_HOME
  try {
    process.env.STRATA_HOME = root
    assert.equal((await candidates())[0], root)
  } finally {
    if (previous === undefined) delete process.env.STRATA_HOME
    else process.env.STRATA_HOME = previous
  }
})

test('自定义目录：无效元数据、重名和破损文件不阻止其他模型', windows, async t => {
  const { root, base } = await fixture(t)
  const modelsPath = join(base, '外部 转换')
  const weights = join(base, '外部 权重')
  await put(weights, '共享 权重/分片.gguf', shard)
  await add(modelsPath, 'base', { id: 'custom' })
  await add(modelsPath, 'one', { id: 'same' })
  await add(modelsPath, 'two', { id: 'SAME' })
  await add(modelsPath, 'reserved', { id: 'Base' })
  await add(modelsPath, 'reserved2', { id: 'heretic' })
  await add(modelsPath, 'bad-id', { id: 'a/b' })
  await put(modelsPath, 'heretic/model.json', '{')
  await put(await add(modelsPath, 'broken'), 'trunk40.gguf', 'bad')
  await put(await add(modelsPath, 'wrong-arch'), 'trunk40.gguf', shard)
  await put(weights, 'wrong.gguf', trunk)
  await add(modelsPath, 'wrong-ple', { ple: 'wrong.gguf' })
  await put(await add(modelsPath, 'empty'), 'pack/dense.bin', '')
  await add(modelsPath, 'missing', { ple: 'missing.gguf' })
  const found = await inspectManaged({ root, modelsPath, weights })
  assert.equal(found.ready, true)
  assert.deepEqual(found.models.map(m => m.id), ['custom'])
  for (const reason of ['重复', 'bad-id', 'heretic', 'broken', 'empty', 'missing']) assert.ok(found.issues.some(i => i.includes(reason)), reason)
})

test('路径限定：拒绝设备、UNC、ADS、上级目录和越界联接', windows, async t => {
  const { root, base, weights, modelsPath } = await fixture(t)
  for (const input of ['relative', 'X:relative', '\\\\server\\share', '\\\\?\\C:\\test', '\\\\.\\pipe\\name', root + ':ads', root + '\\NUL.txt']) {
    assert.equal((await inspectManaged({ root: input })).root, '')
  }
  await put(base, 'outside/file.gguf', shard)
  await symlink(join(base, 'outside'), join(weights, 'link'), 'junction')
  await symlink(join(base, 'outside'), join(modelsPath, 'outside'), 'junction')
  for (const [i, ple] of ['../../outside/file.gguf', 'link/file.gguf', join(base, 'outside/file.gguf'), 'x:ads.gguf', '/file.gguf'].entries()) {
    await add(modelsPath, `model-${i}`, { ple })
  }
  const result = await inspectManaged({ root })
  assert.equal(result.ready, false)
  assert.equal(result.models.length, 0)
  assert.ok(result.issues.some(x => x.includes('联接')))
  assert.equal((await inspectManaged({ root, weights: join(weights, 'link') })).ready, false)
  await symlink(root, join(base, 'shortcut'), 'junction')
  assert.equal((await inspectManaged({ root: join(base, 'shortcut') })).runtimeReady, false)
})

test('只有权重、运行环境缺失或版本不符时返回诊断', windows, async t => {
  const { root, modelsPath } = await fixture(t)
  const empty = await inspectManaged({ root })
  assert.equal(empty.runtimeReady, true)
  assert.equal(empty.ready, false)
  assert.match(empty.issues.join(), /原始权重/)
  assert.equal((await inspectManaged({ root: join(root, 'missing') })).runtimeReady, false)
  await add(modelsPath, 'test')
  await put(root, 'runtime/VERSION', '0.1.96')
  await put(root, 'engine/cublas64_13.dll', '')
  const invalid = await inspectManaged({ root })
  assert.equal(invalid.runtimeReady, false)
  assert.equal(invalid.ready, false)
  assert.match(invalid.issues.join(), /0\.1\.95/)
  assert.match(invalid.issues.join(), /cublas64/)
})

test('旧版只认唯一第二分片，不要求写入元数据', windows, async t => {
  const { root, weights, modelsPath } = await fixture(t)
  for (const [name, vendor] of [['base', 'Unsloth'], ['heretic', 'OS-Software/Heretic-v3']]) {
    await add(modelsPath, name, null)
    await put(weights, `Qwen4-Strata/${vendor}/UD-Q5_K_XL/sample-00002-of-00002.gguf`, shard)
  }
  assert.deepEqual((await inspectManaged({ root })).models.map(m => m.id), ['qwen4-base', 'qwen4-heretic'])
  await put(weights, 'Qwen4-Strata/Unsloth/UD-Q5_K_XL/other-00002-of-00002.gguf', shard)
  assert.deepEqual((await inspectManaged({ root })).models.map(m => m.id), ['qwen4-heretic'])
})
