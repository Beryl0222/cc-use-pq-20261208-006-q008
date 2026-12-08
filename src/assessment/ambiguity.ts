import type { Analysis, Review } from '../types.js';
import { labels } from './gold.js';
import { effective } from '../analysis/review.js';
import { bucketOf } from '../evidence/buckets.js';

export function ambiguity(analysis:Analysis,review:Review,raw:unknown){
  const gold=labels(raw,analysis);
  const actual=effective(analysis,review);
  const lookup=new Map(actual.map(row=>{
    const fact=row.fact;
    return [[fact.report,fact.actionSpan.start,fact.actionSpan.end,fact.action].join('/'),row];
  }));
  const errors=[];
  for(const item of gold){
    if(item.ignored) continue;
    const row=lookup.get([item.report,item.anchor.start,item.anchor.end,item.action].join('/'));
    if(!row) continue;
    const fields=['zone','group','channel'] as const;
    for(const field of fields){
      const wanted=item[field];
      if(wanted===undefined || row[field]===wanted) continue;
      const source=row.fact.scope.find(scope=>scope.type===field);
      const status=row.excluded?'excluded':row[field]?'wrong-selection':
        source?.candidates.includes(wanted)?'held-out':'missed-candidate';
      errors.push({report:item.report,label:item.id,fact:row.fact.id,stage:item.action,field,status,
        wanted,selected:row[field],source,citation:item.anchor,decision:row.decisions,bucket:bucketOf(row)});
    }
  }
  const counts={excluded:0,'wrong-selection':0,'held-out':0,'missed-candidate':0};
  for(const row of errors) counts[row.status as keyof typeof counts]++;
  return {signature:analysis.signature,counts,entries:errors};
}
