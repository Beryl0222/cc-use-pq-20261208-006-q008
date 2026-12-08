import type { Event, TimeValue } from '../types.js';
import { slice } from './spans.js';
import type { Clause } from './segments.js';

const digits='零一二三四五六七八九';
const chinese='[零一二两三四五六七八九十百千]+';
const atom='(?:[0-9０-９]{1,5}|'+chinese+')';
const absolute=/([0-9０-９]{1,2})[:：]([0-9０-９]{2})(?:[:：]([0-9０-９]{2}))?/gu;
const relative=new RegExp('开始后\\s*(约|大约)?\\s*('+atom+')(?:\\s*(?:至|到|—|-)\\s*('+atom+'))?\\s*(分钟|秒)','gu');

function arabic(text:string):number|undefined{
  const input=text.normalize('NFKC');
  if(/^\d+$/u.test(input)) return Number(input);
  let sum=0;
  let value=0;
  for(const c of input){
    if(c==='十' || c==='百' || c==='千'){
      sum+=(value || 1)*(c==='十'?10:c==='百'?100:1000);
      value=0;
    }else{
      const d=c==='两'?2:digits.indexOf(c);
      if(d<0) return undefined;
      value=d;
    }
  }
  return sum+value;
}

export function times(clause:Clause,event:Event){
  const times:TimeValue[]=[];
  const invalid=[];
  for(const match of clause.text.matchAll(absolute)){
    const hh=arabic(match[1] ?? '');
    const mm=arabic(match[2] ?? '');
    const seconds=arabic(match[3] ?? '0');
    const from=match.index;
    const span=slice(clause.text,from,from+match[0].length);
    span.start+=clause.start;
    span.end+=clause.start;
    if(hh===undefined || mm===undefined || seconds===undefined || hh>=24 || mm>=60 || seconds>=60){
      invalid.push(span);
      continue;
    }
    const min=hh*3600+mm*60+seconds;
    times.push({min,max:match[3]?min:min+59,span,basis:'absolute'});
  }
  for(const match of clause.text.matchAll(relative)){
    const a=arabic(match[2] ?? '');
    const b=arabic(match[3] ?? match[2] ?? '');
    const local=match.index;
    const span={start:clause.start+local,end:clause.start+local+match[0].length,text:match[0]};
    if(a===undefined || b===undefined || b<a){
      invalid.push(span);
      continue;
    }
    const multiplier=match[4]==='分钟'?60:1;
    const margin=match[1]?Math.max(1,Math.round(multiplier/5)):0;
    const min=event.start+Math.max(0,a*multiplier-margin);
    const max=event.start+b*multiplier+margin;
    if(max>=86400){
      invalid.push(span);
      continue;
    }
    times.push({min,max,span,basis:match[3]?'range':margin?'around':'since-start'});
  }
  times.sort((a,b)=>a.span.start-b.span.start);
  return {times,invalid};
}

export function relevantTime(found:TimeValue[],at:number,floor:number,ceiling:number){
  const own=found.filter(row=>row.span.start>=floor && row.span.end<=ceiling);
  const prior=own.filter(row=>row.span.end<=at);
  return prior.at(-1) ?? (own.length===1?own[0]:undefined);
}
