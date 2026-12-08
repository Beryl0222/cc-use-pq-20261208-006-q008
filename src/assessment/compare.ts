import type { ActiveFact, Analysis, Review } from '../types.js';
import { effective } from '../analysis/review.js';
import { must } from '../input/validate.js';
import { normalize } from '../language/spans.js';
import { timeline } from '../evidence/buckets.js';

function fingerprint(row:ActiveFact){
  const source=row.fact;
  return [source.report,source.action,normalize(source.actionSpan.text),normalize(source.clause.text)].join('\u0000');
}

function features(row:ActiveFact){
  return {
    mode:row.mode,
    zone:row.zone,
    group:row.group,
    channel:row.channel,
    time:row.fact.time?[row.fact.time.min,row.fact.time.max].join('-'):undefined,
    excluded:row.excluded,
  };
}

function delta(a:ActiveFact,b:ActiveFact){
  const x=features(a);
  const y=features(b);
  return (Object.keys(x) as Array<keyof typeof x>).flatMap(field=>
    x[field]===y[field]?[]:[{field,previous:x[field],current:y[field]}]);
}

export function compare(before:Analysis,ar:Review,after:Analysis,br:Review){
  must(before.source.event.id===after.source.event.id,'event_mismatch','请比较同一个演练的材料');
  const left=effective(before,ar);
  const right=effective(after,br);
  const leftCounts=new Map<string,number>();
  for(const item of left){
    const key=fingerprint(item);
    leftCounts.set(key,(leftCounts.get(key) ?? 0)+1);
  }
  const rightKeys=new Map<string,ActiveFact[]>();
  for(const item of right){
    const key=fingerprint(item);
    const list=rightKeys.get(key) ?? [];
    list.push(item);
    rightKeys.set(key,list);
  }
  const stable=[];
  const changes=[];
  const pending=[];
  const used=new Set<string>();
  for(const item of left){
    const key=fingerprint(item);
    const targets=rightKeys.get(key) ?? [];
    if(targets.length!==1 || leftCounts.get(key)!==1){
      pending.push({old:item.fact.id,report:item.fact.report,span:item.fact.actionSpan,
        candidates:targets.map(row=>row.fact.id),kind:targets.length?'multiple':'not_found'});
      continue;
    }
    const target=targets[0]!;
    used.add(target.fact.id);
    const edits=delta(item,target);
    if(edits.length) changes.push({old:item.fact.id,new:target.fact.id,edits});
    else stable.push({old:item.fact.id,new:target.fact.id});
  }
  const latest=new Map(timeline(after,br).map(row=>[row.id,row]));
  const affected=timeline(before,ar).flatMap(old=>{
    const next=latest.get(old.id);
    if(next?.state===old.state && next?.time?.min===old.time?.min && next?.time?.max===old.time?.max &&
        next?.affirmative.join('/')===old.affirmative.join('/')) return [];
    return [{key:old.id,previous:old.state,current:next?.state,previousTime:old.time,currentTime:next?.time}];
  });
  return {
    before:before.signature,
    after:after.signature,
    stable,changes,pending,affected,
    newFacts:right.filter(row=>!used.has(row.fact.id)).map(row=>row.fact.id),
  };
}
