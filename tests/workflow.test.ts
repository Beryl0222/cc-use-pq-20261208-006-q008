import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp,readFile,readdir,writeFile,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { analyze } from '../src/analysis/extract.js';
import { parseReview } from '../src/analysis/review.js';
import { answer } from '../src/briefing/answers.js';
import { prepareBrief,finalizeBrief,verifyBrief } from '../src/briefing/brief.js';
import { handback } from '../src/briefing/handback.js';
import { assess } from '../src/assessment/metrics.js';
import { compare } from '../src/assessment/compare.js';
import { evaluateCorpus } from '../src/assessment/corpus.js';
import { rollup } from '../src/evidence/rollup.js';
import { reconstruct } from '../src/evidence/recall.js';
import { sample,plan,log,reviewRow } from './fixtures.js';

test('追问中没有区分范围时留下候选，明确来源时回原记录',()=>{
  const data=analyze(sample());
  const review=parseReview(data,undefined);
  const rules=[plan(),plan('announced',{minOrigins:1})];
  const missing=answer(data,review,rules,{question:'有没有？'});
  assert.equal(missing.status,'ambiguous');
  assert.equal(missing.candidates.length,2);
  const resolved=answer(data,review,rules,{question:'甲组用演练端什么时候收到提醒？'});
  assert.equal(resolved.status,'on-time');
  assert('time' in resolved);
  assert.deepEqual(resolved.time,{min:36020,max:36020});
  assert.equal(resolved.citations?.length,2);
  assert.equal(resolved.citations?.some(row=>row.report==='launch'),false);
  assert.throws(()=>answer(data,review,rules,{question:'甲侧收到提醒了吗',zone:'wing-b'}),/冲突/);
});

test('复盘摘要优先展示争议，签字前核原计划和材料指纹',()=>{
  const data=analyze(sample([
    ...sample().reports,
    log('unclear','a-a','甲侧一组演练端开始后十秒没有收到提醒。'),
  ]));
  const review=parseReview(data,undefined);
  const rules=[plan(),plan('announced',{minOrigins:1})];
  const query={title:'训练复盘',zone:'campus',includeChildren:true,limit:1};
  const preview=prepareBrief(data,review,rules,query);
  assert.equal(preview.rows[0]?.status,'disputed');
  assert.equal(preview.omitted,1);
  const signed=finalizeBrief(data,review,rules,{query,digest:preview.digest,author:'编审'});
  assert(verifyBrief(data,review,rules,signed).valid);
  assert.equal(verifyBrief(data,review,rules,{...signed,author:'新署名'}).valid,false);
  assert.throws(()=>finalizeBrief(data,review,rules,{query:{...query,limit:2},digest:preview.digest,author:'编审'}),/重新预览/);
  const conflict=handback(data,review,rules,{zone:'wing-a',limit:1});
  assert.equal(conflict.items[0]?.type,'conflict');
  assert(conflict.items[0]?.facts.length);
});

test('层级摘要的区域直接值和父级汇总相互可查',()=>{
  const data=analyze(sample());
  const review=parseReview(data,undefined);
  const rules=[plan(),plan('received',{id:'elsewhere',zone:'other',group:'grade-b'})];
  const all=rollup(data,review,rules,{});
  const east=rollup(data,review,rules,{root:'campus',stages:['received']});
  assert.equal(all.totals.needed,2);
  assert.equal(east.totals.needed,1);
  assert.equal(east.totals.onTime,1);
  assert.deepEqual(rollup(data,review,rules,{root:'wing-b'}).totals,
    {needed:0,onTime:0,late:0,indeterminate:0,contradicted:0,disputed:0});
  assert.throws(()=>rollup(data,review,rules,{root:'unknown'}),/不存在/);
});

test('人工标注按预期字段报告错误，并保留忽略项与漏项',()=>{
  const source=sample();
  const data=analyze(source);
  const first=data.facts[0]!;
  const second=data.facts[1]!;
  const text=source.reports[1]!.text;
  const gold={signature:data.signature,items:[
    {id:'correct-first',report:first.report,action:first.action,anchor:first.actionSpan,mode:'denied',zone:'wing-a'},
    {id:'ignore-copy',report:second.report,action:second.action,anchor:second.actionSpan,ignored:true},
    {id:'missing',report:second.report,action:'assembled',anchor:{start:0,end:2,text:text.slice(0,2)}},
  ]};
  const score=assess(data,parseReview(data,undefined),gold);
  assert.equal(score.extraction.excluded,1);
  assert.equal(score.extraction.truePositive,1);
  assert.equal(score.extraction.falseNegative,1);
  assert.equal(score.extraction.falsePositive,2);
  assert.equal(score.attributes.find(row=>row.field==='mode')?.correct,0);
  assert.equal(score.attributes.find(row=>row.field==='zone')?.correct,1);
  const set=evaluateCorpus({id:'dataset',sets:[{case:source,gold,slice:'turn'}]});
  assert.equal(set.summaries.find(row=>row.slice==='all')?.totals.tp,1);
  assert.throws(()=>assess(data,parseReview(data,undefined),{...gold,signature:'old'}),/当前原材料/);
});

test('版本对照不借用重复句的审核，原始证据仍可核对',()=>{
  const source=sample();
  const old=analyze(source);
  const oldReview=parseReview(old,undefined);
  const existing=old.facts.find(row=>row.report==='watch');
  assert(existing);
  source.reports[1]!.text+=source.reports[1]!.text;
  const next=analyze(source);
  const nextReview=parseReview(next,undefined);
  const change=compare(old,oldReview,next,nextReview);
  assert(change.pending.some(row=>row.report==='watch' && row.kind==='multiple'));
  assert(change.stable.some(row=>row.old.startsWith('launch')));
  assert.equal(change.newFacts.filter(id=>id.startsWith('watch')).length,2);
  const batch=reconstruct(old,oldReview,{signature:old.signature,facts:[existing.id,old.facts[2]!.id]});
  assert.equal(batch.individual,2);
  assert.equal(batch.reports,2);
  assert.equal(batch.entries.length,1);
  assert.throws(()=>reconstruct(next,nextReview,{signature:old.signature,facts:[existing.id]}),/另一版/);
  const fixed=parseReview(old,{signature:old.signature,operations:[reviewRow(existing,'ignore','yes')]});
  assert.throws(()=>reconstruct(old,fixed,{signature:old.signature,facts:[existing.id]}),/尚未确定/);
});

test('CLI 缺文件保留已有材料，成功时原子更新并保持可复核引用',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'drill-text-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const file=join(folder,'case.json');
  const out=join(folder,'saved.json');
  await writeFile(file,JSON.stringify(sample()));
  await writeFile(out,'preserved');
  const run=promisify(execFile);
  const cli='dist/src/main.js';
  await assert.rejects(()=>run(process.execPath,[cli,'analyze',join(folder,'unknown.json'),'--out',out]));
  assert.equal(await readFile(out,'utf8'),'preserved');
  await run(process.execPath,[cli,'analyze',file,'--out',out]);
  const value=JSON.parse(await readFile(out,'utf8')) as {facts:Array<{actionSpan:{text:string}}>};
  assert.equal(value.facts[0]?.actionSpan.text,'发出通知');
  assert.deepEqual((await readdir(folder)).sort(),['case.json','saved.json']);
  const demo=await run(process.execPath,[cli,'demo']);
  assert.match(demo.stdout,/"on-time": 1/);
});
