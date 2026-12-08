import type { Span } from '../types.js';
import { slice } from './spans.js';

export interface Clause extends Span {
  sentence:number;
  boundary:'sentence'|'continuation'|'contrast';
  question:boolean;
  quoted:boolean;
}

const closes=new Map([['“','”'],['「','」'],['『','』'],['（','）'],['(',')']]);
const delimiters=new Set(['，',',','；',';','。','？','?','！','!','\n']);
const sentenceStops=new Set(['；',';','。','？','?','！','!','\n']);
const contrasts=/^\s*(?:但是|但|不过|另一方面|反而|而是)/u;

export function divide(source:string):Clause[]{
  const rows:Clause[]=[];
  const stack:string[]=[];
  let from=0;
  let sentence=0;
  let quoted=false;
  const emit=(end:number,question:boolean)=>{
    const raw=source.slice(from,end);
    const clean=raw.trim();
    if(!clean) return;
    const start=from+raw.indexOf(clean);
    const prior=rows.at(-1);
    rows.push({...slice(source,start,start+clean.length),sentence,question,quoted,
      boundary:contrasts.test(clean)?'contrast':prior?.sentence===sentence?'continuation':'sentence'});
  };
  for(let i=0;i<source.length;i++){
    const char=source.charAt(i);
    if(stack.at(-1)===char){
      stack.pop();
      continue;
    }
    const close=closes.get(char);
    if(close){
      stack.push(close);
      if(char==='“' || char==='「' || char==='『') quoted=true;
      continue;
    }
    if(!delimiters.has(char) || stack.length) continue;
    emit(i,char==='?' || char==='？');
    if(sentenceStops.has(char)){
      if(char==='?' || char==='？'){
        for(let j=rows.length-1;j>=0;j--){
          const row=rows[j];
          if(!row || row.sentence!==sentence) break;
          row.question=true;
        }
      }
      sentence++;
    }
    from=i+1;
    quoted=false;
  }
  emit(source.length,false);
  return rows;
}
