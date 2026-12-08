import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../src/analysis/extract.js';
import { parseReview, openCases } from '../src/analysis/review.js';
import { workQueue } from '../src/analysis/queue.js';
import { coverage,sequence } from '../src/evidence/coverage.js';
import { timeline } from '../src/evidence/buckets.js';
import { sources } from '../src/evidence/independence.js';
import { cite,packet,verifyPacket } from '../src/evidence/citations.js';
import { find } from '../src/evidence/questions.js';
import { conflictDesk,explainObservation } from '../src/evidence/conflicts.js';
import { delayReport } from '../src/evidence/latency.js';
import { compareDeadlines } from '../src/evidence/deadlines.js';
import { sample,log,plan,reviewRow } from './fixtures.js';

test('重复摘录共享来源，另一个带区间的来源可形成时间交集',()=>{
  const analysis=analyze(sample());
  const review=parseReview(analysis,undefined);
  const chart=timeline(analysis,review);
  const read=chart.find(row=>row.bucket.stage==='received');
  assert(read);
  assert.deepEqual(read.time,{min:36020,max:36020});
  assert.deepEqual(read.affirmative,['field','sensor']);
  assert.deepEqual(read.sourceCoverage.find(row=>row.origin==='sensor')?.affirmed.length,2);
  const result=coverage(analysis,review,[plan(),plan('announced',{minOrigins:2})]);
  assert.deepEqual(result.rows.map(row=>row.outcome),['on-time','unproven']);
  assert.equal(result.rows[1]?.shortOrigins,1);
  const delay=delayReport(analysis,review,{from:'announced',to:'received'});
  assert.deepEqual(delay.limits,{lowest:10,highest:10});
  assert.deepEqual(sequence(analysis,review),[]);
});

test('来源相同的冲突继续待查，不能承认两份独立证据',()=>{
  const reports=sample().reports;
  reports.push(log('negated','sensor','甲侧一组演练端开始后二十秒没有收到提醒。'));
  const analysis=analyze(sample(reports));
  const blank=parseReview(analysis,undefined);
  const first=coverage(analysis,blank,[plan()]);
  assert.equal(first.rows[0]?.outcome,'disputed');
  assert.deepEqual(first.rows[0]?.evidence?.mixed,['sensor']);
  const desk=conflictDesk(analysis,blank,{zone:'wing-a'});
  assert.equal(desk.total,1);
  assert(desk.conflicts[0]?.matches.some(row=>row.kind==='polarity' && row.sameOrigin));
  const fact=analysis.facts.find(row=>row.report==='negated');
  assert(fact);
  const command=reviewRow(fact,'ignore','yes','discard-copy');
  const corrected=parseReview(analysis,{signature:analysis.signature,operations:[command]});
  assert.equal(coverage(analysis,corrected,[plan()]).rows[0]?.outcome,'on-time');
  const details=explainObservation(analysis,corrected,fact.id);
  assert(details.applied.excluded);
  assert.equal(details.edits[0]?.rationale,command.rationale);
  assert(!details.usable);
});

test('不相交的独立时点既不选较晚也不选平均值',()=>{
  const analysis=analyze(sample([
    log('fast','desk','甲侧一组演练端开始后十至二十秒收到提示。甲侧一组演练端开始后十至二十秒收到提醒。'),
    log('slow','field','甲侧一组演练端开始后三十秒收到提醒。'),
  ]));
  const review=parseReview(analysis,undefined);
  const read=timeline(analysis,review)[0];
  assert.equal(read?.state,'disputed');
  assert.equal(read?.temporalConflict,true);
  assert.equal(read?.time,undefined);
  const checks=conflictDesk(analysis,review,{});
  assert.equal(checks.conflicts[0]?.matches[0]?.gap,10);
  assert.equal(checks.conflicts[0]?.matches[0]?.kind,'time');
});

test('证据区间横跨阈值保留待判断，改变阈值只影响模拟结果',()=>{
  const analysis=analyze(sample([
    log('rough','desk','甲侧一组演练端开始后约二十秒收到通知。'),
    log('late','field','乙侧二组演练端开始后三分钟收到提醒。'),
  ]));
  const blank=parseReview(analysis,undefined);
  const rules=[plan('received',{by:36020,minOrigins:1}),
    plan('received',{id:'west',zone:'wing-b',group:'grade-b',minOrigins:1})];
  const current=coverage(analysis,blank,rules);
  assert.deepEqual(current.rows.map(row=>row.outcome),['boundary','late']);
  const view=compareDeadlines(analysis,blank,rules,[{id:'received-test',by:36022}]);
  assert.equal(view.items[0]?.before,'boundary');
  assert.equal(view.items[0]?.after,'on-time');
  assert.equal(view.changed,1);
  assert.equal(coverage(analysis,blank,rules).rows[0]?.rule.by,36020);
});

