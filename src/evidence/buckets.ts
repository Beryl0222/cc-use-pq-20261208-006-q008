import type { ActiveFact, Analysis, Bucket, Review, Stage } from '../types.js';
import { effective } from '../analysis/review.js';

export function bucketId(bucket:Bucket){
  return [bucket.zone,bucket.group,bucket.channel,bucket.stage].join('/');
}

export function bucketOf(active:ActiveFact):Bucket|undefined{
  if(active.excluded || !active.zone || !active.group || !active.channel) return undefined;
  return {zone:active.zone,group:active.group,channel:active.channel,stage:active.fact.action};
}

export function usable(row:ActiveFact){
  return row.fact.time && !row.fact.issues.includes('outside_window') &&
    !row.fact.issues.includes('after_report') && (row.mode==='denied'||row.mode==='confirmed');
}

export function byBucket(analysis:Analysis,review:Review){
  const book=new Map<string,{bucket:Bucket;rows:ActiveFact[]}>();
  for(const active of effective(analysis,review)){
    const bucket=bucketOf(active);
    if(!bucket) continue;
    const key=bucketId(bucket);
    const found=book.get(key) ?? {bucket,rows:[]};
    found.rows.push(active);
    book.set(key,found);
  }
  return book;
}

export interface Origin {
  id:string;
  yes:ActiveFact[];
  no:ActiveFact[];
  other:ActiveFact[];
}
export function byOrigin(rows:ActiveFact[]):Origin[]{
  const book=new Map<string,Origin>();
  for(const row of rows){
    const id=row.fact.origin;
    const source=book.get(id) ?? {id,yes:[],no:[],other:[]};
    const status=usable(row);
    if(status && row.mode==='confirmed') source.yes.push(row);
    else if(status && row.mode==='denied') source.no.push(row);
    else source.other.push(row);
    book.set(id,source);
  }
  return [...book.values()].sort((a,b)=>a.id.localeCompare(b.id));
}

function interval(rows:ActiveFact[]){
  const known=rows.flatMap(row=>row.fact.time?[row.fact.time]:[]);
  if(!known.length) return undefined;
  return {
    min:Math.max(...known.map(row=>row.min)),
    max:Math.min(...known.map(row=>row.max)),
  };
}

export function evidence(rows:ActiveFact[]){
  const groups=byOrigin(rows);
  const affirmative=groups.filter(row=>row.yes.length>0 && !row.no.length);
  const negative=groups.filter(row=>row.no.length>0 && !row.yes.length);
  const mixed=groups.filter(row=>row.no.length>0 && row.yes.length);
  const allPositive=affirmative.flatMap(row=>row.yes);
  const range=interval(allPositive);
  const temporalConflict=!!range && range.min>range.max;
  const state=mixed.length || affirmative.length && negative.length || temporalConflict?'disputed' :
    affirmative.length?'observed':negative.length?'denied':'unknown';
  return {
    state,
    affirmative:affirmative.map(row=>row.id),
    negative:negative.map(row=>row.id),
    mixed:mixed.map(row=>row.id),
    time:!temporalConflict?range:undefined,
    temporalConflict,
    sourceCoverage:groups.map(row=>({origin:row.id,affirmed:row.yes.map(x=>x.fact.id),
      denied:row.no.map(x=>x.fact.id),unconfirmed:row.other.map(x=>x.fact.id)})),
  } as const;
}

export function stagePosition(stage:Stage){
  return ['announced','received','acknowledged','assembled'].indexOf(stage);
}

export function timeline(analysis:Analysis,review:Review){
  return [...byBucket(analysis,review).values()].map(({bucket,rows})=>({
    bucket,
    id:bucketId(bucket),
    ...evidence(rows),
  })).sort((a,b)=>a.bucket.zone.localeCompare(b.bucket.zone) ||
    a.bucket.group.localeCompare(b.bucket.group) || a.bucket.channel.localeCompare(b.bucket.channel) ||
    stagePosition(a.bucket.stage)-stagePosition(b.bucket.stage));
}
