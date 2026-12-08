import assert from 'node:assert/strict';
import { analyze } from './analysis/extract.js';
import { parseReview } from './analysis/review.js';
import { audit } from './evidence/verify.js';
import { coverage } from './evidence/coverage.js';
import { answer } from './briefing/answers.js';
import { delayReport } from './evidence/latency.js';
import { prepareBrief, finalizeBrief, verifyBrief } from './briefing/brief.js';

export function demo(){
  const data=analyze({
    event:{id:'demo-drill',start:36000,duration:900,stages:['announced','received','acknowledged','assembled']},
    lexicon:{
      revision:'campus-1',
      zones:[{id:'east',label:'东院',aliases:['东区']},{id:'west',label:'西院',aliases:['西区']}],
      groups:[{id:'class',label:'二班',aliases:['二组']},{id:'staff',label:'值守组',aliases:['值守员']}],
      channels:[{id:'app',label:'演练终端',aliases:['演练端'],medium:'app'}],
    },
    reports:[
      {id:'log',observer:'演练指挥台',role:'controller',origin:'desk',recorded:36600,
        text:'东院二班演练终端开始后十秒发出通知。东院二班演练终端开始后三十秒收到提醒。东院二班演练终端开始后两分钟完成签到。'},
      {id:'field',observer:'现场核查员',role:'observer',origin:'east-log',recorded:36600,
        text:'东区二组演练端开始后二十五至三十五秒收到通知。东院二班演练终端开始后约五分钟完成集结。'},
      {id:'copy',observer:'记录归档岗',role:'observer',origin:'desk',recorded:36620,
        text:'东院二班演练终端开始后三十秒收到提醒。'},
      {id:'other',observer:'观察岗',role:'observer',origin:'west-log',recorded:36600,
        text:'西院值守组演练端开始后三十秒并未收到提醒。'},
    ],
  });
  const review=parseReview(data,undefined);
  const plan=[
    {id:'east-receive',zone:'east',group:'class',channel:'app',stage:'received',by:36040,minOrigins:2},
    {id:'east-assembly',zone:'east',group:'class',channel:'app',stage:'assembled',by:36300,minOrigins:1},
    {id:'west-receive',zone:'west',group:'staff',channel:'app',stage:'received',by:36030,minOrigins:1},
  ];
  assert(audit(data).valid);
  const inspected=coverage(data,review,plan);
  assert.deepEqual(inspected.rows.map(row=>row.outcome),['on-time','boundary','contradicted']);
  assert.deepEqual(inspected.rows[0]?.evidence?.affirmative,['desk','east-log']);
  const replies=answer(data,review,plan,{question:'东院二班演练终端按时收到提醒了吗？'});
  assert.equal(replies.status,'on-time');
  const delay=delayReport(data,review,{from:'announced',to:'received',zone:'east'});
  assert.equal(delay.rows[0]?.estimate.kind,'bounded');
  const query={title:'两处演练复盘',zone:'east',limit:10};
  const draft=prepareBrief(data,review,plan,query);
  const signed=finalizeBrief(data,review,plan,{query,digest:draft.digest,author:'合成案例复盘员'});
  assert(verifyBrief(data,review,plan,signed).valid);
  return {event:data.source.event.id,states:inspected.totals,delay:delay.limits,verified:signed.hash};
}
