import type { Analysis, Review } from '../types.js';
import { id, integer, keys, obj, pick } from '../input/validate.js';
import { workQueue } from '../analysis/queue.js';
import { conflictDesk } from '../evidence/conflicts.js';
import { coverage } from '../evidence/coverage.js';
import { digest } from '../input/file.js';

export function handback(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const row=obj(raw,'复盘待办分配');
  keys(row,['zone','limit','priority']);
  const zone=row.zone===undefined?undefined:id(row.zone,'区域');
  const limit=row.limit===undefined?20:integer(row.limit,'最大事项',1,150);
  const priority=row.priority===undefined?'disputes':pick(row.priority,['disputes','sources'],'排序');
  const direct=workQueue(analysis,review,{scope:zone,limit:150});
  const conflicts=conflictDesk(analysis,review,{zone,limit:150});
  const planned=coverage(analysis,review,plan).rows.filter(row=>!zone || row.rule.zone===zone);
  const waiting=planned.filter(row=>row.outcome==='unproven' || row.outcome==='missing' || row.outcome==='boundary');
  const tasks=[
    ...conflicts.conflicts.map(item=>({
      type:'conflict',
      id:item.key,
      action:'核对相反说法或原见证时间',
      priority:priority==='disputes'?0:2,
      facts:[...new Set(item.matches.flatMap(pair=>[pair.first.fact,pair.second.fact]))],
    })),
    ...direct.entries.map(item=>({
      type:'fact',
      id:item.id,
      action:'核对原文范围、语气或时间',
      priority:1,
      facts:[item.id],
    })),
    ...waiting.map(item=>({
      type:'expectation',
      id:item.rule.id,
      action:item.outcome==='boundary'?'查证约定时间附近的实际时点':'寻找独立见证',
      priority:priority==='sources'?0:2,
      facts:item.evidence?.sourceCoverage.flatMap(row=>row.affirmed) ?? [],
    })),
  ];
  tasks.sort((a,b)=>a.priority-b.priority||a.type.localeCompare(b.type)||a.id.localeCompare(b.id));
  const total=direct.total+conflicts.total+waiting.length;
  const items=tasks.slice(0,limit);
  const packet={zone,items,unshown:total-items.length,signature:analysis.signature,review:digest(review)};
  return {...packet,digest:digest(packet)};
}
