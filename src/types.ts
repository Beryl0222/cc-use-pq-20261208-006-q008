export interface Span {
  start:number;
  end:number;
  text:string;
}

export interface Pattern {
  id:string;
  label:string;
  aliases:string[];
}

export interface Zone extends Pattern {
  parent?:string;
}
export interface Channel extends Pattern {
  medium:'app'|'speaker'|'relay'|'other';
}
export interface Group extends Pattern {
  home?:string;
}
export type Stage='announced'|'received'|'acknowledged'|'assembled';
export type Mode='confirmed'|'denied'|'uncertain'|'planned'|'question';
export type SourceRole='controller'|'observer'|'participant';

export interface Lexicon {
  revision:string;
  zones:Zone[];
  groups:Group[];
  channels:Channel[];
}

export interface Report {
  id:string;
  observer:string;
  role:SourceRole;
  origin:string;
  recorded:number;
  text:string;
}

export interface Event {
  id:string;
  start:number;
  duration:number;
  stages:Stage[];
}

export interface CaseFile {
  event:Event;
  lexicon:Lexicon;
  reports:Report[];
}

export interface ScopeValue {
  type:'zone'|'group'|'channel';
  candidates:string[];
  span:Span;
  inherited:boolean;
}

export interface TimeValue {
  min:number;
  max:number;
  span:Span;
  basis:'absolute'|'since-start'|'around'|'range';
}

export interface Fact {
  id:string;
  report:string;
  origin:string;
  observer:string;
  role:SourceRole;
  action:Stage;
  actionSpan:Span;
  clause:Span;
  mode:Mode;
  cue?:Span;
  scope:ScopeValue[];
  time?:TimeValue;
  issues:string[];
}

export interface Analysis {
  source:CaseFile;
  signature:string;
  facts:Fact[];
  warnings:Array<{report:string; span:Span; code:string}>;
}

export interface Resolution {
  id:string;
  fact:string;
  field:'zone'|'group'|'channel'|'mode'|'ignore';
  value:string;
  author:string;
  rationale:string;
  supersedes?:string;
}
export interface Review {
  signature:string;
  operations:Resolution[];
}
export interface ActiveFact {
  fact:Fact;
  zone?:string;
  group?:string;
  channel?:string;
  mode:Mode;
  excluded:boolean;
  decisions:string[];
}
export interface Bucket {
  zone:string;
  group:string;
  channel:string;
  stage:Stage;
}
export interface Expectation extends Bucket {
  id:string;
  by:number;
  minOrigins:number;
}