test('计划、问句和不确定材料可回查，不能签成事实',()=>{
  const analysis=analyze(sample([
    log('estimate','field','甲侧一组演练端开始后十秒预计完成签到。甲侧一组演练端开始后十五秒可能收到提醒。'),
    log('query','desk','甲侧一组演练端开始后十五秒收到通知了吗？'),
  ]));
  const review=parseReview(analysis,undefined);
  assert.equal(find(analysis,review,{zone:'wing-a'}).total,0);
  const queried=find(analysis,review,{includeUnusable:true,modes:['planned','question'],zone:'campus',includeChildren:true});
  assert.equal(queried.total,2);
  assert(queried.hits.every(row=>row.original.text.includes(row.active.fact.actionSpan.text)));
  assert.equal(openCases(analysis,review).length,2);
  assert.equal(workQueue(analysis,review,{issue:'mode',limit:1}).next,1);
  assert.throws(()=>cite(analysis,review,analysis.facts[0]!.id),/尚未形成/);
});

test('人工决定只接续对应属性和原文本位置',()=>{
  const analysis=analyze(sample([
    log('unclear','desk','侧楼实习组演练端开始后十秒收到提醒。'),
  ]));
  const first=analysis.facts[0]!;
  const north=reviewRow(first,'zone','wing-a','to-a');
  const south={...reviewRow(first,'zone','wing-b','to-b'),supersedes:north.id};
  const good=parseReview(analysis,{signature:analysis.signature,operations:[north,south]});
  assert.equal(timeline(analysis,good)[0]?.bucket.zone,'wing-b');
  assert.equal(openCases(analysis,good).length,0);
  const parse=(ops:unknown[])=>parseReview(analysis,{signature:analysis.signature,operations:ops});
  assert.throws(()=>parse([north,{...south,supersedes:'missing'}]),/接续/);
  assert.throws(()=>parse([north,north]),/已经使用/);
  assert.throws(()=>parse([{...north,value:'other'}]),/候选/);
  assert.throws(()=>parse([{...north,span:{...north.span,start:1}}]),/确切原引文/);
  assert.throws(()=>parseReview(analysis,{signature:'other',operations:[]}),/原文或目录/);
});

test('证据包锁原材料和人工审查，篡改片段不能继续复核',()=>{
  const analysis=analyze(sample());
  const blank=parseReview(analysis,undefined);
  const fact=analysis.facts[0]!;
  const cited=cite(analysis,blank,fact.id);
  assert(cited.spans.some(span=>span.text==='发出通知'));
  const packed=packet(analysis,blank,{signature:analysis.signature,title:'发出通知的材料',facts:[fact.id]});
  assert.equal(verifyPacket(analysis,blank,packed).valid,true);
  assert.equal(verifyPacket(analysis,blank,{...packed,title:'异文'}).valid,false);
  const judged=parseReview(analysis,{signature:analysis.signature,operations:[reviewRow(fact,'mode','denied')]});
  assert.equal(verifyPacket(analysis,judged,packed).reason,'wrong_version');
  assert.throws(()=>packet(analysis,blank,{signature:analysis.signature,title:'重复',facts:[fact.id,fact.id]}),/重复/);
});

test('文本近似用于提示，同源统计仍以可核来源编号为准',()=>{
  const analysis=analyze(sample([
    log('origin','a-a','甲侧一组演练端开始后二十秒收到提醒。'),
    log('copy1','a-a','甲侧一组演练端开始后二十秒收到提醒。'),
    log('copy2','b-b','甲侧一组演练端开始后二十秒收到提醒。'),
  ]));
  const blank=parseReview(analysis,undefined);
  const view=sources(analysis,blank);
  assert.equal(view.origin.length,2);
  assert.equal(view.origin[0]?.reports.length,2);
  assert.equal(view.possibleCopies.length,2);
  assert(view.possibleCopies.every(row=>row.score===1));
  assert.equal(coverage(analysis,blank,[plan()]).rows[0]?.outcome,'on-time');
});
