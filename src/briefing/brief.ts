import type { Analysis, Review } from '../types.js';
import { digest } from '../input/file.js';
import { id, integer, keys, must, obj, txt } from '../input/validate.js';
import { ScopeDirectory } from '../language/scopes.js';
import { coverage, sequence } from '../evidence/coverage.js';
import { cite } from '../evidence/citations.js';

function options(raw:unknown,analysis:Analysis){
  const row=obj(raw,'复盘摘要条件');
  keys(row,['title','zone','limit','includeChildren']);
  const title=txt(row.title,'标题',100);
  const zone=id(row.zone,'区域');
  must(analysis.source.lexicon.zones.some(row=>row.id===zone),'unknown_zone','没有该区域');
  must(row.includeChildren===undefined || typeof row.includeChildren==='boolean',
    'include_children','子区域开关须为布尔值');
  return {title,zone,limit:row.limit===undefined?50:integer(row.limit,'最大正文数',1,300),
    includeChildren:row.includeChildren===true};
}

type Row=ReturnType<typeof coverage>['rows'][number];
const rank:Record<Row['outcome'],number>={
  disputed:0,contradicted:1,missing:2,unproven:3,boundary:4,late:5,'on-time':6,
};
const stateText:Record<Row['outcome'],string>={
  disputed:'证据冲突',contradicted:'记录显示未完成',missing:'没有足够记录',
  unproven:'独立来源不足',boundary:'记录时段跨过约定时间',late:'可确认超时','on-time':'可确认在约定时间以内',
};

function line(row:Row,analysis:Analysis,review:Review){
  const {rule,evidence,outcome}=row;
  const source=analysis.source.lexicon;
  const label=(table:Array<{id:string;label:string}>,id:string)=>table.find(row=>row.id===id)?.label ?? id;
  const proof=evidence?.sourceCoverage.flatMap(origin=>{
    const select=[origin.affirmed[0],origin.denied[0]].filter((x):x is string=>x!==undefined);
    return select.map(fact=>cite(analysis,review,fact));
  }) ?? [];
  const parts=[label(source.zones,rule.zone),label(source.groups,rule.group),label(source.channels,rule.channel)];
  return {id:rule.id,key:evidence?.id,subject:parts.join('／'),stage:rule.stage,status:outcome,
    note:stateText[outcome],range:evidence?.time,evidence:proof};
}

export function prepareBrief(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const query=options(raw,analysis);
  const directory=new ScopeDirectory(analysis.source.lexicon);
  const includes=(zone:string)=>zone===query.zone || query.includeChildren && directory.contains(query.zone,zone);
  const report=coverage(analysis,review,plan);
  const relevant=report.rows.filter(row=>includes(row.rule.zone));
  must(relevant.length>0,'empty_scope','范围没有计划观察点');
  const ordered=[...relevant].sort((a,b)=>rank[a.outcome]-rank[b.outcome] ||
    a.rule.by-b.rule.by || a.rule.id.localeCompare(b.rule.id));
  const rows=ordered.slice(0,query.limit).map(row=>line(row,analysis,review));
  const keys=new Set(relevant.flatMap(row=>row.evidence?[row.evidence.id]:[]));
  const anomalies=sequence(analysis,review).filter(row=>keys.has(row.after));
  const digestInput={
    event:analysis.source.event.id,
    signature:analysis.signature,
    approvals:digest(review),
    query,
    omitted:relevant.length-rows.length,
    anomalies,
    rows,
  };
  return {...digestInput,digest:digest(digestInput)};
}

export function finalizeBrief(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const row=obj(raw,'签字复盘');
  keys(row,['query','digest','author']);
  const draft=prepareBrief(analysis,review,plan,row.query);
  must(row.digest===draft.digest,'brief_changed','证据或编排变化，须重新预览');
  const material={draft,author:txt(row.author,'整理人',80)};
  return {...material,hash:digest(material)};
}

export function verifyBrief(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const row=obj(raw,'复盘文稿');
  const draft=obj(row.draft,'当时的复盘草稿');
  if(draft.signature!==analysis.signature || draft.approvals!==digest(review)){
    return {valid:false,reason:'version_changed'};
  }
  const rebuilt=finalizeBrief(analysis,review,plan,{query:draft.query,digest:draft.digest,author:row.author});
  const {hash,...value}=row;
  return {valid:rebuilt.hash===hash && digest(value)===hash,expected:rebuilt.hash};
}
