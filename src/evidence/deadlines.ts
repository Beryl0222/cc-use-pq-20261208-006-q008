import type { Analysis,Review } from '../types.js';
import { array, id, integer, keys, must, obj, unique } from '../input/validate.js';
import { coverage,expectations } from './coverage.js';

function proposal(analysis:Analysis,plan:unknown,raw:unknown){
  const rules=expectations(analysis,plan);
  const index=new Map(rules.map(rule=>[rule.id,rule]));
  const items=unique(array(raw,'拟议时限',1,1000).map(raw=>{
    const item=obj(raw,'拟议时限');
    keys(item,['id','by','minOrigins']);
    const key=id(item.id,'观察点');
    const original=index.get(key);
    must(original,'unknown_expectation','找不到指定的原观察点');
    must(item.by!==undefined || item.minOrigins!==undefined,'no_change','须指定时限或来源数量');
    const event=analysis.source.event;
    const by=item.by===undefined?original.by:integer(item.by,'最晚时间',event.start,event.start+event.duration);
    const minOrigins=item.minOrigins===undefined?original.minOrigins:integer(item.minOrigins,'最少来源数',1,20);
    return {id:key,by,minOrigins};
  }),row=>row.id,'拟议观察点');
  const changes=new Map(items.map(row=>[row.id,row]));
  return {
    rules,
    next:rules.map(rule=>({...rule,...changes.get(rule.id)})),
    outcomes:changes,
  };
}

export function compareDeadlines(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const scope=proposal(analysis,plan,raw);
  const before=coverage(analysis,review,scope.rules);
  const after=coverage(analysis,review,scope.next);
  const matching=new Map(after.rows.map(row=>[row.rule.id,row]));
  const items=before.rows.filter(row=>scope.outcomes.has(row.rule.id)).map(row=>{
    const next=matching.get(row.rule.id)!;
    const changes=[];
    if(row.rule.by!==next.rule.by) changes.push({field:'by',from:row.rule.by,to:next.rule.by});
    if(row.rule.minOrigins!==next.rule.minOrigins){
      changes.push({field:'minOrigins',from:row.rule.minOrigins,to:next.rule.minOrigins});
    }
    return {
      key:row.rule.id,
      before:row.outcome,
      after:next.outcome,
      changes,
      sourceCount:next.evidence?.affirmative.length ?? 0,
      time:next.evidence?.time,
      shortOrigins:next.shortOrigins,
    };
  });
  return {
    signature:analysis.signature,
    items,
    changed:items.filter(row=>row.before!==row.after).length,
    recordedDistribution:before.totals,
    scenarioDistribution:after.totals,
  };
}
