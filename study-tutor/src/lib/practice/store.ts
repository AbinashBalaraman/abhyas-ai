'use client';
import { useSyncExternalStore } from 'react';
import {parseAttempt, type Attempt} from './engine';
const key='abhyas.study.v1';
const defaultState={current:null as Attempt|null, history:[] as Attempt[],read:[] as string[],weak:[] as string[]};
export type Study = typeof defaultState;
const blank=JSON.stringify(defaultState);
let volatile=blank;
let storageOkay=true;
function raw(){try{return storageOkay?(localStorage.getItem(key)??blank):volatile;}catch{return volatile;}}
function decode(s:string):Study{
  try{
    const d=JSON.parse(s);
    const strings=(v:unknown,n:number)=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'&&x.length>0&&x.length<=160))].slice(0,n):[];
    const history=(Array.isArray(d.history)?d.history:[]).slice(-30).map(parseAttempt).filter((a:Attempt|null):a is Attempt=>a!==null&&!!a.finished);
    return {current:parseAttempt(d.current),history,read:strings(d.read,300),weak:strings(d.weak,20)};
  }catch{return defaultState;}
}
export function updateStudy(fn:(s:Study)=>Study) {
  const next=fn(decode(raw()));
  volatile=JSON.stringify(next);
  try{localStorage.setItem(key,volatile);storageOkay=true;}catch{storageOkay=false;}
  window.dispatchEvent(new Event('abhyas:study'));
}
function subscribe(callback:()=>void){
  window.addEventListener('abhyas:study',callback);window.addEventListener('storage',callback);
  return ()=>{window.removeEventListener('abhyas:study',callback);window.removeEventListener('storage',callback)};
}
export function useStudy(){return decode(useSyncExternalStore(subscribe,raw,()=>blank));}
export function isTemporary(){return !storageOkay;}
