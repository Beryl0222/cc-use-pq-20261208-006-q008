import type { Analysis, Review } from '../types.js';
import { effective } from './review.js';
import { stagePosition } from '../evidence/buckets.js';
import { id, integer, keys, modes, obj, pick } from '../input/validate.js';

const issueOrder=['outside_window','after_report','scope','time','mode'] as const;
type Issue=typeof issueOrder[number];

function options(raw:unknown){
  const row=obj(raw,'复核队列筛选');
  keys(row,['scope','report','mode','issue','offset','limit']);
  return {
    scope:row.scope===undefined?undefined:id(row.scope,'区域'),
    report:row.report===undefined?undefined:id(row.report,'记录'),
    mode:row.mode===undefined?undefined:pick(row.mode,modes,'语气'),
    issue:row.issue===undefined?undefined:pick(row.issue,issueOrder,'问题类别'),
    offset:row.offset===undefined?0:integer(row.offset,'起项',0,100000),
    limit:row.limit===undefined?50:integer(row.limit,'页大小',1,300),
  };
}

export function workQueue(analysis:Analysis,review:Review,raw:unknown){
  const query=options(raw);
  const readings=effective(analysis,review).filter(row=>!row.excluded);
  const entries=readings.flatMap(active=>{
    const fact=active.fact;
    if(query.report && fact.report!==query.report || query.mode && active.mode!==query.mode) return [];
    const candidates=fact.scope.find(row=>row.type==='zone')?.candidates ?? [];
    if(query.scope && query.scope!==active.zone && !candidates.includes(query.scope)) return [];
    const issues:Issue[]=[];
    if(fact.issues.includes('outside_window')) issues.push('outside_window');
    if(fact.issues.includes('after_report')) issues.push('after_report');
    if(!active.zone || !active.group || !active.channel) issues.push('scope');
    if(!fact.time) issues.push('time');
    if(active.mode==='uncertain' || active.mode==='question') issues.push('mode');
    if(!issues.length || query.issue && !issues.includes(query.issue)) return [];
    return [{id:fact.id,report:fact.report,action:fact.action,excerpt:fact.clause,issues,
      candidates:fact.scope,mode:active.mode,rationale:active.decisions}];
  });
  const counts:Record<Issue,number>={outside_window:0,after_report:0,scope:0,time:0,mode:0};
  for(const row of entries) for(const flag of row.issues) counts[flag]++;
  entries.sort((a,b)=>issueOrder.indexOf(a.issues[0]!)-issueOrder.indexOf(b.issues[0]!) ||
    stagePosition(a.action)-stagePosition(b.action) || a.id.localeCompare(b.id));
  const {offset,limit}=query;
  return {signature:analysis.signature,total:entries.length,counts,
    entries:entries.slice(offset,offset+limit),next:offset+limit<entries.length?offset+limit:undefined};
}
