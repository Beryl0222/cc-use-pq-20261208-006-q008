import type { Analysis,Review } from '../types.js';
import { array,id,keys,must,obj,unique } from '../input/validate.js';
import { cite } from './citations.js';
import { effective } from '../analysis/review.js';
import { bucketOf,bucketId } from './buckets.js';

export function reconstruct(analysis:Analysis,review:Review,raw:unknown){
  const request=obj(raw,'复查引用');
  keys(request,['facts','signature']);
  must(request.signature===analysis.signature,'stale_recall','事实列表来自另一版材料');
  const ids=unique(array(request.facts,'事实编号',1,100).map(row=>id(row,'事实')),x=>x,'事实编号');
  const current=new Map(effective(analysis,review).map(row=>[row.fact.id,row]));
  const book=new Map<string,{id:string;scope:string;entries:Array<ReturnType<typeof cite>>}>();
  for(const key of ids){
    const data=current.get(key);
    must(data,'missing_fact','本版材料没有 '+key);
    const scope=bucketOf(data);
    must(scope,'missing_scope','复查片段尚未确定范围 '+key);
    const by=keyOf(data.fact.origin,bucketId(scope));
    const row=book.get(by) ?? {id:data.fact.origin,scope:bucketId(scope),entries:[]};
    row.entries.push(cite(analysis,review,key));
    book.set(by,row);
  }
  const entries=[...book.values()].sort((a,b)=>a.scope.localeCompare(b.scope)||a.id.localeCompare(b.id));
  const reports=new Set(entries.flatMap(row=>row.entries.map(entry=>entry.report)));
  return {signature:analysis.signature,individual:ids.length,reports:reports.size,entries};
}

function keyOf(origin:string,scope:string){
  return origin+'@'+scope;
}
