import type { Lexicon, ScopeValue, Span } from '../types.js';
import { locate, longest, normalize } from './spans.js';
import type { Clause } from './segments.js';

type Kind=ScopeValue['type'];

export class ScopeDirectory {
  private readonly patterns=new Map<string,Map<Kind,Set<string>>>();
  private readonly zones:Map<string,string|undefined>;
  private readonly homes:Map<string,string|undefined>;

  constructor(readonly lexicon:Lexicon){
    this.zones=new Map(lexicon.zones.map(row=>[row.id,row.parent]));
    this.homes=new Map(lexicon.groups.map(row=>[row.id,row.home]));
    const sets=[['zone',lexicon.zones],['group',lexicon.groups],['channel',lexicon.channels]] as const;
    for(const [name, rows] of sets){
      for(const row of rows){
        for(const alias of new Set([row.label,...row.aliases].map(normalize))){
          if(!alias) continue;
          const kinds=this.patterns.get(alias) ?? new Map();
          const ids=kinds.get(name) ?? new Set<string>();
          ids.add(row.id);
          kinds.set(name,ids);
          this.patterns.set(alias,kinds);
        }
      }
    }
  }

  scan(clause:Clause):ScopeValue[]{
    const located=longest(locate(clause.text,this.patterns.keys(),clause.start));
    return located.flatMap(({normalized,...span})=>{
      const relevant=this.patterns.get(normalized);
      if(!relevant) return [];
      return [...relevant].map(([type,ids])=>({type,span,inherited:false,candidates:[...ids].sort()}));
    });
  }

  contains(outer:string,inner:string):boolean{
    let current:string|undefined=inner;
    while(current){
      if(current===outer) return true;
      current=this.zones.get(current);
    }
    return false;
  }

  narrow(scopes:ScopeValue[]):ScopeValue[]{
    const group=scopes.find(row=>row.type==='group' && row.candidates.length===1)?.candidates[0];
    const hint=group && this.homes.get(group);
    if(!hint) return scopes;
    return scopes.map(scope=>{
      if(scope.type!=='zone' || scope.candidates.length<2) return scope;
      const likely=scope.candidates.filter(zone=>this.contains(zone,hint) || this.contains(hint,zone));
      return likely.length===1?{...scope,candidates:likely}:scope;
    });
  }
}

function distance(anchor:Span,value:ScopeValue){
  return Math.max(0,anchor.start-value.span.end,value.span.start-anchor.end);
}

export function scopeAt(anchor:Span, here:ScopeValue[], prior:ScopeValue[], allowCarry:boolean):ScopeValue[]{
  const chosen:ScopeValue[]=[];
  for(const type of ['zone','group','channel'] as const){
    const exact=here.filter(row=>row.type===type)
      .sort((a,b)=>distance(anchor,a)-distance(anchor,b) || a.span.start-b.span.start);
    if(exact.length){
      const first=exact[0]!;
      const tied=exact.filter(row=>distance(anchor,row)===distance(anchor,first));
      chosen.push({...first,candidates:[...new Set(tied.flatMap(row=>row.candidates))].sort()});
    }else if(allowCarry){
      const previous=prior.find(row=>row.type===type);
      if(previous) chosen.push({...previous,inherited:true});
    }
  }
  return chosen;
}
