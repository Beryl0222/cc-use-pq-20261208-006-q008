import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, openSync, closeSync, fsyncSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { Invalid } from './validate.js';

export function canonical(value:unknown):string {
  if(Array.isArray(value)){
    return '['+value.map(canonical).join(',')+']';
  }
  if(value && typeof value==='object'){
    const object=value as Record<string,unknown>;
    const parts=Object.keys(object).filter(k=>object[k]!==undefined).sort()
      .map(k=>JSON.stringify(k)+':'+canonical(object[k]));
    return '{'+parts.join(',')+'}';
  }
  return JSON.stringify(value) ?? 'null';
}

export function digest(value:unknown):string{
  return createHash('sha256').update(canonical(value),'utf8').digest('hex');
}

export function readJson(path:string):unknown{
  const body=readFileSync(path,'utf8').replace(/^\ufeff/u,'');
  try{
    return JSON.parse(body) as unknown;
  }catch{
    throw new Invalid('json','JSON 内容无效 '+path);
  }
}

export function output(path:string|undefined,value:unknown){
  const body=JSON.stringify(value,null,2)+'\n';
  if(!path){
    process.stdout.write(body);
    return;
  }
  const temporary=path+'.'+randomUUID()+'.tmp';
  const fd=openSync(temporary,'wx',0o600);
  try{
    try{
      writeFileSync(fd,body,'utf8');
      fsyncSync(fd);
    }finally{
      closeSync(fd);
    }
    renameSync(temporary,path);
  }catch(error){
    unlinkSync(temporary);
    throw error;
  }
}
