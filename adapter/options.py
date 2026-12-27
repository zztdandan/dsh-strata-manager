"""Single-card Windows Qwen4 settings. python -B options.py prints the UI schema."""
import json
import math
from sampling import SAMPLING, apply_sampling


def choice(key, label, default, choices, help):
    return dict(key=key, label=label, help=help, type='select', choices=choices, default=default)


def number(key, label, default, lo, hi, help, step=1):
    return dict(key=key, label=label, help=help, type='int' if step == 1 else 'float',
                min=lo, max=hi, step=step, default=default)


def switch(key, label, help, default=False):
    return dict(key=key, label=label, help=help, type='bool', default=default)


def group(name, *rows):
    return [dict(row, group=name) for row in rows]


OPTIONS = [
    *group('常用',
        choice('effort', '推理强度', 'high', ['off', 'low', 'high', 'xhigh'], 'off 关闭思考；low 较快，high 是模型默认，xhigh 可能占用更多输出和时间。请求可覆盖。'),
        number('reasoning_budget_tokens', '思考预算（tokens）', 0, 0, 38000, '0 不额外限制。思考和正文共用输出额度；建议为正文留足空间。请求可覆盖。')),
    *group('性能',
        number('spec', '验证窗口（tokens）', 2, 2, 8, '当前原生包至少为 2；增大可能提高重复片段的吞吐，也会增加验证开销。不会加载 MTP 草稿模型。'),
        number('suffixDraft', '后缀匹配下限（tokens）', 3, 0, 64, '从前文重复片段找候选；越大匹配越严格，0 关闭后缀提议。'),
        number('lookupMaxT', '前文查找窗口（tokens）', 12, 0, 16, '0 禁用扩展窗口。复用代码时较大窗口可能更快，额外计算图会占显存。'),
        number('shortRead', '短输入阈值（tokens）', 64, 0, 4096, '不超过此长度的新增输入走解码窗口，超过时批量预填充。0 关闭。'),
        switch('prefillHeadAlias', '预填充暂卸输出层', '读新提示时腾出显存，生成前再加载输出层，可能延长首字等待。'),
        switch('deterministic', '确定性计算', '未命中缓存的专家也交给 GPU，减少执行顺序差异，可能较慢；不会固定采样随机性。')),
    *group('显存与专家',
        number('expertCache', '显存专家槽位', 0, 0, 10240, '0 由引擎按显存自动分配；手动值为专家数量，不是 MiB。过大可能挤占上下文和桌面显存。'),
        number('kvResident', '每层驻留 KV（tokens）', -1, -1, 199999, '-1 按总显存和内存自动选择；探测失败时 64K 及以上窗口默认驻留 32768（已知内存不足 16 GiB 时除外）。0 全放显存，手动流式驻留需至少 20480 且小于窗口。其余 KV 占锁页内存。'),
        switch('kvGrow', '按需增长 KV', '按实际长度逐步让出专家显存，不与流式驻留或弹性显存并用。需默认专家内存模式和足够 RAM。'),
        switch('vramElastic', '弹性显存', '分段分配专家缓存，供本机管理接口在请求间调整；需要 NVIDIA 驱动支持。不改变访问权限。'),
        choice('vramSegmentMiB', '显存分段（MiB）', 512, [128, 256, 512, 1024], '仅弹性显存启用时生效。小分段便于细调，大分段减少管理开销。'),
        choice('expertMemory', '专家内存模式', 'auto', ['auto', 'resident', 'mmap'], 'auto 优先使用常驻区；resident 在内存有限时尽量锁页并可回退；mmap 依赖系统文件缓存，冷启动可能慢。'),
        number('ramKeepGiB', '专家加载预留内存（GiB）', 0, 0, 48, '0 能放下就使用常驻区；调高为其他应用留空间，可能增加磁盘读取。不是进程总内存上限。'),
        number('adaptMinGain', '专家换入收益阈值', 1.5, 0, 100, '新专家的衰减路由计数超过旧专家的最小差值。越大换入越保守。', 0.1),
        choice('adaptAsync', '异步调换专家', 'auto', ['auto', 'off', 'on'], 'auto 由引擎试选，off 阻塞等待，on 在验证窗口间交换。异步可能令结果不完全一致。')),
    *group('CPU 与 PLE',
        number('poolWorkers', 'CPU 专家工作线程', 0, 0, 16, '0 按物理核心自动分配；过多线程可能增加争用。'),
        number('poolTasks', '每阶段专家任务数', 0, 0, 4096, '0 默认每个参与线程约 3 个任务；调高可改善负载均衡，也会增加调度开销。'),
        choice('hostCore', '主线程核心', 'first', ['first', 'last', 'sibling'], 'first 首个物理核心，last 末个核心，sibling 使用首核的另一条硬件线程，可试避开设备中断。'),
        switch('noHostWorker', '主线程不参与专家计算', '让主线程专注调度，CPU 专家计算少一个参与者；仅建议对比测试。'),
        choice('pleIo', 'PLE 查表方式', 'auto', ['auto', 'direct', 'mmap', 'ram', 'anon'], 'auto 由引擎判断；direct 直读 SSD，mmap 使用文件缓存，ram 锁定整表，anon 读入可换页内存。后两者需大量可用内存。'),
        number('pleRowCache', 'PLE 缓存行数', 1048576, 0, 4194304, '每行数据约 90 字节。增大可减少重复读取但占用 RAM，0 关闭。'),
        number('pleInflight', 'PLE 在途读取数', 256, 1, 1024, '同时提交给 SSD 的读取数量；直读时适用。过高可能增加磁盘竞争。'),
        switch('pleSyncSubmit', '主线程提交 PLE 读取', '默认由独立 I/O 线程提交，开启改在生成线程提交，可能减少并行度。')),
    *group('生成与缓存',
        switch('fitMaxTokens', '自动缩短超窗输出', '输出上限超过剩余窗口时自动缩短；关闭则返回 400。输入本身超窗始终拒绝。', True),
        number('promptCache', '提示检查点数量', 6, 0, 32, '跨请求保留提示状态，每个约占 118 MB 内存。0 关闭，重复输入需重读。'),
        number('promptCacheEvery', '检查点间隔（tokens）', 16384, 0, 200000, '每读入指定数量的新提示保存一次检查点。0 不按间隔保存。'),
        switch('promptCacheTail', '提示末尾检查点', '在靠近末尾的分块边界额外保存一次。需检查点数量和间隔都大于 0。'),
        switch('promptCacheSpread', '分散检查点', '在前文和末尾分布检查点，适合经常改写历史的客户端；需启用提示检查点。'),
        number('conversationCacheMiB', '暂停会话预算（MiB）', -1, -1, 16384, '-1 按可用内存自动分配，0 关闭，正数限制暂停会话的 RAM 用量。'),
        number('conversationCacheSlots', '暂停会话数量', 4, 1, 32, '最多保留多少个暂停会话，仍受会话内存预算限制；不增加并发。'),
        number('conversationCacheSwapBlockMiB', 'KV 交换块（MiB）', 0, 0, 256, '暂停及恢复时分块交换主机 KV，0 关闭分块交换。'),
        number('conversationCacheMinFreeMiB', '暂停会话内存余量（MiB）', 8192, 1024, 32768, '暂停或恢复会话时须保留的可用内存。过低可能引起换页。'),
        number('conversationCacheMinTokens', '暂停会话最短长度（tokens）', 0, 0, 200000, '短于该长度的会话不缓存，减少短请求挤占长会话；0 不限。'),
        number('conversationCacheParkGain', '再次暂停的增量（tokens）', 0, 0, 200000, '相较上次快照至少增长这么多才再次保存。0 每轮可保存。'),
        number('conversationCacheRewindKeep', '回退容忍长度（tokens）', 0, 0, 200000, '客户端省略末尾思考等内容时，回退不超过此值则跳过旧分支快照。0 不跳过。')),
    *group('队列与服务',
        number('maxQueue', '最大排队请求数', -1, -1, 4096, '单槽之外可等待的请求数；-1 不设上限，0 忙时立即拒绝。对外服务建议设置有限值。'),
        number('queueTimeout', '排队超时（秒）', 0, 0, 600, '0 不设超时。启用时至少 0.1 秒，需设置最大排队请求数；等待首次调度超时返回 429。', 0.1),
        number('shutdownTimeout', '停机等待（秒）', 10, 0, 30, '停止时等待在途请求完成，超时后取消。0 立即取消；为管理进程的退出期限保留余量。'),
        switch('lazy', '首次请求再加载', '先启动 API，首个推理请求才加载权重。启动更快，但首个请求可能等待较久。'),
        number('idleUnload', '空闲卸载（秒）', 0, 0, 86400, '0 常驻。空闲达到此时间后释放模型，API 继续监听，下次请求重新加载。'),
        number('minFreeVramMiB', '重载最低空闲显存（MiB）', 0, 0, 16384, '按需重载前检查显存，余量不足可能返回 503。0 不检查；不替代初次启动的显存预留。')),
    *SAMPLING,
]
DEFAULTS = {o['key']: o['default'] for o in OPTIONS}


