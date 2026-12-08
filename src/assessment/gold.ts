import type { Analysis, Mode, Span, Stage } from '../types.js';
import { array, id, integer, keys, modes, must, obj, pick, stages, unique } from '../input/validate.js';
import { spanOk } from '../language/spans.js';

export interface Label {
  id:string;
  report:string;
  action:Stage;
  mode?:Mode;
  anchor:Span;
  zone?:string;
  group?:string;
  channel?:string;
  time?:{min:number;max:number};
  ignored:boolean;
}

function readSpan(raw:unknown,source:string):Span{
  const row=obj(raw,'原文定位');
  keys(row,['start','end','text']);
  const start=integer(row.start,'起点',0,source.length);
  const end=integer(row.end,'终点',start+1,source.length);
  const text=source.slice(start,end);
  const value={start,end,text};
  must(row.text===text && spanOk(source,value),'invalid_gold_span','人工定位与原始文本不一致');
  return value;
}

function oneLabel(raw:unknown,analysis:Analysis):Label{
  const row=obj(raw,'人工标注');
  keys(row,['id','report','action','mode','anchor','zone','group','channel','time','ignored']);
  const report=id(row.report,'报告');
  const found=analysis.source.reports.find(item=>item.id===report);
  must(found,'gold_report','人工标注的报告不存在');
  const scope=(name:'zone'|'group'|'channel')=>{
    if(row[name]===undefined) return undefined;
    const value=id(row[name],name);
    const table={zone:analysis.source.lexicon.zones,group:analysis.source.lexicon.groups,
      channel:analysis.source.lexicon.channels};
    must(table[name].some(item=>item.id===value),'gold_scope','人工标注范围不存在');
    return value;
  };
  let time:Label['time'];
  if(row.time!==undefined){
    const bounds=obj(row.time,'人工时间');
    keys(bounds,['min','max']);
    const min=integer(bounds.min,'最早时点',0,86399);
    time={min,max:integer(bounds.max,'最晚时点',min,86399)};
  }
  must(row.ignored===undefined||typeof row.ignored==='boolean','gold_ignore','忽略状态须为布尔值');
  const value={
    id:id(row.id,'标注编号'),
    report,
    action:pick(row.action,stages,'阶段'),
    mode:row.mode===undefined?undefined:pick(row.mode,modes,'语气'),
    anchor:readSpan(row.anchor,found.text),
    zone:scope('zone'),
    group:scope('group'),
    channel:scope('channel'),
    time,
    ignored:row.ignored===true,
  };
  must(!value.ignored || !(value.mode || value.zone || value.group || value.channel || value.time),
    'gold_ignore_values','忽略项不能填写期望属性');
  return value;
}

export function labels(raw:unknown,analysis:Analysis){
  const row=obj(raw,'标注集');
  keys(row,['signature','items']);
  must(row.signature===analysis.signature,'stale_gold','标注绑定的不是当前原材料');
  const items=unique(array(row.items,'标注',1,10000).map(item=>oneLabel(item,analysis)),item=>item.id,'标注编号');
  return unique(items,item=>[item.report,item.anchor.start,item.anchor.end,item.action].join('/'),'标注范围');
}
