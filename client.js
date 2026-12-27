window.__ModuleLoader__.load({
  id: 'dsh-strata-manager',
  factory(require) {
    const { createElement: h, useState, useRef, useId, useEffect, useSyncExternalStore } = require('react')
    const ns = 'strata-manager', id = 'dsh-strata-manager'
    const words = {
      findOptions: ['搜索高级参数：显存、采样、idle…','Search advanced settings…'], noMatches: ['未找到匹配项，清空搜索可显示全部分组。','No matches. Clear the search to show all groups.'],
      nextScope: ['已保存的下次启动范围','Saved access for next start'], afterStart: ['下次启动生效','Applies on next launch'], sharedCap: ['思考和正文共用','Shared by reasoning and answer'],
      title: ['Strata 工作台', 'Strata workbench'], nav: ['Strata', 'Strata'],
      sleeping: ['按需待机', 'Standby'], sleepHint: ['API 已就绪，模型权重尚未加载。首个请求会自动加载，响应需要更长时间。', 'API ready. The first request loads the model and takes longer.'],
      k8v4: ['k8v4 · 未实测', 'k8v4 · untested'], fp8: ['FP8 · 未实测', 'FP8 · untested'],
      registration: ['就绪后自动加入 DSH 模型列表', 'List ready models in DSH'],
      regHint: ['立即保存，不切换默认模型。', 'Saved immediately. Does not change the default model.'],
      actual: ['当前输出上限', 'Live output cap'], capNext: ['下次启动 · 单次输出上限', 'Next launch · output cap'],
      remaining: ['随剩余窗口', 'Remaining context'], capNote: ['Control 通过 max_tokens 限制输出，实际长度还取决于请求和剩余窗口。', 'Control applies max_tokens. Requests and remaining context may further limit output.'],
      stopConfirm: ['确认停止', 'Confirm stop'], goLogs: ['查看日志', 'View logs'], goCommand: ['查看预览', 'View preview'],
      badList: ['请填 1–128 个 IPv4 地址或规范网段（如 192.168.1.0/24），不能使用 /0。', 'Enter 1–128 IPv4 addresses or network bases, excluding /0.'],
      stopped: ['已停止', 'Stopped'], starting: ['正在加载', 'Starting'], ready: ['服务就绪', 'Ready'], stopping: ['正在停止', 'Stopping'], failed: ['运行失败', 'Failed'], external: ['端口被占用', 'Port in use'],
      status: ['刷新状态', 'Refresh'], start: ['按当前配置启动', 'Start with these settings'], stop: ['停止服务', 'Stop service'], save: ['保存配置', 'Save settings'], preview: ['启动预览', 'Launch preview'], reset: ['恢复已保存值', 'Revert edits'],
      active: ['运行配置', 'Active settings'], settings: ['常用参数', 'Core settings'], advanced: ['高级配置', 'Advanced settings'], draft: ['尚未保存', 'Unsaved'], saved: ['已保存', 'Saved'],
      restart: ['保存不影响运行中的服务。请手动停止后再启动以应用更改。', 'Saving does not affect a running service. Stop and start manually to apply changes.'],
      transient: ['直接启动使用当前参数，不会替你保存。', 'Starting uses these settings without saving them.'],
      model: ['模型', 'Model'], context: ['上下文 · tokens', 'Context · tokens'], kv: ['KV 缓存', 'KV cache'], auto: ['自动', 'Auto'], reserve: ['预留显存 · MiB', 'Reserved VRAM · MiB'], chunk: ['预填充分块', 'Prefill chunk'], output: ['输出上限 · tokens', 'Output cap · tokens'], port: ['服务端口', 'Service port'], access: ['访问范围', 'Network access'],
      setup: ['连接 Strata', 'Connect Strata'], change: ['更改连接', 'Change connection'], mode: ['连接方式', 'Connection mode'],
      managed: ['托管便携版 · Windows x64', 'Manage portable Strata · Windows x64'], api: ['连接已运行的 API', 'Connect to a running API'],
      install: ['还没有环境？在官方 Strata Terminal 运行 strata launch，按提示选择引擎和模型。服务启动后，选择「连接已运行的 API」并填入实际端口。插件不会安装引擎或下载模型。', 'Getting started? Run strata launch in the official Strata Terminal, choose an engine and model, then select “Connect to a running API” and enter its port. This plugin does not install engines or download models.'],
      apiHint: ['仅连接本机 127.0.0.1 的 OpenAI 兼容服务。请在 Strata 中启停服务、切换模型和调整参数。', 'Connect only to a local OpenAI-compatible service at 127.0.0.1. Manage the service, model and settings in Strata.'],
      root: ['Strata 便携根目录 · 绝对路径', 'Portable Strata root · absolute path'], candidates: ['候选目录', 'Suggested roots'],
      rootHint: ['选择包含 runtime、engine、share/tokenizer 和 models 的本机目录。Python 适配器由插件提供。', 'Choose a local folder containing runtime, engine, share/tokenizer and models. The plugin supplies the Python adapter.'],
      modelsPath: ['模型目录（可选）', 'Model folder (optional)'], weights: ['共享 PLE 目录（可选）', 'Shared PLE folder (optional)'],
      pathHint: ['使用绝对路径。留空时模型目录为根目录下的 models，共享 PLE 使用标准相邻目录 AI/Models/llm。', 'Use absolute paths. Defaults: models under the portable root and the standard adjacent AI/Models/llm directory for shared PLE files.'],
      modelGuide: ['托管模式支持已转换的 Qwen4。每个模型子目录放入 model.json，包含 id、label、ple；ple 是相对于共享 PLE 目录的路径。补齐后刷新。其他原生模型请用 API 模式。', 'Managed mode requires converted Qwen4 models. Put model.json in each model subfolder with id, label and ple, a path relative to the shared PLE folder. Refresh after adding files. Use API mode for other native models.'],
      missing: ['模型不可用，请重新选择', 'Model unavailable. Select another model'], discovered: ['发现的模型', 'Discovered models'], noModels: ['未发现可用模型', 'No available models found'],
      inspect: ['检查连接', 'Check connection'], checked: ['检查通过', 'Check passed'], checkFailed: ['检查未通过', 'Check failed'], checkHint: ['检查不会启动外部程序，也不会保存连接。', 'Checking does not launch external programs or save the connection.'],
      trustManaged: ['我信任以上目录和模型，允许插件在启动时运行其中的程序。', 'I trust these folders and models and allow the plugin to run programs from them on launch.'],
      trustApi: ['我信任此本机服务，允许向它发送模型请求。', 'I trust this local service and allow model requests to be sent to it.'],
      connect: ['保存并连接', 'Save and connect'], disconnect: ['断开连接', 'Disconnect'], disconnectConfirm: ['确认断开连接', 'Confirm disconnect'],
      stopFirst: ['请先停止托管服务，再更改或断开连接。', 'Stop the managed service before changing or disconnecting it.'], unsaved: ['更换或断开连接会丢弃尚未保存的参数。', 'Changing or disconnecting will discard unsaved settings.'],
      modelHelp: ['选择本机已有的权重版本。', 'Choose an installed model variant.'], contextHelp: ['输入和输出共用窗口，长窗口占用更多显存。', 'Input and output share this window. Larger windows use more VRAM.'], outputHelp: ['填 0 自动分配，最多 38,000。', 'Use 0 for automatic allocation. Maximum 38,000.'],
      kvHelp: ['低位缓存更省显存，可能影响精度。k8v4 使用 INT8 键和 Q4 值；FP8 使用 CUDA E4M3。', 'Lower precision saves VRAM. k8v4 uses INT8 keys and Q4 values; FP8 uses CUDA E4M3.'],
      reserveHelp: ['为桌面和其他程序留出显存。显存不足时可适当调高。', 'Reserve VRAM for the desktop and other apps. Increase if memory runs low.'],
      chunkHelp: ['每批处理的输入 token 数。减小可降低显存峰值。', 'Number of input tokens per batch. Reduce to lower peak VRAM.'],
      portHelp: ['选择未被占用的监听端口。', 'Choose an unused listening port.'], accessHelp: ['默认仅本机可用。家庭设备建议使用白名单。', 'Local by default. Prefer an allowlist for household devices.'],
      local: ['仅本机', 'Local only'], all: ['所有 IPv4 地址', 'All IPv4 addresses'], allow: ['本机及白名单', 'Local + allowlist'], addresses: ['允许的 IPv4 / CIDR', 'Allowed IPv4 / CIDR'], addressesHelp: ['多个地址用逗号或换行分隔。', 'Separate entries with commas or new lines.'],
      risk: ['服务可能没有鉴权。能访问该端口的设备可以调用模型并消耗本机资源。请核对防火墙与以下范围。', 'The service may lack authentication. Reachable clients can use your model and resources. Check the firewall and scope.'],
      confirm: ['确认范围并继续', 'Confirm scope and continue'], cancel: ['取消', 'Cancel'], stopRisk: ['停止会中断正在生成的请求。确定停止吗？', 'Stopping interrupts active requests. Stop now?'],
      logs: ['实时日志', 'Live logs'], empty: ['暂无日志', 'No log entries yet'], follow: ['跟随末尾', 'Follow tail'], pause: ['暂停刷新', 'Pause logs'], resume: ['继续刷新', 'Resume logs'], loading: ['正在读取状态…', 'Reading status…'], unavailable: ['状态不可用', 'Status unavailable'], error: ['请求失败', 'Request failed'],
      invalid: ['请检查以下参数', 'Check these settings'], wide: ['允许网络访问，保存或启动前需确认。', 'Network access requires confirmation before saving or starting.'],
      off: ['关闭', 'Off'], low: ['低', 'Low'], high: ['高', 'High'], xhigh: ['极高', 'Extra high'], on: ['开启', 'On'],
      samplingOff: ['当前使用模型默认采样。开启自定义采样后，下列参数才会生效。', 'Using model sampling defaults. Enable custom sampling to apply these values.'],
      defaults: ['默认', 'Default'], previewHelp: ['随参数更新，仅供查看，不执行命令。', 'Updates as you edit. No commands are executed.'],
      '网络': ['网络', 'Network'], '性能': ['性能', 'Performance'], '采样': ['采样', 'Sampling'], '显存与专家': ['显存与专家', 'VRAM and experts'], 'CPU 与 PLE': ['CPU 与 PLE', 'CPU and PLE'], '生成与缓存': ['生成与缓存', 'Generation and cache'], '队列与服务': ['队列与服务', 'Queue and service'],
      workbench: ['工作台', 'Workbench'], liveLoad: ['实时负载', 'Live load'], views: ['Strata 视图', 'Strata views'],
      liveReading: ['正在读取监控数据…', 'Reading monitoring data…'], liveWaiting: ['等待首个测量样本', 'Waiting for a measured sample'],
      liveStale: ['采样已过时，以下为最后可用的数据。', 'Sampling is stale. Showing the last available data.'],
      liveError: ['读取监控失败，正在重试。', 'Monitoring request failed. Retrying.'], liveAt: ['最后采样', 'Last sample'], liveRequestsAt: ['请求采样', 'Requests sampled'],
      liveOffline: ['Strata 服务暂时不可达，请求数据可能已过时。', 'Strata is temporarily unreachable; request data may be stale.'],
      liveNA: ['不可用', 'Unavailable'], liveNoPoints: ['没有可用的测量样本', 'No measurements available'], liveRequestNA: ['此服务未提供可用的请求明细', 'Request details are unavailable for this service'],
      liveEngine: ['引擎上报', 'Engine-reported'], liveControl: ['Control 所见 · 部分', 'Observed by Control · partial'], liveDsh: ['DSH 所见 · 部分', 'Observed by DSH · partial'],
      liveInFlight: ['处理中（含排队）', 'In flight (incl. queue)'], liveExecuting: ['执行中', 'Executing'], liveQueued: ['排队中', 'Queued'],
      liveRequests: ['请求', 'Requests'], liveActive: ['当前请求', 'Active requests'], liveRecent: ['最近完成', 'Recently completed'],
      liveNoActive: ['未观察到当前请求', 'No active requests observed'], liveNoRecent: ['未观察到已完成请求', 'No completed requests observed'],
      liveRequest: ['请求 ID', 'Request ID'], livePhase: ['阶段', 'Phase'], liveQueuePosition: ['队列位置', 'Queue position'],
      liveStarted: ['开始时间', 'Started'], liveEnded: ['完成时间', 'Completed'], livePromptProgress: ['预填充进度', 'Prefill progress'],
      liveInput: ['输入', 'Input'], liveOutput: ['输出', 'Output'], liveCacheRead: ['读取缓存', 'Cache read'],
      liveCacheWrite: ['创建缓存', 'Cache creation'], liveFreshPrompt: ['新预填充', 'Fresh prefill'],
      liveCacheHelp: ['读取缓存是复用的输入 tokens；创建缓存只显示服务明确上报的写入量。新预填充不等于创建缓存；「—」表示未上报。',
        'Cache read is reused input tokens. Cache creation is only shown when reported explicitly. Fresh prefill is not a cache write; “—” means not reported.'],
      liveWindow: ['历史窗口', 'History window'], liveLast: ['最近', 'Last'], liveMinutes: ['分钟', ' min'],
      livePagination: ['请求列表分页', 'Request list pagination'], livePrevious: ['上一页', 'Previous'], liveNext: ['下一页', 'Next'],
      liveRows: ['条', ' requests'],
      liveQueueElapsed: ['已排队', 'Time in queue'], liveCompletedPrefill: ['已完成请求的预填充', 'Completed request prefill'],
      liveCompletedPrefillHint: ['每点为一个已完成请求的预填充速率，按请求完成时间绘制。', 'Each dot is one completed request’s prefill rate, plotted at its completion time.'],
      liveDecode: ['解码', 'Decode'], livePrefill: ['预填充', 'Prefill'], liveRunning: ['执行中（阶段未知）', 'Running (phase unknown)'],
      liveThroughput: ['逐请求速度', 'Per-request speed'], livePick: ['查看请求曲线', 'Request to chart'], liveNoSelection: ['暂无可选请求', 'No requests to select'],
      livePrefillSource: ['来源整体预填充', 'Source-wide prefill'], livePrefillNote: ['来源整体速率未归属于某个请求。', 'Source-wide throughput is not attributed to an individual request.'],
      liveMemory: ['内存', 'Memory'], liveVram: ['显存', 'VRAM'], liveRam: ['系统内存', 'System RAM'], liveProcess: ['进程内存', 'Process RAM'], liveUsed: ['已用', 'Used'], liveTotal: ['总量', 'Total'],
      liveProcessHint: ['进程内存仅表示受管 Strata 引擎进程的工作集，不包括其他进程。', 'Process RAM is the working set of the managed Strata engine process, excluding other processes.'],
      liveGpu: ['GPU', 'GPU'], liveCpu: ['CPU', 'CPU'], liveWall: ['实测整机（墙插）', 'Measured whole machine (wall)'], liveUnattributed: ['未归属', 'Unattributed'],
      livePower: ['功率', 'Power'], liveEnergy: ['采样窗口累计电量', 'Energy over the sample window'], liveCoverage: ['计量覆盖', 'Measured coverage'],
      livePowerNote: ['显卡和 CPU 读数不能代替整机实测。未归属项需要同步取得整机、GPU 和 CPU 读数；缺失值不计作零。', 'GPU and CPU readings do not substitute for a whole-machine measurement. Unattributed power needs aligned wall, GPU and CPU samples. Missing values are not counted as zero.'],
      liveLatest: ['最新值', 'Latest value'],
    }
    const css = `
      .strata-page{overflow:auto;min-width:0;min-height:0;width:100%;height:100%;flex:1;box-sizing:border-box;padding:clamp(12px,3vw,32px)}
      .strata-mgr{--line:var(--dsw-alias-border-l1);--muted:var(--dsw-alias-label-secondary);--accent:var(--dsw-alias-brand-primary);--panel:var(--dsw-alias-bg-layer-1);--warn:var(--dsw-alias-state-warn-primary);--bad:var(--dsw-alias-state-error-primary);display:grid;grid-template-columns:minmax(0,1fr);gap:14px;font-size:13px;line-height:1.55;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;margin-block:12px}
      .strata-page .strata-mgr{max-width:1080px;margin:0 auto 32px}.strata-mgr *{box-sizing:border-box}.strata-mgr h1{font-size:22px;letter-spacing:-.02em;margin:0;font-weight:600}
      .strata-mgr section{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:16px;border:1px solid var(--line);border-radius:15px;background:var(--panel)}
      .strata-mgr .savebar{position:sticky;top:0;z-index:2;background:var(--dsw-alias-bg-base);padding:8px 10px;border-radius:10px;box-shadow:0 1px 0 var(--line)}.strata-mgr .common{grid-template-columns:repeat(auto-fit,minmax(min(183px,100%),1fr))!important}.strata-mgr .field{scroll-margin-top:88px}.strata-mgr .searchbox{max-width:370px!important}.strata-mgr .disabled small{opacity:1}
      .strata-mgr .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.strata-mgr .spread{justify-content:space-between}.strata-mgr .grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(215px,100%),1fr));align-items:start}
      .strata-mgr .field{display:grid;gap:5px;min-width:0;font-weight:500}.strata-mgr .disabled{opacity:.65}.strata-mgr small{color:var(--muted);font-size:12px;font-weight:400}.strata-mgr strong{font-size:15px;font-weight:600}
      .strata-mgr :is(button,input,select,textarea){font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:9px;padding:7px 10px;min-width:0;max-width:100%;accent-color:var(--accent)}
      .strata-mgr :is(input:not([type=checkbox]),select,textarea){width:100%;font-size:13px;font-weight:400}.strata-mgr textarea{resize:vertical}.strata-mgr [aria-invalid=true]{border-color:var(--bad)}.strata-mgr button,.strata-mgr summary{cursor:pointer;font-weight:500}.strata-mgr button:hover:not(:disabled){border-color:var(--accent);background:var(--dsw-alias-bg-layer-2)}.strata-mgr button:disabled{opacity:.48;cursor:default}
      .strata-mgr .primary,.strata-mgr .badge{color:var(--accent);border-color:currentColor;background:color-mix(in srgb,currentColor 9%,var(--panel))}.strata-mgr .badge{border-radius:20px;padding:4px 10px;font-weight:600}.strata-mgr .ready{color:var(--dsw-alias-state-success-primary)}.strata-mgr .error,.strata-mgr .failed{color:var(--bad)}.strata-mgr .warn,.strata-mgr .external{color:var(--warn)}
      .strata-mgr pre{white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;max-height:290px;padding:12px;margin:0;border-radius:10px;font:12px/1.65 ui-monospace,Consolas,monospace;background:var(--dsw-alias-bg-base);border:1px solid var(--line);user-select:text}.strata-mgr progress{width:100%;height:5px;accent-color:var(--accent)}.strata-mgr .confirm{border-color:var(--warn);background:color-mix(in srgb,var(--warn) 7%,var(--panel))}
      .strata-mgr .group{border-top:1px solid var(--line);padding-top:12px}.strata-mgr summary small{margin-inline-start:10px}.strata-mgr details[open]>summary{margin-bottom:12px}.strata-mgr .hint{padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-base)}.strata-mgr .check{min-height:34px}.strata-mgr .check input{margin:0;width:16px;height:16px}
      .strata-mgr .connection{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}.strata-mgr .connection button{white-space:normal;overflow-wrap:anywhere}
      .strata-mgr .load-pane{display:contents}.strata-mgr .load-pane[role=tabpanel]{display:grid;min-width:0;grid-template-columns:minmax(0,1fr);gap:14px}.strata-mgr .load-pane[hidden]{display:none}
      .strata-mgr .load-tabs{border-bottom:1px solid var(--line);padding-bottom:7px}.strata-mgr .load-tabs button[aria-selected=true],.strata-mgr .load-switch button[aria-pressed=true]{color:var(--accent);border-color:currentColor;background:color-mix(in srgb,currentColor 9%,var(--panel))}
      .strata-mgr .load-overview{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(138px,100%),1fr));gap:8px}
      .strata-mgr .load-metric,.strata-mgr .load-chart{min-width:0;border:1px solid var(--line);border-radius:11px;padding:10px 12px;background:var(--dsw-alias-bg-base)}
      .strata-mgr .load-metric{display:grid;gap:2px}.strata-mgr .load-metric b{font-size:19px;font-variant-numeric:tabular-nums}.strata-mgr .load-metric small,.strata-mgr .load-metric b{line-height:1.35}
      .strata-mgr .load-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:10px}
      .strata-mgr .load-table{overflow:auto;max-height:330px;border:1px solid var(--line);border-radius:10px}.strata-mgr .load-table:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
      .strata-mgr .load-table table{width:100%;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}.strata-mgr .load-table :is(td,th){text-align:start;padding:7px 10px;border-bottom:1px solid var(--line)}
      .strata-mgr .load-table td:first-child{white-space:nowrap}.strata-mgr .load-table .load-request{background:none;border:0;padding:2px;color:var(--accent);font-variant-numeric:tabular-nums}.strata-mgr .load-request[aria-pressed=true]{text-decoration:underline;text-underline-offset:3px}.strata-mgr .load-table thead{position:sticky;top:0;background:var(--panel);color:var(--muted)}.strata-mgr .load-table tbody tr:last-child td{border-bottom:0}.strata-mgr .load-window{display:flex;align-items:center;gap:6px}.strata-mgr .load-window select{width:auto}
      .strata-mgr .load-chart{display:grid;gap:6px;margin:0}.strata-mgr .load-chart svg{width:100%;height:auto;display:block;overflow:visible}.strata-mgr .load-chart .load-empty{min-height:72px;display:grid;place-items:center;text-align:center}.strata-mgr .load-chart .load-legend{list-style:none;display:flex;flex-wrap:wrap;gap:4px 13px;padding:0;margin:0}.strata-mgr .load-legend li{font-size:12px}.strata-mgr .load-swatch{display:inline-block;width:14px;border-top:2px solid currentColor;margin-inline-end:6px;vertical-align:middle}.strata-mgr .load-pick{width:min(100%,290px)}
    `
    async function request(action, config, confirmed, signal) {
      const limit = AbortSignal.timeout(['start','stop'].includes(action) ? 125000 : 20000)
      const response = await fetch('/api/strata-manager/v1', { method: 'POST', signal: signal ? AbortSignal.any([signal,limit]) : limit,
        headers: { 'Content-Type': 'application/json', 'X-Strata-Manager': '1' },
        body: JSON.stringify(action === 'registration' ? { action, enabled: config }
          : ['inspect', 'connect', 'disconnect'].includes(action) ? { action, ...config, confirmed } : { action, config, confirmed }),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) throw Error(data.error || `HTTP ${response.status}`)
      return data
    }
    const split = s => s.split(/[,，\s]+/).filter(Boolean)
    function address(value) {
      const [ip, prefix, ...extra] = value.split('/'), bytes = ip.split('.')
      if (extra.length || bytes.length !== 4 || bytes.some(b => !/^(0|[1-9]\d{0,2})$/.test(b) || +b > 255)) return false
      return prefix === undefined || (/^(?:[1-9]|[12]\d|3[0-2])$/.test(prefix) && bytes.reduce((n, b) => n * 256 + +b, 0) % (2 ** (32 - +prefix)) === 0)
    }
    function Preview({ serialized, t }) {
      const [result, set] = useState(null)
      useEffect(() => {
        const controller = new AbortController(), { signal } = controller
        const timer = setTimeout(async () => {
          try {
            const data = await request('preview', JSON.parse(serialized), undefined, signal)
            if (!signal.aborted) set({ serialized, data })
          } catch (e) { if (!signal.aborted) set({ serialized, error: e.message }) }
        }, 350)
        return () => { clearTimeout(timer); controller.abort() }
      }, [serialized])
      if (result?.serialized !== serialized) return h('progress', { 'aria-label': t('preview') })
      if (result.error) return h('div', { className: 'error', role: 'alert' }, result.error)
      const { details, command, serverCommand } = result.data
      return h('pre', { tabIndex: 0 }, [details, command, serverCommand].filter(Boolean).join('\n\n'))
    }
    function fields(t, context, options, models) {
      const field = (group, key, choices, min, max) => ({ group, key, label: t(key), help: t(key + 'Help'), type: choices ? 'select' : 'int', choices, min, max })
      return [
        field('常用', 'model', models.map(m => m.id)), field('常用', 'context', [16384, 32768, 65536, 131072, 200000]),
        field('常用', 'output', null, 0, Math.min(38000, context - 8)),
        field('网络', 'access', ['local', 'allow', 'all']), field('网络', 'port', null, 1024, 65535),
        { group: '网络', key: 'allow', type: 'addresses', label: t('addresses'), help: t('addressesHelp') },
        field('性能', 'kv', ['auto', 'fp16', 'int8', 'q4_0', 'k8v4', 'fp8']), field('性能', 'reserve', null, 512, 8192), field('性能', 'chunk', [512, 1024, 2048, 4096]),
        ...options,
      ]
    }
    function valid(field, value) {
      if (field.type === 'addresses') return value.length > 0 && value.length <= 128 && value.every(address)
      if (field.type === 'select') return field.choices.includes(value)
      if (field.type === 'bool') return typeof value === 'boolean'
      return Number.isFinite(value) && (field.type !== 'int' || Number.isInteger(value)) &&
        !(value < field.min || value > field.max) && !(field.key === 'queueTimeout' && value > 0 && value < .1)
    }
    function diagnostics(t, setup) {
      return h('div', { className: 'hint', role: 'status' },
        setup.mode === 'managed' && ['root', 'modelsPath', 'weights'].map(key => setup[key] && h('div', { key }, h('small', null, `${t(key)} · `), setup[key])),
        setup.mode === 'api' && h('div', null, `127.0.0.1:${setup.port}`),
        setup.issues.map((issue, i) => h('div', { className: 'warn', key: i }, issue)),
        setup.mode !== 'none' && h('b', null, setup.models.length ? `${t('discovered')} · ${setup.models.length}` : t('noModels')),
        setup.models.map(m => h('div', { key: m.id }, m.label, m.label !== m.id && h('small', null, ` · ${m.id}`), m.description && h('small', null, ` — ${m.description}`))))
    }
    function Connection({ setup, t, locked, busy, blocked, dirty, submit }) {
      const [form, update] = useState(() => ({ mode: setup.mode === 'api' || (setup.mode === 'none' && setup.platform !== 'win32') ? 'api' : 'managed', root: setup.root || '',
        modelsPath: setup.modelsPath || '', weights: setup.weights || '', port: setup.mode === 'api' ? setup.port : 8095 }))
      const [result, check] = useState(null), [trusted, trust] = useState(false), [disconnecting, disconnect] = useState(false)
      const [error, fail] = useState('')
      const managed = form.mode === 'managed', disabled = locked || blocked
      function change(key, value) {
        const paths = key === 'root' && form.root !== value ? { modelsPath: '', weights: '' } : {}
        update({ ...form, ...paths, [key]: value }); check(null); trust(false); disconnect(false); fail('')
      }
      async function run(action) {
        if (disabled || (action === 'connect' && !(result?.ready && trusted)) || (action === 'disconnect' && !disconnecting)) return
        check(null); trust(false); disconnect(false); fail('')
        const data = managed ? { ...form, port: 8095 } : { mode: 'api', port: form.port, root: '', weights: '', modelsPath: '' }
        try {
          const reply = await submit(action, action === 'disconnect' ? undefined : data)
          if (action === 'inspect') check(reply.setup)
        } catch (e) { fail(e.message || t('error')) }
      }
      const field = key => h('label', { className: 'field' }, t(key), key === 'port' && ' · 1024–65535', h('input', {
        disabled, value: form[key], spellCheck: false, autoComplete: 'off',
        ...(key === 'port' ? { type: 'number', min: 1024, max: 65535 } : { type: 'text' }),
        onChange: e => change(key, key === 'port' && e.target.value ? +e.target.value : e.target.value),
      }))
      const button = (key, onClick, off, className) => h('button', { type: 'button', disabled: disabled || off, onClick, className }, t(key))
      const valid = managed ? form.root.trim() : Number.isInteger(form.port) && form.port >= 1024 && form.port <= 65535
      const editor = h('div', { className: 'connection' },
        !setup.ready && h('div', { className: 'hint' }, t('install')),
        blocked && h('div', { className: 'warn' }, t('stopFirst')),
        dirty && h('div', { className: 'warn' }, t('unsaved')),
        h('label', { className: 'field' }, t('mode'), h('select', { disabled, value: form.mode, onChange: e => change('mode', e.target.value) },
          ['managed', 'api'].map(mode => h('option', { key: mode, value: mode }, t(mode))))),
        managed ? h('div', { className: 'connection' }, field('root'), h('small', null, t('rootHint')),
          setup.candidates.length > 0 && h('div', { className: 'row' }, t('candidates'), setup.candidates.map(path =>
            h('button', { key: path, type: 'button', disabled, onClick: () => change('root', path) }, path))),
          h('div', { className: 'grid' }, field('modelsPath'), field('weights')), h('small', null, t('pathHint')), h('div', { className: 'hint' }, t('modelGuide')))
          : h('div', { className: 'connection' }, field('port'), h('small', null, t('apiHint'))),
        h('div', { className: 'row' }, button('inspect', () => run('inspect'), !valid || disconnecting, 'primary'), h('small', null, t('checkHint'))),
        ['inspect', 'connect', 'disconnect'].includes(busy) && h('progress', { 'aria-label': t(busy) }),
        error && h('div', { className: 'error', role: 'alert' }, error),
        result && h('div', { className: 'connection' }, h('b', { className: result.ready ? 'ready' : 'warn' }, t(result.ready ? 'checked' : 'checkFailed')), diagnostics(t, result)),
        result?.ready && !disconnecting && h('label', { className: 'row check' }, h('input', { type: 'checkbox', disabled, checked: trusted, onChange: e => trust(e.target.checked) }), t(managed ? 'trustManaged' : 'trustApi')),
        h('div', { className: 'row' }, !disconnecting && button('connect', () => run('connect'), !trusted || !result?.ready, 'primary'),
          setup.mode !== 'none' && (disconnecting ? button('disconnectConfirm', () => run('disconnect'), false, 'error') : button('disconnect', () => { disconnect(true); trust(false) })),
          disconnecting && button('cancel', () => disconnect(false))))
      const address = setup.mode === 'api' ? `127.0.0.1:${setup.port}` : setup.root
      return h('section', null, setup.ready
        ? h('details', null, h('summary', null, t('change'), h('small', null, `${t(setup.mode)} · ${address}`)), editor)
        : h('div', { className: 'connection' }, h('strong', null, t('setup'), h('small', null, ` · ${setup.platform}`)),
          !result && setup.issues.length > 0 && diagnostics(t, setup), editor))
    }
    const objects = list => Array.isArray(list) ? list.filter(x => x && typeof x === 'object') : []
    const metric = n => typeof n === 'number' && Number.isFinite(n) && n >= 0
    const timestamp = n => metric(n) && n > 0 && n <= 8.64e15
    const num = (n, digits = 0) => metric(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : '—'
    const time = n => timestamp(n) ? new Date(n).toLocaleTimeString() : '—'
    const gib = n => metric(n) ? n / 1024 ** 3 : null
    const colors = ['var(--accent)', 'var(--dsw-alias-state-success-primary)', 'var(--warn)', 'var(--bad)', 'var(--dsw-alias-label-primary)']
    const series = (label, read, i = 0) => ({ label, read, color: colors[i % colors.length], dash: ['', '7 3', '3 3', '9 3 2 3'][Math.floor(i / colors.length) % 4] })
    const pollMs = 2000, staleMs = 10000, gapMs = 5500
    const requestsWithId = list => objects(list).filter(x => typeof x.id === 'string' && x.id.length)
    const historyWindows = [1,5,15,30], requestPageSize = 20
    function requestList(requests, clock, minutes, completed, page) {
      const range = [clock - (historyWindows.includes(minutes) ? minutes : 5) * 60000, clock]
      const active = requestsWithId(requests?.active)
      const recent = requestsWithId(requests?.recent).filter(row => timestamp(row.endedAt) && row.endedAt >= range[0] && row.endedAt <= range[1])
      const rows = completed ? recent : active
      const pages = Math.max(1,Math.ceil(rows.length / requestPageSize)), currentPage = Math.max(0,Math.min(page,pages - 1))
      return {active,recent,rows,pages,currentPage,range,pageRows:rows.slice(currentPage * requestPageSize,(currentPage + 1) * requestPageSize)}
    }

    function LoadChart({ title, t, samples, lines, unit, digits = 1, latest = samples.at(-1), dots = false, range }) {
      const matrix = lines.map(s => samples.map(sample => s.read(sample)))
      let peak = 0, measured = false
      matrix.forEach(values => values.forEach(n => { if (metric(n)) { measured = true; peak = Math.max(peak, n) } }))
      const left = 57, right = 468, top = 15, bottom = 120
      const [first, last] = range ?? [samples[0]?.at, samples.at(-1)?.at], scale = peak || 1
      const x = at => first === last ? (left + right) / 2 : left + (at - first) / (last - first) * (right - left)
      const y = n => bottom - n / scale * (bottom - top)
      return h('figure', { className: 'load-chart' }, h('figcaption', null, h('b', null, title), h('small', null, ` · ${unit}`)),
        measured ? h('svg', { viewBox: '0 0 480 146', role: 'img', 'aria-label': `${title} · ${unit}` },
          [top, (top + bottom) / 2, bottom].map((v, i) => h('g', { key: i },
            h('line', { x1: left, y1: v, x2: right, y2: v, stroke: 'var(--line)' }),
            h('text', { x: left - 6, y: v + 4, textAnchor: 'end', fontSize: 11, fill: 'var(--muted)' }, num(scale * (1 - i / 2), digits)))),
          lines.map(({ color, dash }, i) => {
            let path = '', previous = null
            const points = []
            samples.forEach(({ at, id }, j) => {
              const n = matrix[i][j]
              if (!metric(n)) { previous = null; return }
              const cx = x(at), cy = y(n)
              if (!dots) path += `${previous !== null && at - previous <= gapMs ? 'L' : 'M'}${cx},${cy} `
              points.push(h('circle', { key: j, cx, cy, r: dots ? 3 : 1.8, fill: color }, h('title', null, `${id ? `${id} · ` : ''}${time(at)} · ${num(n, digits)} ${unit}`)))
              previous = at
            })
            return h('g', { key: i }, !dots && h('path', { d: path, fill: 'none', stroke: color, strokeWidth: 1.5, strokeDasharray: dash }), points)
          }),
          h('text', { x: first === last ? x(last) : left, y: 141, textAnchor: first === last ? 'middle' : 'start', fontSize: 11, fill: 'var(--muted)' }, time(first)),
          first !== last && h('text', { x: right, y: 141, textAnchor: 'end', fontSize: 11, fill: 'var(--muted)' }, time(last)))
          : h('small', { className: 'load-empty' }, t('liveNoPoints')),
        h('ul', { className: 'load-legend', 'aria-label': t('liveLatest') }, lines.map(({ label, color, dash, read }, i) => {
          const value = latest ? read(latest) : null
          return h('li', { key: i }, dots ? h('span', { 'aria-hidden': true, style: { color } }, '● ') : h('i', { className: 'load-swatch', 'aria-hidden': true, style: { color, borderTopStyle: dash ? 'dashed' : 'solid' } }),
            `${label}: ${metric(value) ? `${num(value, digits)} ${unit}` : t('liveNA')}`)
        })))
    }

    function LoadRequests({ t, requests, samples, trace, clock }) {
      const [mode, setMode] = useState('active'), [chosen, setChosen] = useState('')
      const [minutes, setMinutes] = useState(5), [page, setPage] = useState(0), scrollTable = useRef(null)
      const completed = mode === 'recent'
      const {active,recent,rows,pages,currentPage,range:completedRange,pageRows} = requestList(requests,clock,minutes,completed,page)
      const choices = [...new Set((completed ? [...recent, ...active] : [...active, ...recent]).map(a => a.id))]
      const selected = choices.includes(chosen) ? chosen : choices[0]
      useEffect(() => { if (page !== currentPage) setPage(currentPage) }, [page, currentPage])
      useEffect(() => { if (scrollTable.current) scrollTable.current.scrollTop = 0 }, [currentPage, minutes, mode])
      const phase = { queued: 'liveQueued', prefill: 'livePrefill', decode: 'liveDecode', running: 'liveRunning' }
      const sources = { engine: 'liveEngine', control: 'liveControl', dsh: 'liveDsh' }
      const source = Object.hasOwn(sources, requests?.source) ? sources[requests.source] : null
      const queuePosition = active.some(row => metric(row.queuePosition))
      const queueElapsed = row => row.phase === 'queued' && timestamp(row.startedAt) && timestamp(requests?.sampledAt) && requests.sampledAt >= row.startedAt
        ? `${num((requests.sampledAt - row.startedAt) / 1000, 1)} s` : '—'
      const completedPrefill = recent.filter(row => metric(row.prefillTps))
        .map(row => ({ at: row.endedAt, id: row.id, prefillTps: row.prefillTps })).sort((a, b) => a.at - b.at)
      const columns = [['liveRequest', row => h('button', { type:'button', className:'load-request', 'aria-pressed':row.id === selected,
        title:t('livePick'), 'aria-label':`${t('livePick')} ${row.id}`, onClick:() => setChosen(row.id) }, row.id)],
      ...(!completed ? [['livePhase', row => Object.hasOwn(phase, row.phase) ? t(phase[row.phase]) : '—']] : []),
      ['liveDecode', row => num(row.decodeTps, 1), 'tok/s'], ['livePrefill', row => num(row.prefillTps, 1), 'tok/s'],
      ['liveInput', row => num(row.inputTokens), 'tok'], ['liveOutput', row => num(row.outputTokens), 'tok'],
      ['liveCacheRead', row => num(row.cacheReadTokens), 'tok'], ['liveCacheWrite', row => num(row.cacheWriteTokens), 'tok'],
      ...(completed ? [['liveFreshPrompt', row => num(row.promptRead), 'tok'], ['liveEnded', row => time(row.endedAt)]] : [ ['liveQueueElapsed', queueElapsed],
        ['livePromptProgress', row => metric(row.promptRead) ? `${num(row.promptRead)} / ${num(row.inputTokens)}` : '—'],
        ...(queuePosition ? [['liveQueuePosition', row => num(row.queuePosition)]] : []), ['liveStarted', row => time(row.startedAt)]])]
      const value = (map, key) => map && Object.hasOwn(map, key) ? map[key] : null
      function history(kind) {
        if (!selected) return []
        // Keep sampling clocks separate: don't treat a hardware sample without request metrics as a missed request poll.
        const rows = samples.some(s => metric(value(s[kind], selected))) ? samples : trace
        return rows.map(s => ({ at: s.at, rate: value(s[kind], selected) }))
      }
      const sourcePrefill = samples.some(s => metric(s.prefillTps))
      const picked = active.find(a => a.id === selected) || recent.find(a => a.id === selected)
      return h('div', { className: 'load-pane' },
        h('section', { 'aria-label': t('liveRequests') },
          h('div', { className: 'row spread' }, h('strong', null, t('liveRequests')), h('small', null,
            `${source ? t(source) : t('liveRequestNA')} · ${t('liveRequestsAt')}: ${time(requests?.sampledAt)}`)),
          h('div', { className: 'row spread' }, h('div', { className: 'row load-switch', role: 'group', 'aria-label': t('liveRequests') },
            [['active', 'liveActive'], ['recent', 'liveRecent']].map(([key, label]) => h('button', { key, type: 'button', 'aria-pressed': mode === key,
              onClick: () => { if (key !== mode) { setMode(key); setChosen(''); setPage(0) } } }, t(label)))),
            h('label', {className:'load-window'}, h('small', null, t('liveWindow')), h('select', { value:minutes, onChange:e => {
              setMinutes(Number(e.target.value)); if (completed) setPage(0)
            } }, historyWindows.map(n => h('option', {key:n,value:n}, `${t('liveLast')} ${n} ${t('liveMinutes').trim()}`))))),
          rows.length ? h('div', { ref:scrollTable, className: 'load-table', tabIndex: 0, role: 'region', 'aria-label': t(completed ? 'liveRecent' : 'liveActive') },
            h('table', null, h('thead', null, h('tr', null, columns.map(([key, , unit]) => h('th', { key, scope: 'col' }, t(key), unit && ` · ${unit}`)))),
              h('tbody', null, pageRows.map(row => h('tr', { key: row.id }, columns.map(([key, cell]) => h('td', { key }, cell(row))))))))
            : h('small', null, t(source ? (completed ? 'liveNoRecent' : 'liveNoActive') : 'liveRequestNA')),
          pages > 1 && h('nav', {className:'row spread', 'aria-label':t('livePagination')},
            h('small', {role:'status'}, `${num(currentPage + 1)} / ${num(pages)} · ${num(rows.length)} ${t('liveRows').trim()}`),
            h('div', {className:'row'}, h('button', {type:'button', disabled:currentPage === 0, onClick:() => setPage(currentPage - 1)}, t('livePrevious')),
              h('button', {type:'button', disabled:currentPage + 1 >= pages, onClick:() => setPage(currentPage + 1)}, t('liveNext')))),
          rows.length > 0 && h('small', null, t('liveCacheHelp'))),
        h('section', { 'aria-label': t('liveThroughput') }, h('div', { className: 'row spread' }, h('strong', null, t('liveThroughput')),
          h('label', { className: 'field load-pick' }, t('livePick'), h('select', { value: selected || '', disabled: !selected, onChange: e => setChosen(e.target.value) },
            !selected && h('option', { value: '' }, t('liveNoSelection')), choices.map(id => h('option', { key: id, value: id }, id))))),
          h('div', { className: 'load-grid' },
            h(LoadChart, { t, title: t('liveDecode'), unit: 'tok/s', samples: history('decode'), latest: picked, lines: [series(t('liveDecode'), p => p.decodeTps ?? p.rate)] }),
            h(LoadChart, { t, title: t('livePrefill'), unit: 'tok/s', samples: history('prefill'), latest: picked, lines: [series(t('livePrefill'), p => p.prefillTps ?? p.rate, 1)] })),
          h(LoadChart, { t, title: `${t('liveCompletedPrefill')} · ${t('liveLast')} ${minutes} ${t('liveMinutes').trim()}`, unit: 'tok/s', samples: completedPrefill, dots: true, range: completedRange,
            lines: [series(t('livePrefill'), p => p.prefillTps, 1)] }), h('small', null, t('liveCompletedPrefillHint')),
          sourcePrefill && h(LoadChart, { t, title: t('livePrefillSource'), unit: 'tok/s', samples, lines: [series(t('livePrefillSource'), p => p.prefillTps, 1)] }),
          sourcePrefill && h('small', null, t('livePrefillNote'))))
    }

    function LoadResources({ t, samples, energy }) {
      const gpus = new Map()
      for (const sample of samples) for (const gpu of objects(sample.gpus)) {
        if (typeof gpu.id === 'string' || metric(gpu.id)) gpus.set(gpu.id, gpu.name || `${t('liveGpu')} ${gpu.id}`)
      }
      const gpuList = [...gpus.entries()]
      const byGpu = (sample, id) => objects(sample.gpus).find(g => g.id === id)
      const chart = (title, unit, lines) => h(LoadChart, { key: title, t, title, unit, samples, lines })
      const energyCard = (label, n, coverage) => h('div', { key: label, className: 'load-metric' }, h('small', null, label),
        metric(n) ? h('b', null, `${num(n, 3)} Wh`) : h('small', null, t('liveNA')),
        metric(coverage) && h('small', null, `${t('liveCoverage')}: ${num(coverage, 1)} s`))
      const power = [series(t('liveCpu'), p => p.cpuWatts, 1), series(t('liveWall'), p => p.wallWatts, 2),
        ...gpuList.map(([id, name], i) => series(name, p => byGpu(p, id)?.watts, i === 0 ? 0 : i + 3))]
      if (!gpuList.length) power.unshift(series(t('liveGpu'), () => null))
      if (samples.some(s => metric(s.unattributedWatts))) power.push(series(t('liveUnattributed'), p => p.unattributedWatts, 3))
      return h('div', { className: 'load-pane' },
        h('section', { 'aria-label': t('liveMemory') }, h('strong', null, t('liveMemory')),
          h('div', { className: 'load-grid' }, chart(t('liveRam'), 'GiB', [series(t('liveUsed'), s => gib(s.ramUsed)), series(t('liveTotal'), s => gib(s.ramTotal), 5)]),
          chart(t('liveProcess'), 'GiB', [series(t('liveProcess'), s => gib(s.processRam), 1)]),
          gpuList.length ? gpuList.map(([id, name], i) => h(LoadChart, { key: id, t, title: `${t('liveVram')} · ${name}`, unit: 'GiB', samples,
            lines: [series(t('liveUsed'), s => gib(byGpu(s, id)?.used), i), series(t('liveTotal'), s => gib(byGpu(s, id)?.total), i + 5)] }))
            : chart(t('liveVram'), 'GiB', [series(t('liveUsed'), () => null), series(t('liveTotal'), () => null, 5)])),
          h('small', null, t('liveProcessHint'))),
        h('section', { 'aria-label': t('livePower') }, h('strong', null, t('livePower')), chart(t('livePower'), 'W', power),
          h('small', null, t('livePowerNote')),
          h('div', { className: 'row spread' }, h('b', null, t('liveEnergy')),
            h('small', null, `${t('liveCoverage')}: ${metric(energy?.coverageSeconds) ? `${num(energy.coverageSeconds, 1)} s` : t('liveNA')}`)),
          h('div', { className: 'load-overview' }, energyCard(t('liveGpu'), energy?.gpuWh, energy?.coverage?.gpu),
            energyCard(t('liveCpu'), energy?.cpuWh, energy?.coverage?.cpu), energyCard(t('liveWall'), energy?.wallWh, energy?.coverage?.wall),
            metric(energy?.unattributedWh) && energyCard(t('liveUnattributed'), energy.unattributedWh, energy?.coverage?.unattributed))))
    }

    function LiveLoad({ t, instanceKey, scope, online, refreshStatus }) {
      const [reading, setReading] = useState(null), [error, setError] = useState(''), [clock, setClock] = useState(Date.now)
      useEffect(() => {
        let current, next, disposed = false, reportedUnavailable = false
        function pause() { clearTimeout(next); current?.abort(); current = null }
        async function poll() {
          if (disposed || document.hidden || current) return
          const controller = new AbortController(), { signal } = controller
          current = controller
          try {
            const data = await request('monitor', undefined, undefined, signal)
            if (signal.aborted || disposed) return
            if (!data.visible || data.scope !== scope) {
              setReading(null); setError('liveOffline')
              if (!reportedUnavailable) { reportedUnavailable = true; refreshStatus(n => n + 1) }
              return
            }
            reportedUnavailable = false
            setError(''); setClock(Date.now())
            setReading(previous => {
              const trace = previous && previous.data.instance === data.instance ? previous.trace : []
              const at = data.requests?.sampledAt
              if (!timestamp(at) || at <= (trace.at(-1)?.at ?? 0)) return { data, trace }
              const active = requestsWithId(data.requests?.active)
              const rates = name => Object.fromEntries(active.map(row => [row.id, row[name]]))
              return { data, trace: [...trace.filter(s => s.at >= at - 300000), { at, prefill: rates('prefillTps'), decode: rates('decodeTps') }].slice(-180) }
            })
          } catch (e) {
            if (!signal.aborted && !disposed) setError('liveError')
          } finally {
            if (current === controller) {
              current = null
              if (!disposed && !document.hidden && !signal.aborted) next = setTimeout(poll, pollMs)
            }
          }
        }
        function visibility() { pause(); if (!document.hidden) { setClock(Date.now()); void poll() } }
        document.addEventListener('visibilitychange', visibility)
        const ageTimer = setInterval(() => { if (!document.hidden) setClock(Date.now()) }, pollMs)
        void poll()
        return () => { disposed = true; pause(); clearInterval(ageTimer); document.removeEventListener('visibilitychange', visibility) }
      }, [instanceKey, scope, refreshStatus])
      if (!reading) return h('section', null, h('strong', null, t('liveLoad')),
        error || online === false ? h('div', { className: 'warn', role: 'status' }, t(error || 'liveOffline')) : h('progress', { 'aria-label': t('liveReading') }))
      const { data, trace } = reading, { requests, energy } = data
      const collected = [...objects(data.samples), data.latest].filter(s => timestamp(s?.at))
      const samples = [...new Map(collected.map(s => [s.at, s])).values()].sort((a, b) => a.at - b.at)
      const sampled = timestamp(data.sampledAt) ? data.sampledAt : samples.at(-1)?.at
      const old = at => timestamp(at) && clock - at > staleMs
      const warning = error || (data.online === false || online === false ? 'liveOffline' : old(sampled) || old(requests?.sampledAt) ? 'liveStale' : '')
      const counts = [['liveInFlight', requests?.counts?.inFlight], ['liveExecuting', requests?.counts?.executing], ['liveQueued', requests?.counts?.queued]]
      return h('div', { className: 'load-pane' },
        h('section', { 'aria-label': t('liveLoad') }, h('div', { className: 'row spread' }, h('strong', null, t('liveLoad')),
          h('small', null, timestamp(sampled) ? `${t('liveAt')}: ${time(sampled)}` : t('liveWaiting'))),
          warning && h('div', { className: 'warn', role: 'status' }, t(warning)),
          h('div', { className: 'load-overview' }, counts.map(([label, value]) => h('div', { key: label, className: 'load-metric' },
            h('small', null, t(label)), metric(value) ? h('b', null, num(value)) : h('small', null, t('liveNA')))))),
        h(LoadRequests, { key: data.instance ?? instanceKey, t, requests, samples, trace, clock }), h(LoadResources, { t, samples, energy }))
    }

    function Panel({ locale, standalone }) {
      useSyncExternalStore(fn => locale.subscribe(fn), () => locale.getSnapshot())
      const t = locale.bind(ns)
      const [info, setInfo] = useState(null), [draft, edit] = useState(null)
      const [filter, search] = useState('')
      const [failure, fail] = useState(''), [problem, report] = useState(''), [notice, tell] = useState('')
      const [busy, work] = useState(''), [pending, ask] = useState('')
      const [paused, pause] = useState(false), [tail, follow] = useState(true), [logs, log] = useState(''), [logErr, logError] = useState('')
      const [tick, reload] = useState(0), output = useRef(null), confirmation = useRef(null), preview = useRef(null), logSection = useRef(null)
      const [selectedMonitor, selectMonitor] = useState(null)
      const tabsId = useId(), settingsTab = useRef(null), monitorTab = useRef(null)
      const eligible = info?.monitorVisible ?? (info?.setup?.ready && (info.setup.mode === 'api' ? info.state === 'ready' :
        info.setup.mode === 'managed' && ['starting', 'ready', 'sleeping', 'stopping'].includes(info.state) && !!(info.pid || info.active)))
      const monitorKey = eligible ? JSON.stringify([info.setup.mode, info.setup.root, info.setup.port,
        info.monitorInstance ?? [info.pid, info.active?.model, info.active?.port]]) : null
      const showMonitor = !!monitorKey
      const monitoring = showMonitor && monitorKey === selectedMonitor
      useEffect(() => { selectMonitor(null) }, [monitorKey])
      useEffect(() => {
        if (busy) return
        const controller = new AbortController(), { signal } = controller
        let timer, retries = 0, interval = 2500
        async function poll() {
          if (!document.hidden) {
            let managed = false
            try {
              const data = await request('status', undefined, undefined, signal)
              if (signal.aborted) return
              if (!data.setup) throw Error(t('unavailable'))
              setInfo(data); fail(''); retries = 0
              managed = data.setup.ready && data.setup.mode === 'managed'
              interval = managed ? 2500 : 5000
              if (!managed) ask('')
            } catch (e) {
              if (signal.aborted) return
              fail(e.message)
              timer = setTimeout(poll, ++retries <= 3 ? 1500 : 5000)
              return
            }
            if (managed && !paused && !monitoring) {
              try {
                const data = await request('logs', undefined, undefined, signal)
                if (!signal.aborted) { log(data.logs); logError('') }
              } catch (e) { if (!signal.aborted) logError(e.message) }
            }
          }
          if (!signal.aborted) timer = setTimeout(poll, interval)
        }
        poll()
        return () => { clearTimeout(timer); controller.abort() }
      }, [paused, monitoring, tick, busy])
      useEffect(() => { if (tail && output.current) output.current.scrollTop = output.current.scrollHeight }, [logs, tail, !!info])
      useEffect(() => { if (pending) confirmation.current?.focus() }, [pending])
      useEffect(() => {
        if (!notice) return
        const timer = setTimeout(() => tell(''), 3500)
        return () => clearTimeout(timer)
      }, [notice])
      const button = (key, onClick, disabled = false, className = '') => h('button', { type: 'button', onClick, disabled, className }, t(key))
      const refresh = button('status', () => reload(x => x + 1), !!busy)
      const row = (...nodes) => h('div', { className: 'row' }, ...nodes)
      const spread = (...nodes) => h('div', { className: 'row spread' }, ...nodes)
      const style = h('style', null, css)
      const heading = standalone && h('h1', null, t('title'))
      if (!info) return h('div', { className: 'strata-mgr' }, style, heading, failure ? row(failure, refresh) : h('progress', { 'aria-label': t('loading') }))
      const { setup, active, state, registration, limits, options = [] } = info
      const locked = !!(busy || pending), stale = !!failure
      const running = ['starting', 'ready', 'sleeping'].includes(state) || (state === 'failed' && !!active)
      async function submit(action, body) {
        work(action)
        try {
          const reply = await request(action, body, action !== 'inspect')
          if (action !== 'inspect') {
            setInfo(null); edit(null); ask(''); fail(''); report(''); tell(''); log(''); logError(''); search('')
          }
          return reply
        } finally { work(''); reload(n => n + 1) }
      }
      const connection = h(Connection, { key: JSON.stringify([setup.mode, setup.root, setup.weights, setup.modelsPath, setup.port]),
        setup, t, locked, busy, dirty: !!draft, submit, blocked: setup.mode === 'managed' && (running || state === 'stopping' || !!active || !!info.pid) })
      async function register(enabled) {
        report(''); work('registration')
        try {
          const data = await request('registration', enabled)
          setInfo(old => ({ ...old, registration: data.registration }))
        } catch (e) { report(e.message || t('error')) }
        finally { work(''); reload(n => n + 1) }
      }
      const listing = registration && setup.ready && h('div', { className: 'hint' },
        row(h('label', { className: 'row check' }, h('input', { type: 'checkbox', checked: registration.enabled, disabled: stale || locked, onChange: e => register(e.target.checked) }), t('registration')), h('small', null, t('regHint'))),
        !stale && h('div', { role: 'status', className: registration.registered ? 'ready' : '' }, registration.message))
      function wrap(...settings) {
        function changeView(view, focus = false) {
          selectMonitor(view ? monitorKey : null)
          if (focus) (view ? monitorTab : settingsTab).current?.focus()
        }
        function tab(view, label, ref) {
          const selected = view === monitoring, suffix = view ? '-load' : '-settings'
          return h('button', { ref, key: label, type: 'button', id: tabsId + suffix, role: 'tab',
            'aria-selected': selected, 'aria-controls': `${tabsId}${suffix}-pane`, tabIndex: selected ? 0 : -1,
            onClick: () => changeView(view), onKeyDown: e => {
              if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
              e.preventDefault(); changeView(e.key === 'Home' ? false : e.key === 'End' ? true : !view, true)
            } }, t(label))
        }
        return h('div', { className: 'strata-mgr' }, style, heading,
          showMonitor && h('div', { className: 'row load-tabs', role: 'tablist', 'aria-label': t('views') },
            tab(false, 'workbench', settingsTab), tab(true, 'liveLoad', monitorTab)),
          h('div', { key: 'settings', className: 'load-pane', hidden: monitoring, ...(showMonitor ? {
            role: 'tabpanel', id: `${tabsId}-settings-pane`, 'aria-labelledby': `${tabsId}-settings`,
          } : {}) }, connection, ...settings),
          showMonitor && h('div', { className: 'load-pane', hidden: !monitoring, role: 'tabpanel', id: `${tabsId}-load-pane`, 'aria-labelledby': `${tabsId}-load` },
            monitoring && h(LiveLoad, { key: monitorKey, t, instanceKey: monitorKey, scope: setup.mode, online: info.monitorOnline, refreshStatus: reload })))
      }
      if (!setup.ready || setup.mode !== 'managed' || !info.config) return wrap(h('section', null,
        spread(h('small', null, setup.mode === 'api' && t('apiHint')), refresh), setup.ready && diagnostics(t, setup), listing,
        (failure || problem || info.message) && h('div', { role: 'status', className: failure || problem ? 'error' : '' }, failure || problem || info.message)))
      const { config } = info
      const d = { ...config, allow: config.allow.join('\n'), ...draft }
      const payload = { ...d, allow: d.access === 'allow' ? split(d.allow) : [] }
      const changed = Object.keys(config).filter(key => JSON.stringify(config[key]) !== JSON.stringify(payload[key]))
      const dirty = changed.length > 0
      const groups = new Map(), errors = new Map()
      for (const field of fields(t, d.context, options, setup.models)) {
        if (field.key === 'allow' && d.access !== 'allow') continue
        if (!groups.has(field.group)) groups.set(field.group, [])
        groups.get(field.group).push(field)
        if (!valid(field, payload[field.key])) {
          const range = field.key === 'queueTimeout' ? '0 / 0.1–600' : [field.min, field.max].filter(n => n != null).join('–')
          errors.set(field.key, field.key === 'model' ? `${t('missing')} · ${d.model || '—'}` : field.key === 'allow' ? t('badList') : `${field.label} ${range}`)
        }
      }
      const invalid = errors.size > 0, canStart = !invalid && !running && ['stopped', 'failed'].includes(state)
      const scope = cfg => `${t(cfg.access)} :${cfg.port}${cfg.access === 'allow' ? ' · ' + cfg.allow.join(', ') : ''}`
      async function act(action, confirmed = false) {
        report(''); tell('')
        if (!confirmed && (action === 'stop' || (['start', 'save'].includes(action) && d.access !== 'local'))) {
          if (action !== 'stop') edit(d)
          ask(action); return
        }
        ask(''); work(action)
        try {
          const body = action === 'stop' ? undefined : payload
          const data = await request(action, body, confirmed)
          if (action === 'save') { setInfo(old => ({ ...old, config: payload })); edit(null); tell(data.message || t('saved')) }
          // Start/stop replies only acknowledge a request. The next status owns the lifecycle message.
          if (action === 'start' || action === 'stop') setInfo(old => ({ ...old, state: action === 'start' ? 'starting' : 'stopping', message: '' }))
        } catch (e) { report(e.message || t('error')) }
        finally { work(''); reload(n => n + 1) }
      }
      function set(key, value) { edit({ ...draft, [key]: value }); tell(''); report('') }
      function display(key, value) {
        if (typeof value === 'boolean') return t(value ? 'on' : 'off')
        if (key === 'context') return value.toLocaleString('en')
        if (key === 'effort' && Object.hasOwn(words, value)) return `${t(value)} · ${value}`
        if (key === 'model') return setup.models.find(m => m.id === value)?.label || String(value)
        return ['access', 'kv'].includes(key) && Object.hasOwn(words, value) ? t(value) : String(value)
      }
      function renderField(field) {
        const { key, label, help, type, min, max, choices, group } = field
        const disabled = group === '采样' && key !== 'customSampling' && d.customSampling === false
        const props = { disabled: locked || disabled, 'aria-invalid': errors.has(key), 'aria-label': label }
        const value = d[key]
        let control
        if (type === 'select') {
          // Encode by position so even mixed string/number choices keep their original type.
          control = h('select', { ...props, value: choices.indexOf(value), onChange: e => set(key, choices[+e.target.value]) },
            key === 'model' && errors.has(key) && h('option', { value: -1, disabled: true }, t('missing')),
            choices.map((v, i) => h('option', { key: i, value: i }, display(key, v))))
        } else if (type === 'bool') {
          control = h('span', { className: 'row check' }, h('input', { ...props, type: 'checkbox', checked: value, onChange: e => set(key, e.target.checked) }), display(key, value))
        } else if (type === 'addresses') {
          control = h('textarea', { ...props, value, rows: 2, placeholder: '192.168.1.20, 10.0.0.0/24', onChange: e => set(key, e.target.value) })
        } else {
          control = h('input', { ...props, type: 'number', required: true, value, min, max, step: field.step ?? (type === 'int' ? 1 : 'any'),
            onChange: e => set(key, e.target.value === '' ? '' : +e.target.value) })
        }
        const extra = [min != null && max != null && `${min}–${max}`, field.default != null && `${t('defaults')} ${display(key, field.default)}`].filter(Boolean).join(' · ')
        const explanation = key === 'output' && value === 0 ? `0 = ${t('auto')} → ${cap ? cap.toLocaleString('en') : t('remaining')} · ${t('sharedCap')}` : help
        return h('label', { key, className: disabled ? 'field disabled' : 'field' }, label, control, h('small', null, explanation), extra && h('small', null, extra))
      }
      const query = filter.toLowerCase().trim()
      const matches = f => !query || `${f.key} ${f.group} ${f.label} ${f.help}`.toLowerCase().includes(query)
      const advanced = [...groups].filter(([name]) => name !== '常用').map(([name,list]) => [name,list.filter(f=>matches(f) || (name === '采样' && f.key === 'customSampling' && list.some(matches)))]).filter(([,list])=>list.length)
      function groupView([name, list]) {
        const bad = list.some(f => errors.has(f.key))
        const description = name === '网络' ? scope(payload) : name === '性能' ? `${display('kv', d.kv)} · ${d.reserve} MiB` : name === '采样' ? display('customSampling', d.customSampling) : list.map(f => f.label).slice(0, 3).join(' · ')
        return h('details', { key: name + (query ? '-filtered' : ''), open: query ? true : undefined, className: 'group' },
          h('summary', { className: bad ? 'error' : '' }, Object.hasOwn(words, name) ? t(name) : name, h('small', null, description)),
          name === '采样' && !d.customSampling && h('p', { className: 'hint' }, t('samplingOff')),
          h('div', { className: 'grid' }, list.map(renderField)))
      }
      const confirm = pending && h('section', { className: 'confirm', tabIndex: -1, ref: confirmation, role: 'alert', onKeyDown: e => { if (e.key === 'Escape') ask('') } },
        h('strong', null, t(pending)), pending === 'stop' ? t('stopRisk') : t('risk'), pending !== 'stop' && h('pre', null, scope(payload)),
        row(button('cancel', () => ask('')), pending === 'stop' ? button('stopConfirm', () => act('stop', true), stale || !running, 'error') : button('confirm', () => act(pending, true), stale || invalid || (pending === 'start' && !canStart), 'primary')))
      const cap = d.output || (d.context >= 65536 ? 38000 : 0)
      return wrap(
        h('section', null,
          spread(row(h('span', { className: `badge ${stale ? 'failed' : state}` }, stale ? t('unavailable') : t(state)), info.pid && h('small', null, `PID ${info.pid}`)),
            row(button('goCommand', () => preview.current?.scrollIntoView({ block: 'center' })), button('goLogs', () => logSection.current?.scrollIntoView({ block: 'center' })), refresh,
              running || state === 'stopping' ? button('stop', () => act('stop'), stale || locked || !running, 'error') : button('start', () => act('start'), stale || locked || !canStart, 'primary'))),
          pending && pending !== 'save' && confirm,
          (busy || ['starting', 'stopping'].includes(state)) && h('progress', { 'aria-label': t(busy || state) }),
          stale ? h('div', { role: 'alert', className: 'error' }, failure) : state === 'sleeping' ? h('div', { role: 'status' }, t('sleepHint')) : info.message && info.message !== t(state) && h('div', { role: 'status' }, info.message),
          !stale && active && h('details', null, h('summary', null, `${t('active')} · ${display('model', active.model)} · ${active.context.toLocaleString('en')} · ${display('effort', active.effort)} · ${scope(active)}`), h('pre', null, JSON.stringify(active, null, 2))),
          !stale && active && scope(active) !== scope(config) && h('div', { className:'warn' }, `${t('nextScope')} · ${scope(config)}`, active.access === 'local' && config.access !== 'local' && ` · ${t('wide')}`),
          !stale && state === 'ready' && Number.isInteger(limits?.output) && h('b', null, `${t('actual')} · ${limits.output.toLocaleString('en')} tokens`),
          listing, setup.issues.length > 0 && diagnostics(t, setup),
          problem && h('div', { role: 'alert', className: 'error' }, problem)),
        h('section', null,
          h('div', {className:'row spread savebar'}, row(h('strong', null, t('settings')), h('small', { className: dirty ? 'warn' : '' }, dirty ? `${t('draft')} · ${changed.length} · ${t('afterStart')}` : t('saved'))),
            row(button('reset', () => { edit(null); report(''); tell('') }, locked || !draft), button('save', () => act('save'), stale || locked || invalid || !dirty, 'primary'))),
          pending === 'save' && confirm, notice && h('div', { role: 'status', className: 'ready' }, notice),
          errors.has('model') && h('div', { className: 'warn' }, errors.get('model'), h('div', null, t('modelGuide'))),
          h('div', { className: 'grid common' }, [...groups.get('常用')].sort((a,b)=>['model','context','effort','output','reasoning_budget_tokens'].indexOf(a.key)-['model','context','effort','output','reasoning_budget_tokens'].indexOf(b.key)).map(renderField)),
          !errors.has('output') && h('div', { className: 'hint' }, h('b', null, `${t('capNext')} · ${d.output === 0 ? t('auto') + ' → ' : ''}${cap ? cap.toLocaleString('en') + ' tokens' : t('remaining')}`), h('br'), h('small', null, t('capNote'))),
          (running || dirty) && h('small', null, t(running ? 'restart' : 'transient')),
          d.access !== 'local' && h('small', { className: 'warn' }, t('wide')),
          invalid && h('div', { className: 'error', role: 'alert' }, `${t('invalid')}：${[...errors.values()].join(' · ')}`),
          spread(h('strong', null, t('advanced')), h('input', {type:'search', className:'searchbox', 'aria-label':t('findOptions'),placeholder:t('findOptions'),value:filter,onChange:e=>search(e.target.value)})),
          advanced.length ? advanced.map(groupView) : h('small', null, t('noMatches'))),
        h('section', { ref: preview }, spread(h('strong', null, t('preview')), h('small', null, t('previewHelp'))),
          invalid ? h('div', { className: 'error' }, [...errors.values()].join(' · ')) : h(Preview, { serialized: JSON.stringify(payload), t })),
        h('section', { ref: logSection }, spread(h('strong', null, t('logs')), row(h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: tail, onChange: e => follow(e.target.checked) }), t('follow')), button(paused ? 'resume' : 'pause', () => pause(!paused)))),
          logErr && h('div', { className: 'error' }, logErr), h('pre', { ref: output, tabIndex: 0 }, logs || t('empty'))))
    }
    function Icon({ size, active }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: active ? 2 : 1.7, strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M3 7.5 12 3l9 4.5-9 4.5zM3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5' }))
    }
    return { inject: ['slots', 'locale'], apply(ctx) {
      const dict = i => Object.fromEntries(Object.entries(words).map(([key, pair]) => [key, pair[i]]))
      ctx.effect(() => ctx.locale.register(ns, { zh: dict(0), en: dict(1) }))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id, order: 30, label: () => ctx.locale.bind(ns)('nav') }, Icon))
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id },
        () => h('div', { className: 'strata-page' }, h(Panel, { locale: ctx.locale, standalone: true }))))
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({ name: 'plugins.bundle.config', key: id },
        ({ view }) => view === 'page' ? h(Panel, { locale: ctx.locale }) : null))
    } }
  },
})
