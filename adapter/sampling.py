"""Qwen4 generation defaults for Control 0.1.95; imported by options.py."""

def number(key,label,help_text,lo,hi,default,step=.01):
    return dict(key=key,label=label,help=help_text,group='采样',type='int' if step==1 else 'float',min=lo,max=hi,default=default,step=step)

SAMPLING=[
    dict(key='customSampling',type='bool',group='采样',default=False,label='自定义采样默认值',help='关闭时按模型与思考模式自动选取。开启后以下参数作为服务默认值，客户端显式传值优先；需重启。'),
    number('temperature','温度 · temperature','越低越稳定，0 为贪心生成。思考模式可从 1.0 起，非思考可从 0.7 起。',0,2,1.0),
    number('topP','累计概率 · top_p','只从累计概率达到阈值的候选中抽取。越小越集中，1 不裁剪。',.01,1,.95),
    number('topK','候选数量 · top_k','最多保留多少个高概率候选。当前引擎最多 64 个，1 倾向固定选词。',1,64,20,1),
    number('minP','相对概率下限 · min_p','排除相对最高概率过低的候选。0 关闭；与 Top P 同时收紧可能减少多样性。',0,1,0),
    number('presencePenalty','出现惩罚 · presence','已出现过的词受到固定惩罚。0 关闭；太高会妨碍复述、代码和术语。',0,2,0),
    number('frequencyPenalty','频次惩罚 · frequency','出现次数越多惩罚越强。0 关闭，反复输出相同短句时可小幅提高。',0,2,0),
    number('repetitionPenalty','重复惩罚 · repetition','乘法惩罚，1 为中性。大于 1 减少重复，小于 1 鼓励重复。',.1,2,1),
    number('penaltyLastN','惩罚回看长度 · tokens','计算重复惩罚时回看的最近 token 数；0 不指定，使用引擎默认。',0,200000,0,1),
    number('seed','随机种子 · seed','0 不指定。固定正整数便于对照，不能保证跨驱动或并发完全复现。',0,2147483647,0,1),
]


def apply_sampling(c,cfg):
    if not c.get('customSampling'): return
    keys={'temperature':'temperature','topP':'top_p','topK':'top_k','minP':'min_p','presencePenalty':'presence_penalty','frequencyPenalty':'frequency_penalty','repetitionPenalty':'repetition_penalty','penaltyLastN':'penalty_last_n','seed':'seed'}
    cfg['sampling']={native:c[key] for key,native in keys.items() if key not in ('seed','penaltyLastN') or c[key]>0}
