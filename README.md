# 演练复盘中文证据台

从中文文字记录里找出能用于演练复盘的发出、收到、确认与集结证据。系统处理本地合成演练资料。没有实际预警发送功能，也不连接手机、真实地震监测或真实场地。

## 运行

使用 Node.js 22.16 及以上。准备锁定依赖后可执行：

```sh
npm test
npm run build
npm run acceptance
```

验收会从原文抽取开始，演示多个来源的重复记录、区间与约定时限的重合、否定材料、带引用的问答和可重算复盘稿。输出为 JSON。任一命令都可把 `--out 结果路径` 放在末尾。只有成功处理才替换输出文件。

## 数据格式

`复盘材料` 为 JSON 对象，包含 `event`、`lexicon` 和 `reports`。

- 场次有 `id,start,duration,stages`。时间是演练当天从零点起算的整数秒，场次不跨日。阶段按执行顺序给出 `announced,received,acknowledged,assembled` 的子集。
- 目录为 `revision,zones,groups,channels`。每项有 `id,label,aliases`。区域可给 `parent`，人群可给常驻区域 `home`，渠道须给 `medium`。
- 每条记录为 `id,observer,role,origin,recorded,text`。role 选 `controller,observer,participant`。同一原始观察的多份转录应使用同一个 origin，来自不同直接观察才使用不同值。工具报告文字近似的可疑重复，事实归属仍以可查来源为准。
- 人工复核为 `{signature,operations}`，记录用 `id,fact,field,value,author,rationale,span`，改同一字段须附 `supersedes`。可核对已出现的 zone、group、channel 候选，以及语气和是否排除。现行版签名变化时需重新复核。
- 计划是观察点数组，每项用 `id,zone,group,channel,stage,by,minOrigins` 说明时限及需几个独立来源。
- 金标是 `{signature,items}`，每条给 `id,report,action,anchor` 和预期的 `mode,zone,group,channel,time`。也可给 `ignored:true`。time 采用 `min,max`。

字符偏移为原始 UTF-16 码元、左闭右开。目录归一使用 Unicode NFKC，匹配后始终回到原记录。可识别 `10:00:20`、`开始后二十秒`、`开始后二十至三十秒` 等文字。只有小时与分钟时可对应这一整分钟。“约”使用有明确边界的演练解析约定，不能充当精确时点。

## 查看原话与复盘

以下子命令使用 `node dist/src/main.js <命令>`。位置参数按顺序填写文件。无复核时用 `-`。

| 子命令 | 参数 |
|---|---|
| analyze、audit、dictionary、usage | 复盘材料 |
| timeline、sequence、sources | 复盘材料 复核 |
| coverage | 复盘材料 复核 计划 |
| query、queue、conflicts、delay、mentions | 复盘材料 复核 查询条件 |
| cite、explain | 复盘材料 复核 观察编号 |
| packet、verify-packet、recall | 复盘材料 复核 引用请求或历史原话包 |
| answer、handback、rollup、deadlines | 复盘材料 复核 计划 问题或筛选条件 |
| brief-preview、brief、verify-brief | 复盘材料 复核 计划 范围或签发材料 |
| assess、ambiguity | 复盘材料 复核 金标 |
| compare | 复盘材料 复核 新材料 新复核 |
| corpus | 语料清单 |

查词条件可使用 phrase、zone、group、channel、stages、modes、includeChildren、includeUnusable、limit。问答用 `{question,zone,group,channel,expectation}`，除 question 外都可省略。多个观察点合适时返回待选项。摘要先用 `{title,zone,includeChildren,limit}` 预览，正式签发用 `{query,digest,author}`。来源或计划改变后旧文稿仍可和原材料一起复核。

独立肯定来源使用证据时间区间的交集，发现冲突则保留各自出处；尚不明确或不具备独立来源的范围由编辑继续核对。时间早于演练或晚于记载的材料单独列出。评估使用人工范围，出处可回溯至同一版原文。
