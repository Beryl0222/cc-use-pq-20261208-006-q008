import type { ActiveFact, Analysis, Review, Span } from '../types.js';
import { effective } from '../analysis/review.js';
import { labels, type Label } from './gold.js';

interface Counting {
  gold:number;
  predicted:number;
  truePositive:number;
  excluded:number;
}

function anchor(report:string,span:Span,stage:string){
  return [report,span.start,span.end,stage].join(':');
}

function compare(label:Label,fact:ActiveFact){
  const rows=[];
  for(const field of ['zone','group','channel','mode'] as const){
    const expected=label[field];
    if(expected===undefined) continue;
    rows.push({field, expected, observed:fact[field], match:expected===fact[field]});
  }
  if(label.time){
    const present=fact.fact.time;
    const expected=label.time.min+'–'+label.time.max;
    const observed=present?present.min+'–'+present.max:undefined;
    rows.push({field:'time' as const, expected,observed,match:expected===observed});
  }
  return rows;
}

function ratio(n:number,d:number){
  return d===0?null:n/d;
}

function calculate(values:Counting){
  return {...values,falsePositive:values.predicted-values.truePositive,
    falseNegative:values.gold-values.truePositive,
    precision:ratio(values.truePositive,values.predicted),
    recall:ratio(values.truePositive,values.gold)};
}

function blank():Counting{
  return {gold:0,predicted:0,truePositive:0,excluded:0};
}

export function assess(analysis:Analysis,review:Review,gold:unknown){
  const set=labels(gold,analysis);
  const seen=effective(analysis,review).filter(row=>!row.excluded);
  const mapped=new Map(set.map(row=>[anchor(row.report,row.anchor,row.action),row]));
  const predicted=new Map(seen.map(row=>[anchor(row.fact.report,row.fact.actionSpan,row.fact.action),row]));
  const summary=blank();
  const stages=new Map<string,Counting>();
  const features=new Map<string,{n:number;correct:number}>();
  const issues=[];
  const stageFor=(id:string)=>{
    const value=stages.get(id) ?? blank();
    stages.set(id,value);
    return value;
  };
  for(const [key,fact] of predicted){
    const label=mapped.get(key);
    const stage=stageFor(fact.fact.action);
    if(label?.ignored){
      summary.excluded++;
      stage.excluded++;
      continue;
    }
    summary.predicted++;
    stage.predicted++;
    if(!label) issues.push({kind:'extra',fact:fact.fact.id,report:fact.fact.report,anchor:fact.fact.actionSpan});
  }
  for(const [key,label] of mapped){
    if(label.ignored) continue;
    summary.gold++;
    const row=stageFor(label.action);
    row.gold++;
    const match=predicted.get(key);
    if(!match){
      issues.push({kind:'missed',label:label.id,report:label.report,anchor:label.anchor});
      continue;
    }
    summary.truePositive++;
    row.truePositive++;
    for(const field of compare(label,match)){
      const entry=features.get(field.field) ?? {n:0,correct:0};
      entry.n++;
      if(field.match) entry.correct++;
      else issues.push({kind:'field',label:label.id,fact:match.fact.id,report:label.report,anchor:label.anchor,...field});
      features.set(field.field,entry);
    }
  }
  return {signature:analysis.signature,extraction:calculate(summary),
    stages:[...stages].sort(([a],[b])=>a.localeCompare(b)).map(([stage,counts])=>({stage,...calculate(counts)})),
    attributes:[...features].sort(([a],[b])=>a.localeCompare(b))
      .map(([field,v])=>({field,...v,score:ratio(v.correct,v.n)})),
    issues};
}
