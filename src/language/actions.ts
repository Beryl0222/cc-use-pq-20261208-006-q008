import type { Mode, Span, Stage } from '../types.js';
import { locate, longest, normalize } from './spans.js';
import type { Clause } from './segments.js';

const stages:Record<Stage,string[]>={
  announced:['发出通知','发送预警','播发演练提示','已广播','发出提醒'],
  received:['收到提醒','收到提示','看到弹窗','听到广播','收到通知','看到了提示','听见提示'],
  acknowledged:['完成签到','确认回执','回传确认','回复收到','签收通知'],
  assembled:['完成集结','到达集合点','完成清点','人员到齐','已集合'],
};
const byPattern=new Map(Object.entries(stages).flatMap(([stage,forms])=>forms.map(form=>[form,stage as Stage])));
const markers:Record<Exclude<Mode,'confirmed'|'question'>,string[]>={
  denied:['没有','并未','未能','未曾','没','并没有','尚未'],
  uncertain:['不确定','记不清','据说','疑似','可能','听说','大概','好像'],
  planned:['计划','预计','将于','拟于','打算','预定','拟','约定'],
};
const byCue=new Map(Object.entries(markers).flatMap(([mode,forms])=>forms.map(form=>[form,mode as Mode])));

export function actions(clause:Clause){
  return longest(locate(clause.text,byPattern.keys(),clause.start))
    .map(({normalized,...span})=>({span,stage:byPattern.get(normalized)!}));
}

export function modeOf(clause:Clause, occurrence:Span, previousEnd:number):{mode:Mode;cue?:Span}{
  if(clause.question || /(?:吗|是否|有没有)[^。！？]*$/u.test(clause.text)){
    return {mode:'question'};
  }
  const prefix=clause.text.slice(0,occurrence.start-clause.start);
  const candidates=longest(locate(prefix,byCue.keys(),clause.start))
    .filter(cue=>cue.start>=previousEnd && occurrence.start-cue.end<=18)
    .filter(cue=>!/然后|随后|接着|但|然而|却/u.test(normalize(prefix.slice(cue.end-clause.start))));
  const last=candidates.at(-1);
  if(last){
    const {normalized,...cue}=last;
    return {mode:byCue.get(normalized)!,cue};
  }
  if(clause.quoted && /(?:转述|转发内容|记录写道|他说|她说)/u.test(prefix)){
    return {mode:'uncertain'};
  }
  return {mode:'confirmed'};
}
