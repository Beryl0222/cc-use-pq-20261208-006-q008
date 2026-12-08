import type { Analysis, Fact, Span } from '../types.js';
import { spanOk } from '../language/spans.js';

function inside(inner:Span,outer:Span){
  return inner.start>=outer.start && inner.end<=outer.end;
}

function check(body:string,fact:Fact){
  const issues=[];
  const cited=[fact.clause,fact.actionSpan,fact.cue,fact.time?.span,...fact.scope.map(row=>row.span)];
  for(const span of cited){
    if(span && !spanOk(body,span)) issues.push({kind:'broken_span', span});
  }
  if(!inside(fact.actionSpan,fact.clause)) issues.push({kind:'action_outside',span:fact.actionSpan});
  if(fact.time && (!inside(fact.time.span,fact.clause) || fact.time.min>fact.time.max)){
    issues.push({kind:'invalid_time',span:fact.time.span});
  }
  if(fact.cue && !inside(fact.cue,fact.clause)) issues.push({kind:'detached_cue',span:fact.cue});
  for(const scope of fact.scope){
    if(!scope.inherited && !inside(scope.span,fact.clause)){
      issues.push({kind:'detached_scope',span:scope.span});
    }
    if(scope.inherited && scope.span.end>fact.clause.start){
      issues.push({kind:'invalid_inheritance',span:scope.span});
    }
  }
  return issues;
}

export function audit(analysis:Analysis){
  const reports=new Map(analysis.source.reports.map(row=>[row.id,row]));
  const findings=[];
  const used=new Set<string>();
  for(const fact of analysis.facts){
    if(used.has(fact.id)) findings.push({fact:fact.id,kind:'duplicate_fact',report:fact.report});
    used.add(fact.id);
    const source=reports.get(fact.report);
    if(!source || source.observer!==fact.observer || source.origin!==fact.origin || source.role!==fact.role){
      findings.push({fact:fact.id,kind:'wrong_report',report:fact.report});
      continue;
    }
    findings.push(...check(source.text,fact).map(row=>({...row,fact:fact.id,report:fact.report})));
  }
  return {signature:analysis.signature,findings,valid:findings.length===0};
}
