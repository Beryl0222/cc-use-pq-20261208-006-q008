import type { CaseFile, Channel, Event, Group, Lexicon, Pattern, Report, Zone, Stage, Mode } from '../types.js';

export class Invalid extends Error {
  constructor(readonly code:string,message:string) {
    super(message);
  }
}

export function must(condition:unknown,code:string,message:string):asserts condition{
  if(!condition) throw new Invalid(code,message);
}

export function obj(value:unknown,label:string):Record<string,unknown>{
  must(value!==null && typeof value==='object' && !Array.isArray(value),'record',label+'应为对象');
  return value as Record<string,unknown>;
}

export function keys(row:Record<string,unknown>, allowed:string[]){
  const extra=Object.keys(row).find(name=>!allowed.includes(name));
  must(!extra,'field','未知字段 '+extra);
}

export function txt(value:unknown,label:string,max=200):string{
  must(typeof value==='string' && value.trim() && value.length<=max,'text',label+'缺失或过长');
  must(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value),'control',label+'含控制符');
  return value;
}

export function id(value:unknown,label:string):string{
  const mark=txt(value,label,100);
  must(/^[a-z0-9][a-z0-9-]*$/u.test(mark),'id',label+'编号不合法');
  return mark;
}

export function array(value:unknown,label:string,min=0,max=5000):unknown[]{
  must(Array.isArray(value) && value.length>=min && value.length<=max,'array',label+'数量不合法');
  return value;
}

export function integer(value:unknown,label:string,min:number,max:number):number{
  must(typeof value==='number' && Number.isSafeInteger(value) && value>=min && value<=max,
     'integer',label+'超出整数范围');
  return value;
}

export function pick<const T extends readonly string[]>(value:unknown, options:T,label:string):T[number]{
  must(typeof value==='string' && options.some(x=>x===value),'option',label+'值不可识别');
  return value as T[number];
}

export function unique<T>(rows:T[], fn:(row:T)=>string,label:string):T[]{
  const used=new Set<string>();
  for(const row of rows){
    const name=fn(row);
    must(!used.has(name),'duplicate',label+'重复 '+name);
    used.add(name);
  }
  return rows;
}

export const stages=['announced','received','acknowledged','assembled'] as const satisfies readonly Stage[];
export const modes=['confirmed','denied','uncertain','planned','question'] as const satisfies readonly Mode[];

function named(row:Record<string,unknown>):Pattern{
  const aliases=unique(array(row.aliases,'别名',1,30).map(x=>txt(x,'别名',40)),x=>x,'别名');
  return {
    id:id(row.id,'目录编号'),
    label:txt(row.label,'目录显示名',60),
    aliases,
  };
}

function zone(raw:unknown):Zone{
  const row=obj(raw,'区域');
  keys(row,['id','label','aliases','parent']);
  return {
    ...named(row),
    parent:row.parent===undefined?undefined:id(row.parent,'上级区域'),
  };
}

function group(raw:unknown):Group{
  const row=obj(raw,'人群');
  keys(row,['id','label','aliases','home']);
  return {
    ...named(row),
    home:row.home===undefined?undefined:id(row.home,'常驻区域'),
  };
}

function channel(raw:unknown):Channel{
  const row=obj(raw,'渠道');
  keys(row,['id','label','aliases','medium']);
  return {
    ...named(row),
    medium:pick(row.medium,['app','speaker','relay','other'],'介质'),
  };
}

function checkTree(zones:Zone[], groups:Group[]){
  const table=new Map(zones.map(z=>[z.id,z]));
  for(const z of zones){
    const seen=new Set([z.id]);
    let parent=z.parent;
    while(parent){
      must(!seen.has(parent),'zone_cycle','区域上级形成循环');
      seen.add(parent);
      const item=table.get(parent);
      must(item,'zone_parent','上级区域不存在');
      parent=item.parent;
    }
  }
  for(const g of groups){
    must(!g.home || table.has(g.home),'group_home','常驻区域不存在');
  }
}

export function lexicon(raw:unknown):Lexicon{
  const row=obj(raw,'目录');
  keys(row,['revision','zones','groups','channels']);
  const zones=unique(array(row.zones,'区域',1,200).map(zone),x=>x.id,'区域');
  const groups=unique(array(row.groups,'人群',1,200).map(group),x=>x.id,'人群');
  const channels=unique(array(row.channels,'渠道',1,60).map(channel),x=>x.id,'渠道');
  checkTree(zones,groups);
  return {revision:id(row.revision,'目录版次'),zones,groups,channels};
}

function event(raw:unknown):Event{
  const row=obj(raw,'场次');
  keys(row,['id','start','duration','stages']);
  const start=integer(row.start,'起始秒',0,86399);
  const duration=integer(row.duration,'演练长度',1,21600);
  must(start+duration<86400,'cross_day','演练须在同日结束');
  return {
    id:id(row.id,'场次号'),
    start,
    duration,
    stages:unique(array(row.stages,'开展阶段',1,4).map(x=>pick(x,stages,'阶段')),x=>x,'阶段'),
  };
}

function report(raw:unknown):Report{
  const row=obj(raw,'记录');
  keys(row,['id','observer','role','origin','recorded','text']);
  return {
    id:id(row.id,'记录号'),
    observer:txt(row.observer,'记录人',50),
    role:pick(row.role,['controller','observer','participant'],'记录人角色'),
    origin:id(row.origin,'直接证据来源'),
    recorded:integer(row.recorded,'记录秒',0,86399),
    text:txt(row.text,'原文',10000),
  };
}

export function parseCase(raw:unknown):CaseFile{
  const row=obj(raw,'复盘卷');
  keys(row,['event','lexicon','reports']);
  return {
    event:event(row.event),
    lexicon:lexicon(row.lexicon),
    reports:unique(array(row.reports,'记录',1,1500).map(report),x=>x.id,'记录编号'),
  };
}