def normalize(c):
    c = {**DEFAULTS, **c}
    for o in OPTIONS:
        key, kind = o['key'], o['type']
        value = c[key]
        if kind == 'select':
            valid = any(type(value) is type(item) and value == item for item in o['choices'])
        elif kind == 'bool':
            valid = type(value) is bool
        else:
            valid = type(value) is int or (kind == 'float' and type(value) is float and math.isfinite(value))
            if valid and not o['min'] <= value <= o['max']:
                raise ValueError(f"{o['label']} ({key}) 范围 {o['min']}–{o['max']}")
        if not valid:
            raise ValueError(f"{o['label']} ({key}) 类型或取值无效")
    budget = c['reasoning_budget_tokens']
    if budget > (c['output'] or min(38000, c['context'] - 8)):
        raise ValueError('思考预算不能超过输出额度或窗口余量')
    if c['queueTimeout'] and (c['queueTimeout'] < 0.1 or c['maxQueue'] < 0):
        raise ValueError('排队超时至少 0.1 秒且需设置最大排队请求数')
    if c['kvResident'] > 0 and not 20480 <= c['kvResident'] < c['context']:
        raise ValueError('KV 流式驻留至少 20480 且必须小于窗口；自动用 -1，全显存用 0')
    if c['kvGrow'] and (c['kvResident'] > 0 or c['vramElastic'] or c['expertMemory'] != 'auto' or c['ramKeepGiB']):
        raise ValueError('按需增长 KV 需要默认专家内存模式、零内存预留，且不能同时使用流式驻留或弹性显存')
    if c['adaptAsync'] == 'on' and (c['deterministic'] or c['expertMemory'] == 'mmap'):
        raise ValueError('强制异步调换不能与确定性计算或 mmap 专家模式并用')
    if c['promptCacheTail'] and not (c['promptCache'] and c['promptCacheEvery']):
        raise ValueError('提示末尾检查点需要非零检查点数量和间隔')
    if c['promptCacheSpread'] and not c['promptCache']:
        raise ValueError('分散检查点需要启用提示检查点')
    return c


