import type { Analysis, Review, Stage, Zone } from '../types.js';
import { array, id, keys, must, obj, pick, stages, unique } from '../input/validate.js';
import { coverage } from './coverage.js';

type Judgment=ReturnType<typeof coverage>['rows'][number];
interface ZoneNode {
  id:string;
  name:string;
  parent?:string;
  direct:Judgment[];
  children:ZoneNode[];
}

function hierarchy(zones:Zone[],rows:Judgment[]){
  const table=new Map(zones.map(zone=>[zone.id,{
    id:zone.id,
    name:zone.label,
    parent:zone.parent,
    direct:[],
    children:[],
  } as ZoneNode]));
  const roots:ZoneNode[]=[];
  for(const node of table.values()){
    const parent=node.parent?table.get(node.parent):undefined;
    if(parent) parent.children.push(node);
    else roots.push(node);
  }
  for(const row of rows){
    table.get(row.rule.zone)?.direct.push(row);
  }
  return {table,roots};
}

function statistics(rows:Judgment[]){
  const totals={needed:0,onTime:0,late:0,indeterminate:0,contradicted:0,disputed:0};
  for(const row of rows){
    totals.needed++;
    switch(row.outcome){
      case 'on-time': totals.onTime++; break;
      case 'late': totals.late++; break;
      case 'contradicted': totals.contradicted++; break;
      case 'disputed': totals.disputed++; break;
      default: totals.indeterminate++;
    }
  }
  return totals;
}

function walk(node:ZoneNode,selected:Set<Stage>):{rows:Judgment[]; summary:object}{
  const children=node.children.map(child=>walk(child,selected));
  const direct=node.direct.filter(row=>!selected.size || selected.has(row.rule.stage));
  const rows=[...direct,...children.flatMap(child=>child.rows)];
  const byStage=new Map<Stage,Judgment[]>();
  for(const row of rows){
    const list=byStage.get(row.rule.stage) ?? [];
    list.push(row);
    byStage.set(row.rule.stage,list);
  }
  const summary={
    id:node.id,
    name:node.name,
    direct:statistics(direct),
    total:statistics(rows),
    stages:[...byStage].map(([stage,rows])=>({stage,...statistics(rows)})),
    checks:direct.map(row=>({rule:row.rule.id,outcome:row.outcome,stage:row.rule.stage})),
    children:children.map(row=>row.summary),
  };
  return {rows,summary};
}

export function rollup(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const opts=obj(raw,'区域摘要参数');
  keys(opts,['root','stages']);
  const selection=opts.root===undefined?undefined:id(opts.root,'起始区域');
  const filter=opts.stages===undefined?[]:
    unique(array(opts.stages,'筛选阶段',1,4).map(item=>pick(item,stages,'阶段')),v=>v,'阶段');
  const source=coverage(analysis,review,plan);
  const tree=hierarchy(analysis.source.lexicon.zones,source.rows);
  must(!selection || tree.table.has(selection),'unknown_zone','摘要起始区域不存在');
  const roots=selection?[tree.table.get(selection)!]:tree.roots;
  const projected=roots.map(node=>walk(node,new Set(filter)));
  const selected=projected.flatMap(node=>node.rows);
  return {
    signature:analysis.signature,
    totals:statistics(selected),
    rows:projected.map(row=>row.summary),
  };
}
