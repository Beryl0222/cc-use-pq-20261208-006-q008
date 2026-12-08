import type { Analysis, Review } from '../types.js';
import { locate, longest, normalize } from '../language/spans.js';
import { id, keys, must, obj, txt } from '../input/validate.js';
import { coverage, expectations } from '../evidence/coverage.js';
import { cite } from '../evidence/citations.js';

const questionStages={
  announced:['发出','发送','播发','广播了'],
  received:['收到','看到提醒','听到','弹窗到了'],
  acknowledged:['确认','回执','签到','签收'],
  assembled:['集结','清点','到齐','集合'],
} as const;
const wordsByStage=new Map<string,string>(Object.entries(questionStages).flatMap(([stage,words])=>
  words.map(word=>[word,stage])));
const requests=new Map([
  ['按时','deadline'],['超时','deadline'],['来得及','deadline'],
  ['谁','source'],['哪份','source'],['什么依据','source'],
  ['多久','time'],['时点','time'],['什么时候','time'],
  ['有没有','status'],['是否','status'],['吗','status'],
]);

function explicit(value:unknown,label:string){
  return value===undefined?undefined:id(value,label);
}

function qScope(question:string,analysis:Analysis){
  const {lexicon}=analysis.source;
  const entries=[['zone',lexicon.zones],['group',lexicon.groups],['channel',lexicon.channels]] as const;
  return Object.fromEntries(entries.map(([field,rows])=>{
    const labels=new Map<string,Set<string>>();
    for(const row of rows){
      for(const name of [row.label,...row.aliases]){
        const alias=normalize(name);
        if(!alias) continue;
        const supported=labels.get(alias) ?? new Set();
        supported.add(row.id);
        labels.set(alias,supported);
      }
    }
    const anchors=longest(locate(question,labels.keys()));
    const choices=[...new Set(anchors.flatMap(row=>[...labels.get(row.normalized) ?? []]))];
    return [field,{anchors,choices}];
  })) as Record<'zone'|'group'|'channel',{anchors:Array<ReturnType<typeof locate>[number]>;choices:string[]}>;
}

export function answer(analysis:Analysis,review:Review,plan:unknown,raw:unknown){
  const input=obj(raw,'复盘提问');
  keys(input,['question','zone','group','channel','expectation']);
  const question=txt(input.question,'问题',250);
  const scopes=qScope(question,analysis);
  const mode=longest(locate(question,requests.keys())).map(row=>requests.get(row.normalized));
  const action=longest(locate(question,wordsByStage.keys())).map(row=>wordsByStage.get(row.normalized));
  const type=[...new Set(mode)].filter(value=>value!=='status');
  const selection=explicit(input.expectation,'观察点');
  const rules=expectations(analysis,plan);
  const fields=['zone','group','channel'] as const;
  const filters=fields.map(field=>({field,selected:explicit(input[field],field),...scopes[field]}));
  for(const value of filters){
    if(value.selected && value.choices.length){
      must(value.choices.includes(value.selected),'query_conflict','指定范围和问句证据冲突');
    }
  }
  const hits=rules.filter(rule=>{
    if(selection && selection!==rule.id) return false;
    if(action.length && !action.includes(rule.stage)) return false;
    return filters.every(item=>item.selected?item.selected===rule[item.field]:
       !item.choices.length || item.choices.includes(rule[item.field]));
  });
  const common={question,intents:type.length?type:['status'],anchors:scopes,candidates:hits.map(row=>row.id)};
  if(!hits.length) return {...common,status:'not_found'};
  if(hits.length>1) return {...common,status:'ambiguous'};
  const only=hits[0]!;
  const target=coverage(analysis,review,plan).rows.find(row=>row.rule.id===only.id)!;
  const citations=target.evidence?.sourceCoverage.flatMap(origin=>
    [origin.affirmed[0],origin.denied[0]].filter((value):value is string=>value!==undefined)
      .map(id=>cite(analysis,review,id))) ?? [];
  return {...common,status:target.outcome,expected:only,
    time:target.evidence?.state==='observed'?target.evidence.time:undefined,
    citations,remainingOrigins:target.shortOrigins};
}
