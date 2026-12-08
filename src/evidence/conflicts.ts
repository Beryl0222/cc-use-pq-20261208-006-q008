import type { ActiveFact, Analysis, Review } from '../types.js';
import { digest } from '../input/file.js';
import { keys,obj,id,must,integer } from '../input/validate.js';
import { effective } from '../analysis/review.js';
import { byBucket, evidence, bucketId, usable } from './buckets.js';

function pair(one:ActiveFact,another:ActiveFact){
  if(!usable(one) || !usable(another)) return undefined;
  const a=one.fact.time!;
  const b=another.fact.time!;
  if(one.mode!==another.mode){
    return {kind:'polarity',gap:undefined};
  }
  if(one.mode==='confirmed' && (a.max<b.min || b.max<a.min)){
    return {kind:'time',gap:Math.max(a.min-b.max,b.min-a.max)};
  }
  return undefined;
}

function conflicts(rows:ActiveFact[]){
  const all=[];
  const ordered=[...rows].sort((a,b)=>a.fact.id.localeCompare(b.fact.id));
  for(const [i,one] of ordered.entries()){
    for(const another of ordered.slice(i+1)){
      const observed=pair(one,another);
      if(!observed) continue;
      all.push({
        ...observed,
        sameOrigin:one.fact.origin===another.fact.origin,
        first:summarize(one),
        second:summarize(another),
      });
    }
  }
  return all;
}

function summarize(row:ActiveFact){
  return {
    fact:row.fact.id,
    report:row.fact.report,
    source:row.fact.origin,
    mode:row.mode,
    span:row.fact.clause,
    time:row.fact.time,
    decisions:row.decisions,
  };
}

export function conflictDesk(analysis:Analysis,review:Review,raw:unknown){
  const config=obj(raw,'分歧范围');
  keys(config,['zone','offset','limit']);
  const zone=config.zone===undefined?undefined:id(config.zone,'区域');
  const offset=config.offset===undefined?0:integer(config.offset,'起项',0,100000);
  const limit=config.limit===undefined?30:integer(config.limit,'页大小',1,150);
  if(zone) must(analysis.source.lexicon.zones.some(row=>row.id===zone),'unknown_zone','区域不存在');
  const groups=[...byBucket(analysis,review).values()].filter(row=>!zone || row.bucket.zone===zone);
  const book=groups.flatMap(({bucket,rows})=>{
    const record=evidence(rows);
    if(record.state!=='disputed') return [];
    const matches=conflicts(rows);
    return [{key:bucketId(bucket),bucket,record,matches,
      affected:rows.filter(row=>!usable(row)).map(summarize),
      digest:digest({bucket,record,matches})}];
  }).sort((a,b)=>a.key.localeCompare(b.key));
  return {
    signature:analysis.signature,
    total:book.length,
    conflicts:book.slice(offset,offset+limit),
    next:offset+limit<book.length?offset+limit:undefined,
  };
}

export function explainObservation(analysis:Analysis,review:Review,factId:string){
  const row=effective(analysis,review).find(item=>item.fact.id===factId);
  must(row,'unknown_fact','没有该观察');
  const report=analysis.source.reports.find(item=>item.id===row.fact.report);
  const inline=row.fact.scope.map(item=>({
    type:item.type,
    applied:row[item.type],
    candidates:item.candidates,
    inherited:item.inherited,
    evidence:item.span,
  }));
  const edits=review.operations.filter(item=>item.fact===factId);
  return {signature:analysis.signature,report:{id:report?.id,origin:report?.origin,role:report?.role},
    fact:row.fact,applied:{mode:row.mode,excluded:row.excluded,scopes:inline},edits,usable:!!usable(row) && !row.excluded};
}
