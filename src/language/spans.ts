import type { Span } from '../types.js';

export interface Unit {
  content:string;
  from:number;
  to:number;
}
const segments=new Intl.Segmenter('zh',{granularity:'grapheme'});

export function slice(source:string,start:number,end:number):Span{
  return {start,end,text:source.slice(start,end)};
}

export function normalize(text:string){
  return text.normalize('NFKC').toLowerCase().replace(/\p{White_Space}+/gu,' ').trim();
}

export function units(text:string, offset=0):Unit[]{
  const out:Unit[]=[];
  for(const part of segments.segment(text)){
    const from=offset+part.index;
    const to=from+part.segment.length;
    for(const point of part.segment.normalize('NFKC').toLowerCase()){
      if(/\s/u.test(point)){
        const last=out.at(-1);
        if(last?.content===' '){
          last.to=to;
          continue;
        }
        out.push({content:' ',from,to});
      }else{
        out.push({content:point,from,to});
      }
    }
  }
  return out;
}

export function locate(text:string, patterns:Iterable<string>, offset=0){
  const table=new Set([...patterns].map(normalize).filter(Boolean));
  const lengths=[...new Set([...table].map(item=>[...item].length))].sort((a,b)=>b-a);
  const projected=units(text,offset);
  const result:Array<Span & {normalized:string}>=[];
  for(let i=0;i<projected.length;i++){
    const start=projected[i];
    if(!start || projected[i-1]?.from===start.from) continue;
    for(const width of lengths){
      const end=projected[i+width-1];
      if(!end || projected[i+width]?.to===end.to) continue;
      const word=projected.slice(i,i+width).map(row=>row.content).join('');
      if(!table.has(word)) continue;
      if(/^[a-z0-9]/u.test(word) && /[a-z0-9]/u.test(projected[i-1]?.content ?? '')) continue;
      if(/[a-z0-9]$/u.test(word) && /[a-z0-9]/u.test(projected[i+width]?.content ?? '')) continue;
      result.push({start:start.from,end:end.to,text:text.slice(start.from-offset,end.to-offset),normalized:word});
    }
  }
  return result;
}

export function longest<T extends Span>(items:T[]){
  const ordered=[...items].sort((a,b)=>a.start-b.start || b.end-a.end);
  const out:T[]=[];
  for(const value of ordered){
    const last=out.at(-1);
    if(last && last.end>value.start) continue;
    out.push(value);
  }
  return out;
}

export function spanOk(text:string,span:Span){
  return Number.isSafeInteger(span.start) && Number.isSafeInteger(span.end) &&
     span.start>=0 && span.end<=text.length && span.start<span.end &&
     !/[\udc00-\udfff]/u.test(text.charAt(span.start)) &&
     !/[\udc00-\udfff]/u.test(text.charAt(span.end)) &&
     text.slice(span.start,span.end)===span.text;
}
