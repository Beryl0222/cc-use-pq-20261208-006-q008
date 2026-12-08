import type { Analysis, Lexicon } from '../types.js';
import { normalize } from '../language/spans.js';

type Role='zone'|'group'|'channel';
interface Entry {
  role:Role;
  members:Set<string>;
  variants:Set<string>;
  anchors:number;
  ambiguous:number;
  carried:number;
}

function index(lexicon:Lexicon){
  const labels=new Map<string,Map<Role,Entry>>();
  const items=[['zone',lexicon.zones],['group',lexicon.groups],['channel',lexicon.channels]] as const;
  for(const [role,rows] of items){
    for(const record of rows){
      for(const alias of [record.label,...record.aliases]){
        const text=normalize(alias);
        if(!text) continue;
        const group=labels.get(text) ?? new Map();
        const item=group.get(role) ?? {role,members:new Set<string>(),variants:new Set<string>(),
          anchors:0,ambiguous:0,carried:0};
        item.members.add(record.id);
        item.variants.add(alias);
        group.set(role,item);
        labels.set(text,group);
      }
    }
  }
  return labels;
}

export function dictionaryReport(analysis:Analysis){
  const lookup=index(analysis.source.lexicon);
  for(const fact of analysis.facts){
    for(const scope of fact.scope){
      const slot=lookup.get(normalize(scope.span.text))?.get(scope.type);
      if(!slot) continue;
      if(scope.inherited) slot.carried++;
      else slot.anchors++;
      if(scope.candidates.length>1) slot.ambiguous++;
    }
  }
  const records=[...lookup].map(([text,group])=>({
    text,
    crossType:group.size>1,
    entries:[...group.values()].map(row=>({...row,members:[...row.members].sort(),variants:[...row.variants].sort()})),
  }));
  records.sort((a,b)=>{
    const sum=(row:typeof a)=>row.entries.reduce((total,entry)=>total+entry.ambiguous,0);
    return sum(b)-sum(a)||a.text.localeCompare(b.text,'zh');
  });
  return {signature:analysis.signature,revision:analysis.source.lexicon.revision,
    colliding:records.filter(row=>row.crossType || row.entries.some(entry=>entry.members.length>1)).length,records};
}
