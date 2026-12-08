import type { ActiveFact, Analysis, Review } from '../types.js';
import { effective } from '../analysis/review.js';
import { normalize } from '../language/spans.js';
import { bucketId,bucketOf,byOrigin } from './buckets.js';

function ngrams(text:string){
  const words=[...normalize(text).replace(/[\p{P}\p{Z}]/gu,'')];
  const result=new Set<string>();
  for(let i=0;i<words.length-2;i++) result.add(words.slice(i,i+3).join(''));
  return result;
}

function similarity(a:Set<string>,b:Set<string>){
  if(!a.size || !b.size) return 0;
  let count=0;
  for(const word of a) if(b.has(word)) count++;
  return count/(a.size+b.size-count);
}

function duplicateCandidates(rows:ActiveFact[]){
  const results=[];
  const dict=new Map(rows.map(row=>[row.fact.id,ngrams(row.fact.clause.text)]));
  for(const [i,one] of rows.entries()){
    const scope=bucketOf(one);
    if(!scope) continue;
    for(const other of rows.slice(i+1)){
      if(one.fact.origin===other.fact.origin || one.mode!==other.mode) continue;
      const alternative=bucketOf(other);
      if(!alternative || bucketId(alternative)!==bucketId(scope)) continue;
      const score=similarity(dict.get(one.fact.id)!,dict.get(other.fact.id)!);
      if(score<.78) continue;
      results.push({pair:[one.fact.id,other.fact.id],origins:[one.fact.origin,other.fact.origin],
        scope,score,left:one.fact.clause,right:other.fact.clause});
    }
  }
  return results.sort((a,b)=>b.score-a.score || a.pair.join('/').localeCompare(b.pair.join('/')));
}

export function sources(analysis:Analysis,review:Review){
  const rows=effective(analysis,review).filter(row=>!row.excluded);
  const origin=byOrigin(rows).map(value=>({
    id:value.id,
    reports:[...new Set([...value.yes,...value.no,...value.other].map(row=>row.fact.report))].sort(),
    confirmations:value.yes.length,
    denials:value.no.length,
    undecided:value.other.length,
  }));
  return {signature:analysis.signature,origin,possibleCopies:duplicateCandidates(rows)};
}
