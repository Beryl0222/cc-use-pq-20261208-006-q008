import type { Analysis, Bucket, Review, Stage } from '../types.js';
import { id, keys, obj, pick, stages, must } from '../input/validate.js';
import { bucketId, timeline } from './buckets.js';

type Observation=ReturnType<typeof timeline>[number];

function duration(first:Observation,second:Observation){
  if(first.state!=='observed' || second.state!=='observed' || !first.time || !second.time){
    return {kind:'unverified' as const};
  }
  const min=second.time.min-first.time.max;
  const max=second.time.max-first.time.min;
  if(max<0) return {kind:'reverse' as const,min,max};
  return {kind:min<0?'ambiguous_order' as const:'bounded' as const,min,max};
}

function choose(field:'zone'|'group'|'channel',row:Record<string,unknown>,analysis:Analysis){
  if(row[field]===undefined) return undefined;
  const value=id(row[field],field);
  const table={zone:analysis.source.lexicon.zones,group:analysis.source.lexicon.groups,
    channel:analysis.source.lexicon.channels};
  must(table[field].some(item=>item.id===value),'latency_scope','范围不存在');
  return value;
}

function filter(raw:unknown,analysis:Analysis){
  const row=obj(raw,'延迟筛选');
  keys(row,['from','to','zone','group','channel']);
  const from=pick(row.from,stages,'起始阶段');
  const to=pick(row.to,stages,'最后阶段');
  const setup=analysis.source.event.stages;
  must(setup.includes(from) && setup.indexOf(to)>setup.indexOf(from),'latency_order','请选择演练中由早到晚的两个阶段');
  return {
    from,to,zone:choose('zone',row,analysis),group:choose('group',row,analysis),channel:choose('channel',row,analysis),
  };
}

function triplet(scope:Bucket){
  return [scope.zone,scope.group,scope.channel].join('/');
}

function select(rows:Observation[],options:ReturnType<typeof filter>){
  return rows.filter(row=>(!options.zone || row.bucket.zone===options.zone) &&
    (!options.group || row.bucket.group===options.group) &&
    (!options.channel || row.bucket.channel===options.channel));
}

export function delayReport(analysis:Analysis,review:Review,input:unknown){
  const options=filter(input,analysis);
  const observed=select(timeline(analysis,review),options);
  const matters=observed.filter(row=>row.bucket.stage===options.from||row.bucket.stage===options.to);
  const sets=new Map<string,Map<Stage,Observation>>();
  for(const item of matters){
    const key=triplet(item.bucket);
    const known=sets.get(key) ?? new Map();
    known.set(item.bucket.stage,item);
    sets.set(key,known);
  }
  const totals:Record<string,number>={};
  const rows=[...sets].map(([key,map])=>{
    const first=map.get(options.from);
    const second=map.get(options.to);
    const estimate=first && second?duration(first,second):{kind:'missing' as const};
    totals[estimate.kind]=(totals[estimate.kind] ?? 0)+1;
    return {key,estimate,from:first?bucketId(first.bucket):undefined,to:second?bucketId(second.bucket):undefined,
      priorSources:first?.affirmative ?? [],laterSources:second?.affirmative ?? []};
  });
  const bounded=rows.flatMap(row=>row.estimate.kind==='bounded'?[row.estimate]:[]);
  const limits=bounded.length?{
    lowest:Math.min(...bounded.map(row=>row.min)),
    highest:Math.max(...bounded.map(row=>row.max)),
  }:undefined;
  return {signature:analysis.signature,options,totals,limits,rows};
}
