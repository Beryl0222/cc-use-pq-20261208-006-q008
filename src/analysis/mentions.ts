import type { Analysis, Report } from '../types.js';
import { divide } from '../language/segments.js';
import { ScopeDirectory } from '../language/scopes.js';
import { actions } from '../language/actions.js';
import { keys, id, integer, obj, must } from '../input/validate.js';

function describe(report:Report,directory:ScopeDirectory,analysis:Analysis){
  const facts=analysis.facts.filter(fact=>fact.report===report.id);
  return divide(report.text).map(clause=>{
    const terms=directory.scan(clause).map(scope=>{
      const consumers=facts.filter(fact=>fact.scope.some(item=>item.type===scope.type &&
        item.span.start===scope.span.start && item.span.end===scope.span.end));
      return {...scope,usedBy:consumers.map(row=>row.id)};
    });
    const verbs=actions(clause).map(trigger=>{
      const fact=facts.find(row=>row.actionSpan.start===trigger.span.start);
      return {...trigger, fact:fact?.id,state:fact?.mode,recognized:!!fact};
    });
    return {clause,terms,verbs};
  });
}

export function mentions(analysis:Analysis,raw:unknown){
  const row=obj(raw,'文本诊断');
  keys(row,['report','offset','limit']);
  const reportId=id(row.report,'记录');
  const report=analysis.source.reports.find(row=>row.id===reportId);
  must(report,'unknown_report','记录不存在');
  const offset=row.offset===undefined?0:integer(row.offset,'起项',0,10000);
  const limit=row.limit===undefined?50:integer(row.limit,'页大小',1,300);
  const directory=new ScopeDirectory(analysis.source.lexicon);
  const rows=describe(report,directory,analysis);
  const unmapped=rows.reduce((n,part)=>n+part.terms.filter(row=>!row.usedBy.length).length,0);
  return {signature:analysis.signature,report:report.id,total:rows.length,unusedScope:unmapped,
    omittedActions:rows.reduce((n,part)=>n+part.verbs.filter(row=>!row.recognized).length,0),
    entries:rows.slice(offset,offset+limit),next:offset+limit<rows.length?offset+limit:undefined};
}