# Only these literal switches may reach the engine. Leave untouched defaults to
# Control (notably PLE auto-selection and its Windows conversation RAM floor).
ENGINE_VALUES = {
    'suffixDraft': '--suffix-draft', 'lookupMaxT': '--lookup-max-t', 'shortRead': '--short-read',
    'ramKeepGiB': '--ram-keep-gib', 'adaptMinGain': '--adapt-min-gain',
    'poolWorkers': '--pool-workers', 'poolTasks': '--pool-tasks', 'hostCore': '--host-core',
    'pleIo': '--ple-io', 'pleRowCache': '--ple-row-cache', 'pleInflight': '--ple-inflight',
    'promptCache': '--prompt-cache', 'promptCacheEvery': '--prompt-cache-every',
    'conversationCacheMiB': '--conversation-cache-mib', 'conversationCacheSlots': '--conversation-cache-slots',
    'conversationCacheSwapBlockMiB': '--conversation-cache-swap-block-mib',
    'conversationCacheMinFreeMiB': '--conversation-cache-min-free-mib',
    'conversationCacheMinTokens': '--conversation-cache-min-tokens',
    'conversationCacheParkGain': '--conversation-cache-park-gain',
    'conversationCacheRewindKeep': '--conversation-cache-rewind-keep',
}
ENGINE_SWITCHES = {
    'prefillHeadAlias': '--prefill-head-alias', 'deterministic': '--deterministic',
    'kvGrow': '--kv-grow', 'noHostWorker': '--no-host-worker', 'pleSyncSubmit': '--ple-sync-submit',
    'promptCacheTail': '--prompt-cache-tail', 'promptCacheSpread': '--prompt-cache-spread',
}


def configure(c, cfg, opts):
    args = cfg['args']
    for flag, value in [('--vram-reserve-mib', c['reserve']), ('--prefill', c['chunk']),
                        ('--spec', c['spec']), ('--expert-cache', c['expertCache'] or 'auto')]:
        args[args.index(flag) + 1] = str(value)
    if c['kvResident'] != -1 or c['kvGrow']:
        if '--kv-resident' in args:
            pos = args.index('--kv-resident')
            del args[pos:pos + 2]
        if not c['kvGrow']:
            args.extend(['--kv-resident', str(c['kvResident'])])
    if c['vramElastic']:
        cfg.update(vram_elastic=True, vram_segment_mib=c['vramSegmentMiB'])
    if c['expertMemory'] != 'auto':
        args.append({'resident': '--resident-experts', 'mmap': '--mmap-experts'}[c['expertMemory']])
    if c['adaptAsync'] != 'auto' or c['deterministic']:
        args.extend(['--adapt-async', '1' if c['adaptAsync'] == 'on' else '0'])
    for key, flag in ENGINE_VALUES.items():
        # With an explicit budget Control otherwise silently sets a 1024-token threshold.
        if c[key] != DEFAULTS[key] or (key == 'conversationCacheMinTokens' and c['conversationCacheMiB'] > 0):
            args.extend([flag, str(c[key])])
    args.extend(flag for key, flag in ENGINE_SWITCHES.items() if c[key])
    cfg['reasoning_budget_tokens'] = c['reasoning_budget_tokens']
    apply_sampling(c, cfg)
    opts.extend(['--shutdown-timeout', str(c['shutdownTimeout']),
                 '--fit-max-tokens' if c['fitMaxTokens'] else '--no-fit-max-tokens'])
    if c['lazy']:
        opts.append('--lazy')
    for key, flag in [('maxQueue', '--max-queue'), ('queueTimeout', '--queue-timeout'),
                      ('idleUnload', '--idle-unload'), ('minFreeVramMiB', '--min-free-vram-mib')]:
        if c[key] != DEFAULTS[key]:
            opts.extend([flag, str(c[key])])


if __name__ == '__main__':
    print(json.dumps(OPTIONS, allow_nan=False))
