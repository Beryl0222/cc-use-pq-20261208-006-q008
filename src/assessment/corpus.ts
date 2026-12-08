import type { Analysis } from '../types.js';
import { analyze } from '../analysis/extract.js';
import { parseReview } from '../analysis/review.js';
import { assess } from './metrics.js';
import { array, id, keys, obj, unique } from '../input/validate.js';
import { digest } from '../input/file.js';

export function evaluateCorpus(raw:unknown){
  const row=obj(raw,'复盘语料');
  keys(row,['id','sets']);
  const corpus=id(row.id,'语料编号');
  const sets=array(row.sets,'场次标注',1,100).map(raw=>{
    const entry=obj(raw,'场次标注');
    keys(entry,['case','review','gold','slice']);
    const analysis=analyze(entry.case);
    const review=parseReview(analysis,entry.review);
    const report=assess(analysis,review,entry.gold);
    return {event:analysis.source.event.id,slice:id(entry.slice,'样本分组'),
      signatures:{case:analysis.signature,review:digest(review),labels:digest(entry.gold)},report};
  });
  unique(sets,row=>row.event,'演练场次');
  const groups=new Map<string,typeof sets>();
  for(const row of sets){
    for(const label of new Set(['all',row.slice])){
      const list=groups.get(label) ?? [];
      list.push(row);
      groups.set(label,list);
    }
  }
  const summaries=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([slice,items])=>{
    const totals=items.reduce((acc,row)=>{
      const counts=row.report.extraction;
      acc.tp+=counts.truePositive;
      acc.correct+=counts.gold;
      acc.predicted+=counts.predicted;
      acc.excluded+=counts.excluded;
      return acc;
    },{tp:0,correct:0,predicted:0,excluded:0});
    const attributes=new Map<string,{n:number;correct:number}>();
    for(const item of items){
      for(const value of item.report.attributes){
        const summary=attributes.get(value.field) ?? {n:0,correct:0};
        summary.n+=value.n;
        summary.correct+=value.correct;
        attributes.set(value.field,summary);
      }
    }
    return {slice,events:items.length,totals,precision:totals.predicted?totals.tp/totals.predicted:null,
      recall:totals.correct?totals.tp/totals.correct:null,
      attributes:[...attributes].map(([field,row])=>({field,...row,accuracy:row.correct/row.n}))};
  });
  return {corpus,summaries,sets,signature:digest({corpus,sets:sets.map(item=>item.signatures)})};
}

export function validateScopeUsage(analysis:Analysis){
  const types=['zone','group','channel'] as const;
  const groups=[];
  for(const type of types){
    const observed=new Map<string,{direct:number;inherited:number;ambiguous:number}>();
    const discovered=new Set<string>();
    for(const fact of analysis.facts){
      for(const scope of fact.scope.filter(row=>row.type===type)){
        for(const candidate of scope.candidates){
          const summary=observed.get(candidate) ?? {direct:0,inherited:0,ambiguous:0};
          if(scope.candidates.length>1) summary.ambiguous++;
          else if(scope.inherited) summary.inherited++;
          else summary.direct++;
          observed.set(candidate,summary);
          discovered.add(candidate);
        }
      }
    }
    const table={zone:analysis.source.lexicon.zones,group:analysis.source.lexicon.groups,channel:analysis.source.lexicon.channels};
    groups.push({type,unused:table[type].filter(row=>!discovered.has(row.id)).map(row=>row.id).sort(),
      coverage:[...observed].sort(([a],[b])=>a.localeCompare(b)).map(([id,stats])=>({id,...stats}))});
  }
  return {signature:analysis.signature,groups};
}
