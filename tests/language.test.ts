import assert from 'node:assert/strict';
import test from 'node:test';
import { units, locate, spanOk, normalize } from '../src/language/spans.js';
import { divide } from '../src/language/segments.js';
import { times } from '../src/language/time.js';
import { analyze } from '../src/analysis/extract.js';
import { parseCase,Invalid } from '../src/input/validate.js';
import { dictionaryReport } from '../src/analysis/dictionary.js';
import { mentions } from '../src/analysis/mentions.js';
import { audit } from '../src/evidence/verify.js';
import { log,sample } from './fixtures.js';

test('兼容字符、表情和空白都用原始码元范围',()=>{
  const text='📝 ＡＰＰ　\t 终端ﬀ';
  assert.equal(normalize(text),'📝 app 终端ff');
  const hit=locate(text,['app 终端'])[0];
  assert(hit);
  assert.equal(hit.start,3);
  assert.equal(hit.text,'ＡＰＰ　\t 终端');
  assert(spanOk(text,hit));
  assert.equal(locate(text,['f']).length,0);
  assert.equal(locate(text,['终端ff'])[0]?.text,'终端ﬀ');
  assert.equal(units(text)[0]?.to,2);
});

test('ASCII 别名不能落在更长字符串的一部分',()=>{
  assert.deepEqual(locate('aAPP APPS APP 终端ＡＰＰ',['app']).map(row=>row.text),['APP','ＡＰＰ']);
  assert(!spanOk('📝',{start:1,end:2,text:'📝'.slice(1)}));
  assert(!spanOk('abc',{start:0,end:3,text:'ab'}));
});

test('引号内短句、问句和对比边界各有明确位置',()=>{
  const text='东校一组说：“启动，确认后再核”。有人问到底收到提醒，还是没收到提醒？但另一条记录肯定。';
  const parts=divide(text);
  assert(parts[0]?.quoted);
  assert.equal(parts[0]?.text,'东校一组说：“启动，确认后再核”');
  assert(parts[1]?.question);
  assert(parts[2]?.question);
  assert.equal(parts[3]?.boundary,'contrast');
  for(const part of parts){
    assert(spanOk(text,part));
  }
});

test('中文量词时间、全角时刻、估计和非法时段保留不同依据',()=>{
  const event=sample().event;
  const line=divide('开始后二十至三十秒，１０：０３：０２，开始后约二分钟，25:85。');
  assert.equal(line.length,4);
  const [range,absolute,around,invalid]=line.map(row=>times(row,event));
  assert.deepEqual(range?.times.map(row=>[row.min,row.max,row.basis]),[[36020,36030,'range']]);
  assert.deepEqual(absolute?.times.map(row=>[row.min,row.max,row.basis]),[[36182,36182,'absolute']]);
  assert.deepEqual(around?.times.map(row=>[row.min,row.max]),[[36108,36132]]);
  assert.equal(invalid?.invalid[0]?.text,'25:85');
  const reversed=times(divide('开始后三十至十秒')[0]!,event);
  assert.equal(reversed.times.length,0);
  assert.equal(reversed.invalid.length,1);
});

test('短句沿用明确范围，遇到对比或下一句不自动串用',()=>{
  const raw=sample([log('carry','desk',
    '甲侧一组演练端开始后十秒发出通知，开始后十五秒收到提醒，但开始后十六秒完成签到。开始后两分钟完成集结。')]);
  const current=analyze(raw);
  const [sent,received,ack,joined]=current.facts;
  assert(sent && received && ack && joined);
  assert(sent.scope.every(row=>!row.inherited));
  assert(received.scope.every(row=>row.inherited));
  assert.deepEqual(ack.issues.filter(row=>row.startsWith('missing')),['missing_zone','missing_group','missing_channel']);
  assert.equal(joined.scope.length,0);
  assert(audit(current).valid);
});

test('常驻范围仅消歧已经出现的别名，未出现字段保持未知',()=>{
  const data=sample([
    log('fixed','desk','侧楼甲组演练端开始后十秒收到提醒。'),
    log('unclear','field','侧楼实习组演练端开始后十秒收到提醒。'),
    log('missing','relay','一组演练端开始后十秒收到提醒。'),
  ]);
  const version=analyze(data);
  assert.deepEqual(version.facts[0]?.scope.find(row=>row.type==='zone')?.candidates,['wing-a']);
  assert.deepEqual(version.facts[1]?.scope.find(row=>row.type==='zone')?.candidates,['wing-a','wing-b']);
  assert(!version.facts[2]?.scope.some(row=>row.type==='zone'));
  const inspected=dictionaryReport(version);
  const collision=inspected.records.find(row=>row.text==='侧楼');
  assert.equal(collision?.entries[0]?.anchors,2);
  assert.equal(collision?.entries[0]?.ambiguous,1);
  assert.equal(collision?.entries[0]?.members.length,2);
});

test('断言类别不会把未见、转述、计划和问句并入真实到达',()=>{
  const source=sample([
    log('modes','desk','甲侧一组演练端开始后十秒没有收到提醒。甲侧一组演练端开始后十五秒可能收到通知。甲侧一组演练端开始后十六秒计划完成签到。甲侧一组演练端开始后二十秒收到提醒了吗？'),
  ]);
  const data=analyze(source);
  assert.deepEqual(data.facts.map(row=>row.mode),['denied','uncertain','planned','question']);
  assert.deepEqual(data.facts.map(row=>row.cue?.text),['没有','可能','计划',undefined]);
  assert(data.facts.every(row=>row.scope.length===3));
  assert(audit(data).valid);
});

test('异常登记时间和时点不凭空加入完成证据',()=>{
  const data=analyze(sample([
    log('early','desk','甲侧一组演练端09:59:20发出通知。'),
    log('future','field','甲侧一组演练端开始后十秒收到提醒。',36000),
    log('bad','copy','甲侧一组演练端26:30完成签到。'),
  ]));
  assert.deepEqual(data.facts.map(row=>row.issues),[['outside_window'],['after_report'],['no_time']]);
  assert.equal(data.warnings[0]?.code,'invalid_time');
  assert.equal(data.warnings[0]?.span.text,'26:30');
});

test('非法层级及无效记录在分析前报告具体错误',()=>{
  const copy=sample();
  copy.lexicon.zones[0]!.parent='wing-a';
  assert.throws(()=>parseCase(copy),(e:unknown)=>e instanceof Invalid && e.code==='zone_cycle');
  copy.lexicon.zones[0]!.parent=undefined;
  copy.lexicon.zones[1]!.parent='missing';
  assert.throws(()=>parseCase(copy),/上级区域不存在/);
  copy.lexicon.zones[1]!.parent='campus';
  copy.reports.push(copy.reports[0]!);
  assert.throws(()=>parseCase(copy),/重复/);
  assert.throws(()=>parseCase({...sample(),action:'send'}),/未知字段/);
});

test('文字诊断按记录显示未匹配术语，不把它们伪装成观察',()=>{
  const data=sample([log('check','field','甲侧一组演练端。乙侧二组演练端开始后十秒发出通知。')]);
  data.event.stages=['received'];
  const analysis=analyze(data);
  const report=mentions(analysis,{report:'check',limit:1});
  assert.equal(report.total,2);
  assert.equal(report.unusedScope,6);
  assert.equal(report.omittedActions,1);
  assert.equal(report.next,1);
  assert(report.entries[0]?.terms.every(row=>!row.usedBy.length));
  assert.equal(analysis.warnings[0]?.code,'outside_protocol');
});
