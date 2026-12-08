import type { ActiveFact, Analysis, Fact, Resolution, Review } from '../types.js';
import { array, id, keys, modes, must, obj, pick, txt } from '../input/validate.js';

function fieldValue(fact:Fact,field:Resolution['field'],value:string){
  if(field==='ignore'){
    must(value==='yes' || value==='no','ignore_value','排除状态须是 yes 或 no');
  }else if(field==='mode'){
    pick(value,modes,'语气');
  }else{
    const scopes=fact.scope.find(row=>row.type===field);
    must(scopes?.candidates.includes(value),'review_scope','人工选择须有原文候选');
  }
}

function operation(raw:unknown,facts:Map<string,Fact>):Resolution{
  const row=obj(raw,'复核');
  keys(row,['id','fact','field','value','author','rationale','span','supersedes']);
  const factId=id(row.fact,'观察');
  const fact=facts.get(factId);
  must(fact,'unknown_fact','没有该观察');
  const span=obj(row.span,'定位');
  keys(span,['start','end','text']);
  must(span.start===fact.actionSpan.start && span.end===fact.actionSpan.end && span.text===fact.actionSpan.text,
     'stale_span','复核需要确切原引文');
  const field=pick(row.field,['zone','group','channel','mode','ignore'],'复核属性');
  const value=txt(row.value,'复核值',100);
  fieldValue(fact,field,value);
  return {
    id:id(row.id,'复核编号'),
    fact:factId,
    field,
    value,
    author:txt(row.author,'复核者',60),
    rationale:txt(row.rationale,'依据',300),
    supersedes:row.supersedes===undefined?undefined:id(row.supersedes,'上一决定'),
  };
}

export function parseReview(analysis:Analysis,raw:unknown):Review{
  if(raw===undefined) return {signature:analysis.signature,operations:[]};
  const row=obj(raw,'复核簿');
  keys(row,['signature','operations']);
  must(row.signature===analysis.signature,'stale_analysis','原文或目录变化，不能继续套用复核');
  const table=new Map(analysis.facts.map(item=>[item.id,item]));
  const heads=new Map<string,string>();
  const seen=new Set<string>();
  const operations=array(row.operations,'复核记录',0,20000).map(raw=>{
    const record=operation(raw,table);
    const key=record.fact+'/'+record.field;
    must(!seen.has(record.id),'review_duplicate','复核编号已经使用');
    must(heads.get(key)===record.supersedes,'review_branch','复核须接续当前决定');
    heads.set(key,record.id);
    seen.add(record.id);
    return record;
  });
  return {signature:analysis.signature,operations};
}

export function effective(analysis:Analysis,review:Review):ActiveFact[]{
  must(review.signature===analysis.signature,'stale_analysis','不接受另一版复核');
  const decisions=new Map<string,Map<Resolution['field'],Resolution>>();
  for(const row of review.operations){
    const entries=decisions.get(row.fact) ?? new Map();
    entries.set(row.field,row);
    decisions.set(row.fact,entries);
  }
  return analysis.facts.map(fact=>{
    const selected=decisions.get(fact.id);
    const value=(field:'zone'|'group'|'channel')=>{
      const explicit=selected?.get(field);
      if(explicit) return explicit.value;
      const found=fact.scope.find(row=>row.type===field);
      return found?.candidates.length===1?found.candidates[0]:undefined;
    };
    return {
      fact,
      zone:value('zone'),
      group:value('group'),
      channel:value('channel'),
      mode:(selected?.get('mode')?.value as ActiveFact['mode'] | undefined) ?? fact.mode,
      excluded:selected?.get('ignore')?.value==='yes',
      decisions:[...selected?.values() ?? []].map(row=>row.id),
    };
  });
}

export function openCases(analysis:Analysis,review:Review){
  return effective(analysis,review).flatMap(row=>{
    if(row.excluded) return [];
    const missing=[!row.zone?'zone':null,!row.group?'group':null,!row.channel?'channel':null].filter(Boolean);
    const needs=row.mode==='uncertain'||row.mode==='question';
    const time=row.fact.time;
    if(!missing.length && !needs && time &&
      !row.fact.issues.includes('outside_window') && !row.fact.issues.includes('after_report')) return [];
    return [{fact:row.fact.id,report:row.fact.report,excerpt:row.fact.clause,
      missing,mode:row.mode,time,issues:row.fact.issues,scope:row.fact.scope,decisions:row.decisions}];
  });
}
