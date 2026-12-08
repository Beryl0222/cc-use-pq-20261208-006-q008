import type { Analysis, CaseFile, Fact, Report, ScopeValue } from '../types.js';
import { digest } from '../input/file.js';
import { parseCase } from '../input/validate.js';
import { divide } from '../language/segments.js';
import { actions, modeOf } from '../language/actions.js';
import { ScopeDirectory, scopeAt } from '../language/scopes.js';
import { relevantTime, times } from '../language/time.js';

const edition='drill-1';

function extractReport(source:CaseFile,report:Report,directory:ScopeDirectory){
  const facts:Fact[]=[];
  const warnings:Analysis['warnings']=[];
  let prior:ScopeValue[]=[];
  let lastSentence=-1;
  for(const clause of divide(report.text)){
    const scanned=directory.scan(clause);
    const allowCarry=lastSentence===clause.sentence && clause.boundary==='continuation' && !clause.quoted;
    const previous=allowCarry?prior:[];
    prior=scopeAt(clause,scanned,previous,allowCarry);
    lastSentence=clause.sentence;
    const triggers=actions(clause);
    const timing=times(clause,source.event);
    for(const span of timing.invalid) warnings.push({report:report.id,code:'invalid_time',span});
    for(const [sequence,trigger] of triggers.entries()){
      if(!source.event.stages.includes(trigger.stage)){
        warnings.push({report:report.id,code:'outside_protocol',span:trigger.span});
        continue;
      }
      const previousEnd=triggers[sequence-1]?.span.end ?? clause.start;
      const nextStart=triggers[sequence+1]?.span.start ?? clause.end;
      const local=scanned.filter(row=>row.span.end>=previousEnd && row.span.start<nextStart);
      const scope=directory.narrow(scopeAt(trigger.span,local,previous,allowCarry));
      const time=relevantTime(timing.times,trigger.span.start,previousEnd,nextStart);
      const {mode,cue}=modeOf(clause,trigger.span,previousEnd);
      const issues=[];
      for(const kind of ['zone','group','channel'] as const){
        const value=scope.find(item=>item.type===kind);
        if(!value) issues.push('missing_'+kind);
        else if(value.candidates.length!==1) issues.push('ambiguous_'+kind);
      }
      if(!time) issues.push('no_time');
      if(time && (time.min<source.event.start || time.max>source.event.start+source.event.duration)){
        issues.push('outside_window');
      }
      if(time && time.min>report.recorded) issues.push('after_report');
      const {question,boundary,quoted,sentence,...excerpt}=clause;
      facts.push({
        id:report.id+'-'+trigger.span.start+'-'+trigger.stage,
        report:report.id,
        origin:report.origin,
        observer:report.observer,
        role:report.role,
        action:trigger.stage,
        actionSpan:trigger.span,
        clause:excerpt,
        mode,
        cue,
        scope,
        time,
        issues,
      });
    }
  }
  return {facts,warnings};
}

export function analyze(raw:unknown):Analysis{
  const source=parseCase(raw);
  const directory=new ScopeDirectory(source.lexicon);
  const parts=source.reports.map(report=>extractReport(source,report,directory));
  return {
    source,
    signature:digest({edition,source}),
    facts:parts.flatMap(row=>row.facts),
    warnings:parts.flatMap(row=>row.warnings),
  };
}
