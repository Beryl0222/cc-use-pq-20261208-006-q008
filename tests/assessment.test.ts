import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../src/analysis/extract.js';
import { parseReview } from '../src/analysis/review.js';
import { ambiguity } from '../src/assessment/ambiguity.js';
import { audit } from '../src/evidence/verify.js';
import { coverage } from '../src/evidence/coverage.js';
import { find } from '../src/evidence/questions.js';
import { log,sample,reviewRow,plan } from './fixtures.js';

test('歧义评估区别列中但未确认、判错和没有找到候选',()=>{
  const data=analyze(sample([
    log('unclear','field','侧楼实习组APP开始后二十秒收到提醒。'),
    log('missing','field','实习组APP开始后二十秒收到提醒。'),
  ]));
  const [a,b]=data.facts;
  assert(a && b);
  const gold={signature:data.signature,items:[a,b].map((fact,i)=>({
    id:'label-'+i,report:fact.report,action:fact.action,anchor:fact.actionSpan,zone:'wing-a',
  }))};
  const initial=ambiguity(data,parseReview(data,undefined),gold);
  assert.deepEqual(initial.counts,{excluded:0,'wrong-selection':0,'held-out':1,'missed-candidate':1});
  const checked=parseReview(data,{signature:data.signature,operations:[reviewRow(a,'zone','wing-b')]});
  const report=ambiguity(data,checked,gold);
  assert.equal(report.counts['wrong-selection'],1);
  assert.equal(report.entries.find(row=>row.status==='wrong-selection')?.decision[0],'decision');
  assert.equal(report.counts['missed-candidate'],1);
  assert.equal(report.entries.find(row=>row.status==='missed-candidate')?.source,undefined);
});

test('证据审计不接受不存在的来源和改变后的原话坐标',()=>{
  const data=analyze(sample());
  const copy=structuredClone(data.facts[0]!);
  data.facts.push(copy);
  copy.actionSpan.text='另一个动作';
  copy.cue={start:0,end:2,text:'错误'};
  copy.scope[0]!.inherited=true;
  const findings=audit(data).findings;
  assert(findings.some(row=>row.kind==='duplicate_fact'));
  assert(findings.some(row=>row.kind==='broken_span'));
  assert(findings.some(row=>row.kind==='invalid_inheritance'));
  copy.origin='different-origin';
  assert(audit(data).findings.some(row=>row.kind==='wrong_report'));
});

test('复盘范围的名称与真实证据使用原目录，重复观察点和同名重写被拒绝',()=>{
  const data=analyze(sample());
  const review=parseReview(data,undefined);
  assert.throws(()=>coverage(data,review,[plan(),plan('announced',{id:'received-test'})]),/编号重复/);
  assert.throws(()=>coverage(data,review,[plan('received',{zone:'wrong'})]),/范围不存在/);
  const query=find(data,review,{phrase:'开始后二十秒',stages:['received'],zone:'campus',includeChildren:true});
  assert.equal(query.total,2);
  assert(query.hits.every(row=>row.marks[0]?.text==='开始后二十秒'));
  assert(query.hits.every(row=>row.active.zone==='wing-a'));
});
