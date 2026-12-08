import type { CaseFile, Fact, Report } from '../src/types.js';

export function sample(reports?:Report[]):CaseFile{
  return {
    event:{
      id:'training',
      start:36000,
      duration:900,
      stages:['announced','received','acknowledged','assembled'],
    },
    lexicon:{
      revision:'test-lexicon',
      zones:[
        {id:'campus',label:'东校',aliases:['东校园']},
        {id:'wing-a',label:'甲侧',aliases:['一翼','侧楼'],parent:'campus'},
        {id:'wing-b',label:'乙侧',aliases:['二翼','侧楼'],parent:'campus'},
        {id:'other',label:'西校',aliases:['西校园']},
      ],
      groups:[
        {id:'grade-a',label:'一组',aliases:['甲组'],home:'wing-a'},
        {id:'grade-b',label:'二组',aliases:['乙组'],home:'wing-b'},
        {id:'grade-c',label:'实习组',aliases:['见习组']},
      ],
      channels:[
        {id:'phone',label:'演练端',aliases:['终端','APP'],medium:'app'},
        {id:'wall',label:'室内广播',aliases:['校内扬声器'],medium:'speaker'},
      ],
    },
    reports:reports ?? [
      log('发令','desk','甲侧一组演练端开始后十秒发出通知。'),
      log('观察','sensor','甲侧一组演练端开始后二十秒收到提醒。'),
      log('转录','sensor','一翼甲组终端开始后二十秒收到通知。'),
      log('复核','field','甲侧一组演练端开始后十八至二十二秒收到通知。'),
    ],
  };
}

const names=new Map([['发令','launch'],['观察','watch'],['转录','copy'],['复核','check']]);
export function log(id:string,origin:string,text:string,recorded=36800):Report{
  return {
    id:names.get(id) ?? id,
    origin,
    observer:id,
    role:origin==='desk'?'controller':'observer',
    recorded,
    text,
  };
}

export function reviewRow(fact:Fact,field:string,value:string, key='decision'){
  return {
    id:key,
    fact:fact.id,
    field,
    value,
    author:'合成案例复盘员',
    rationale:'根据演练记录的明确出处核对',
    span:fact.actionSpan,
  };
}

export function plan(stage='received',extra:Record<string,unknown>={}){
  return {id:stage+'-test',zone:'wing-a',group:'grade-a',channel:'phone',stage,
    by:36025,minOrigins:2,...extra};
}
