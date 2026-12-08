import type { Analysis, Expectation, Review, Stage } from '../types.js';
import { array, id, keys, integer, must, obj, pick, stages, unique } from '../input/validate.js';
import { bucketId, timeline } from './buckets.js';

export function expectations(analysis:Analysis,raw:unknown):Expectation[]{
  const source=analysis.source;
  const permitted={
    zone:new Set(source.lexicon.zones.map(row=>row.id)),
    group:new Set(source.lexicon.groups.map(row=>row.id)),
    channel:new Set(source.lexicon.channels.map(row=>row.id)),
  };
  return unique(unique(array(raw,'计划观察点',1,4000).map(value=>{
    const row=obj(value,'观察点');
    keys(row,['id','zone','group','channel','stage','by','minOrigins']);
    const known=(kind:keyof typeof permitted)=>{
      const found=id(row[kind],kind);
      must(permitted[kind].has(found),'unknown_scope','观察点引用的范围不存在 '+found);
      return found;
    };
    const stage=pick(row.stage,stages,'演练阶段');
    must(source.event.stages.includes(stage),'unexpected_stage','此演练没有安排该阶段');
    return {
      id:id(row.id,'观察点'),
      zone:known('zone'),
      group:known('group'),
      channel:known('channel'),
      stage,
      by:integer(row.by,'最晚时间',source.event.start,source.event.start+source.event.duration),
      minOrigins:integer(row.minOrigins,'最少独立来源数',1,20),
    };
  }),bucketId,'观察点范围'),row=>row.id,'观察点编号');
}

type Timeline=ReturnType<typeof timeline>[number];
type Outcome='on-time'|'late'|'boundary'|'unproven'|'contradicted'|'disputed'|'missing';

function status(rule:Expectation,seen:Timeline|undefined):Outcome{
  if(!seen || seen.state==='unknown') return 'missing';
  if(seen.state==='disputed') return 'disputed';
  if(seen.state==='denied') return 'contradicted';
  if(seen.affirmative.length<rule.minOrigins || !seen.time) return 'unproven';
  if(seen.time.max<=rule.by) return 'on-time';
  if(seen.time.min>rule.by) return 'late';
  return 'boundary';
}

export function coverage(analysis:Analysis,review:Review,raw:unknown){
  const plan=expectations(analysis,raw);
  const current=timeline(analysis,review);
  const table=new Map(current.map(row=>[row.id,row]));
  const planned=new Set(plan.map(bucketId));
  const rows=plan.map(rule=>{
    const seen=table.get(bucketId(rule));
    return {rule,outcome:status(rule,seen),evidence:seen,
      shortOrigins:Math.max(0,rule.minOrigins-(seen?.affirmative.length ?? 0))};
  });
  const counts=new Map<Outcome,number>();
  const stages=new Map<Stage,{expected:number;confirmed:number}>();
  for(const row of rows){
    counts.set(row.outcome,(counts.get(row.outcome) ?? 0)+1);
    const stage=stages.get(row.rule.stage) ?? {expected:0,confirmed:0};
    stage.expected++;
    if(row.outcome==='on-time') stage.confirmed++;
    stages.set(row.rule.stage,stage);
  }
  return {
    signature:analysis.signature,
    totals:Object.fromEntries(counts),
    stages:[...stages].map(([stage,values])=>({stage,...values})),
    rows,
    unexpected:current.filter(row=>!planned.has(row.id)),
  };
}

export function sequence(analysis:Analysis,review:Review){
  const order=analysis.source.event.stages;
  const current=timeline(analysis,review);
  const result=[];
  for(const value of current){
    if(value.state!=='observed' || !value.time) continue;
    const previous=order[order.indexOf(value.bucket.stage)-1];
    if(!previous) continue;
    const expected=bucketId({...value.bucket,stage:previous});
    const prior=current.find(row=>row.id===expected);
    if(!prior || prior.state!=='observed' || !prior.time){
      result.push({before:expected,after:value.id,code:'predecessor_unverifiable'});
      continue;
    }
    if(prior.time.min>value.time.max){
      result.push({before:expected,after:value.id,code:'backward'});
    }else if(prior.time.max>value.time.min){
      result.push({before:expected,after:value.id,code:'uncertain_order'});
    }
  }
  return result;
}
