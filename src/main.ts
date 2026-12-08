import { analyze } from './analysis/extract.js';
import { parseReview } from './analysis/review.js';
import { workQueue } from './analysis/queue.js';
import { dictionaryReport } from './analysis/dictionary.js';
import { coverage,sequence } from './evidence/coverage.js';
import { timeline } from './evidence/buckets.js';
import { find } from './evidence/questions.js';
import { audit } from './evidence/verify.js';
import { cite,packet,verifyPacket } from './evidence/citations.js';
import { delayReport } from './evidence/latency.js';
import { sources } from './evidence/independence.js';
import { conflictDesk,explainObservation } from './evidence/conflicts.js';
import { prepareBrief,finalizeBrief,verifyBrief } from './briefing/brief.js';
import { answer } from './briefing/answers.js';
import { ambiguity } from './assessment/ambiguity.js';
import { assess } from './assessment/metrics.js';
import { compare } from './assessment/compare.js';
import { evaluateCorpus,validateScopeUsage } from './assessment/corpus.js';
import { readJson,output } from './input/file.js';
import { Invalid,must } from './input/validate.js';
import { rollup } from './evidence/rollup.js';
import { mentions } from './analysis/mentions.js';
import { compareDeadlines } from './evidence/deadlines.js';
import { handback } from './briefing/handback.js';
import { reconstruct } from './evidence/recall.js';
import { demo } from './demo.js';

function required(raw:string|undefined,label:string){
  must(raw,'arguments','缺少'+label);
  return raw;
}

function file(raw:string|undefined,label:string){
  return readJson(required(raw,label));
}

function execute(args:string[]){
  const [command,...parts]=args;
  if(command==='demo'){
    must(parts.length===0,'arguments','demo 不接收位置参数');
    return demo();
  }
  if(command==='corpus'){
    must(parts.length===1,'arguments','corpus 需要语料清单');
    return evaluateCorpus(file(parts[0],'语料清单'));
  }
  const direct=['analyze','audit','dictionary','usage'];
  if(command && direct.includes(command)){
    must(parts.length===1,'arguments','此命令需要一份复盘材料');
    const analysis=analyze(file(parts[0],'复盘材料'));
    if(command==='audit') return audit(analysis);
    if(command==='usage') return validateScopeUsage(analysis);
    if(command==='dictionary') return dictionaryReport(analysis);
    return analysis;
  }
  const commands:Record<string,number>={
    ambiguity:3,handback:4,recall:3,rollup:4,deadlines:4,mentions:3,timeline:2,sequence:2,sources:2,coverage:3,query:3,queue:3,conflicts:3,explain:3,cite:3,
    packet:3,'verify-packet':3,delay:3,assess:3,compare:4,answer:4,'brief-preview':4,brief:4,'verify-brief':4,
  };
  must(command && Object.hasOwn(commands,command) && parts.length===commands[command],
    'arguments','命令或参数无效，参看 README.md');
  const analysis=analyze(file(parts[0],'复盘材料'));
  const review=parseReview(analysis,parts[1]==='-'?undefined:file(parts[1],'复核簿'));
  const third=(label:string)=>file(parts[2],label);
  const fourth=(label:string)=>file(parts[3],label);
  switch(command){
    case 'recall': return reconstruct(analysis,review,third('复查范围'));
    case 'handback': return handback(analysis,review,third('计划'),fourth('待办范围'));
    case 'mentions': return mentions(analysis,third('诊断条件'));
    case 'deadlines': return compareDeadlines(analysis,review,third('计划'),fourth('拟议时限'));
    case 'rollup': return rollup(analysis,review,third('计划'),fourth('范围'));
    case 'timeline': return timeline(analysis,review);
    case 'sequence': return sequence(analysis,review);
    case 'sources': return sources(analysis,review);
    case 'coverage': return coverage(analysis,review,third('计划'));
    case 'query': return find(analysis,review,third('查询'));
    case 'queue': return workQueue(analysis,review,third('筛选'));
    case 'conflicts': return conflictDesk(analysis,review,third('筛选'));
    case 'explain': return explainObservation(analysis,review,required(parts[2],'观察编号'));
    case 'cite': return cite(analysis,review,required(parts[2],'观察编号'));
    case 'packet': return packet(analysis,review,third('选材'));
    case 'verify-packet': return verifyPacket(analysis,review,third('归档包'));
    case 'delay': return delayReport(analysis,review,third('阶段条件'));
    case 'ambiguity': return ambiguity(analysis,review,third('人工标注'));
    case 'assess': return assess(analysis,review,third('人工标注'));
    case 'compare': {
      const next=analyze(third('新版材料'));
      const logs=parseReview(next,parts[3]==='-'?undefined:fourth('新版复核'));
      return compare(analysis,review,next,logs);
    }
    case 'answer': return answer(analysis,review,third('计划'),fourth('提问'));
    case 'brief-preview': return prepareBrief(analysis,review,third('计划'),fourth('范围'));
    case 'brief': return finalizeBrief(analysis,review,third('计划'),fourth('签字条件'));
    case 'verify-brief': return verifyBrief(analysis,review,third('计划'),fourth('历史文稿'));
    default: throw new Invalid('arguments','未知命令');
  }
}

try{
  const args=process.argv.slice(2);
  const pivot=args.indexOf('--out');
  let path;
  if(pivot>=0){
    must(pivot===args.length-2,'arguments','将 --out 及路径放在命令结尾');
    path=args[pivot+1];
    args.splice(pivot);
  }
  output(path,execute(args));
}catch(error){
  if(error instanceof Invalid){
    console.error(error.code+' '+error.message);
    process.exitCode=2;
  }else{
    console.error(error);
    process.exitCode=1;
  }
}
