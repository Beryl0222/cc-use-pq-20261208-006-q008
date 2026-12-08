import type { Analysis, Bucket, Review, Span } from '../types.js';
import { effective } from '../analysis/review.js';
import { array, id, integer, keys, modes, obj, pick, stages, txt, unique } from '../input/validate.js';
import { locate, normalize, slice, spanOk } from '../language/spans.js';
import { bucketOf, usable } from './buckets.js';
import { ScopeDirectory } from '../language/scopes.js';

function lookup(raw:unknown){
  const row=obj(raw,'查询');
  keys(row,['phrase','zone','group','channel','stages','modes','includeChildren','includeUnusable','limit']);
  const filters=(name:string)=>row[name]===undefined?undefined:id(row[name],name);
  const mode=row.modes===undefined?['confirmed']:
    unique(array(row.modes,'语气',1,5).map(r=>pick(r,modes,'语气')),x=>x,'语气');
  const wanted=row.stages===undefined?[]:unique(array(row.stages,'阶段',1,4)
    .map(r=>pick(r,stages,'阶段')),x=>x,'阶段');
  return {
    phrase:row.phrase===undefined?undefined:txt(row.phrase,'引用词组',100),
    scope:{zone:filters('zone'),group:filters('group'),channel:filters('channel')},
    mode,wanted,
    includeChildren:row.includeChildren===true,
    includeUnusable:row.includeUnusable===true,
    limit:row.limit===undefined?50:integer(row.limit,'条数',1,200),
  };
}

function inScope(query:ReturnType<typeof lookup>,bucket:Partial<Bucket>,directory:ScopeDirectory){
  const {zone,group,channel}=query.scope;
  if(group && group!==bucket.group || channel && channel!==bucket.channel) return false;
  if(zone && zone!==bucket.zone){
    if(!bucket.zone || !query.includeChildren || !directory.contains(zone,bucket.zone)) return false;
  }
  return true;
}

function clipped(text:string,range:Span){
  const count=20;
  let start=Math.max(0,range.start-count);
  let end=Math.min(text.length,range.end+count);
  if(/[\udc00-\udfff]/u.test(text.charAt(start))) start--;
  if(/[\udc00-\udfff]/u.test(text.charAt(end))) end++;
  return slice(text,start,end);
}

export function find(analysis:Analysis,review:Review,raw:unknown){
  const query=lookup(raw);
  const directory=new ScopeDirectory(analysis.source.lexicon);
  const docs=new Map(analysis.source.reports.map(row=>[row.id,row.text]));
  const hits=[];
  for(const active of effective(analysis,review)){
    if(active.excluded || !query.mode.includes(active.mode)) continue;
    const fact=active.fact;
    const scope=bucketOf(active);
    if(!query.includeUnusable && (!scope || !usable(active))) continue;
    if(!inScope(query,scope ?? {},directory)) continue;
    if(query.wanted.length && !query.wanted.includes(fact.action)) continue;
    const marks=query.phrase?locate(fact.clause.text,[query.phrase],fact.clause.start):[];
    if(query.phrase && (!normalize(query.phrase) || !marks.length)) continue;
    const original=docs.get(fact.report);
    if(!original || !spanOk(original,fact.actionSpan) || !spanOk(original,fact.clause)) continue;
    hits.push({active, marks, original:clipped(original,fact.clause)});
  }
  hits.sort((a,b)=>(a.active.fact.time?.min ?? Infinity)-(b.active.fact.time?.min ?? Infinity)
    || a.active.fact.id.localeCompare(b.active.fact.id));
  return {signature:analysis.signature,total:hits.length,hits:hits.slice(0,query.limit)};
}
