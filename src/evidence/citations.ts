import type { ActiveFact, Analysis, Review, Span } from '../types.js';
import { effective } from '../analysis/review.js';
import { digest } from '../input/file.js';
import { array, id, keys, must, obj, txt, unique } from '../input/validate.js';
import { spanOk } from '../language/spans.js';
import { bucketOf, usable } from './buckets.js';

function spanList(item:ActiveFact):Span[]{
  const fact=item.fact;
  const values=[fact.clause,fact.actionSpan,
    ...fact.scope.map(row=>row.span),...(fact.time?[fact.time.span]:[]),...(fact.cue?[fact.cue]:[])];
  const table=new Map<string,Span>();
  for(const p of values) table.set(p.start+':'+p.end,p);
  return [...table.values()].sort((a,b)=>a.start-b.start || a.end-b.end);
}

export function cite(analysis:Analysis,review:Review,factId:string){
  const active=effective(analysis,review).find(row=>row.fact.id===factId);
  must(active && !active.excluded,'citation_missing','没有可引用的当前观察');
  const bucket=bucketOf(active);
  must(bucket && usable(active),'citation_unresolved','范围、时点及语气尚未形成可引用观察');
  const report=analysis.source.reports.find(row=>row.id===active.fact.report);
  must(report,'citation_report','原记录不存在');
  const spans=spanList(active);
  must(spans.every(span=>spanOk(report.text,span)),'citation_span','证据原句无法复核');
  const material={
    fact:factId,
    origin:report.origin,
    report:report.id,
    bucket,
    author:report.observer,
    mode:active.mode,
    time:active.fact.time,
    spans,
    decisions:active.decisions,
  };
  return {...material,digest:digest(material)};
}

export function packet(analysis:Analysis,review:Review,raw:unknown){
  const row=obj(raw,'复盘原话包');
  keys(row,['signature','title','facts']);
  must(row.signature===analysis.signature,'stale_packet','选材来自其他版本');
  const facts=unique(array(row.facts,'引用观察',1,200).map(raw=>id(raw,'观察编号')),x=>x,'观察编号');
  const title=txt(row.title,'资料包标题',120);
  const claims=facts.map(fact=>cite(analysis,review,fact));
  const payload={
    signature:analysis.signature,
    approvals:digest(review),
    event:analysis.source.event.id,
    title,
    claims,
  };
  return {...payload,digest:digest(payload)};
}

export function verifyPacket(analysis:Analysis,review:Review,raw:unknown){
  const record=obj(raw,'已整理的原话包');
  const {digest:claimed,...material}=record;
  if(typeof claimed!=='string' || digest(material)!==claimed) return {valid:false,reason:'content_changed'};
  if(record.signature!==analysis.signature || record.approvals!==digest(review)){
    return {valid:false,reason:'wrong_version'};
  }
  const facts=array(record.claims,'原话',1,200).map(raw=>obj(raw,'已整理的原话').fact);
  const repeated=packet(analysis,review,{signature:record.signature,title:record.title,facts});
  return {valid:repeated.digest===claimed,expected:repeated.digest,actual:claimed};
}
