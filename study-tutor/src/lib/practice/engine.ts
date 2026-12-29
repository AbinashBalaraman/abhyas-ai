// Self-check exercises, not previous-year papers or a predictor of exam scores.
export const skills = {
  percentage: {worksheet:'Quant_02_Percentage_SSC_CGL_T1_set.md', label:'Percentages', chapter:'Quantitative_Aptitude/02_Percentage'},
  profit: {worksheet:'Quant_03_ProfitLossDiscount_SSC_CGL_T1_set.md', label:'Profit and loss', chapter:'Quantitative_Aptitude/03_Profit_Loss_Discount'},
  ratio: {worksheet:'Quant_05_RatioProportionMixture_SSC_CGL_T1_set.md', label:'Ratios', chapter:'Quantitative_Aptitude/05_Ratio_Proportion_Mixture'},
  speed: {worksheet:'Quant_07_TimeSpeedDistance_SSC_CGL_T1_set.md', label:'Speed and distance', chapter:'Quantitative_Aptitude/07_Time_Speed_Distance'},
  mean: {worksheet:'Quant_08_Average_SSC_CGL_T1_set.md', label:'Averages', chapter:'Quantitative_Aptitude/08_Average_Ages_Partnership'},
} as const;
export type Skill = keyof typeof skills;
export const skillIds = Object.keys(skills) as Skill[];
export const isSkill = (v:unknown): v is Skill => typeof v === 'string' && Object.hasOwn(skills,v);
export interface Question {skill:Skill; prompt:string; options:number[]; answer:number; explanation:string}
export interface Attempt {seed:number; focus:Skill|null; answers:number[]; started:number; finished?:number}

function rng(seed:number) {
  let state=seed>>>0;
  return () => {state=(Math.imul(state,1664525)+1013904223)>>>0; return state/4294967296;};
}
function shuffled<T>(values:T[],next:()=>number) {
  const arr=[...values];
  for(let i=arr.length-1;i>0;i--){const j=Math.floor(next()*(i+1)); [arr[i],arr[j]]=[arr[j],arr[i]];}
  return arr;
}
export function questions(seed:number,focus:Skill|null):Question[] {
  const next=rng(seed);
  const rand=(min:number,max:number)=>min+Math.floor(next()*(max-min+1));
  const topics=focus?Array<Skill>(5).fill(focus):shuffled(skillIds,next);
  return topics.map((skill,index)=>{
    let prompt='', explanation='', answer=0;
    const x=rand(3,12)+index,y=rand(2,8),k=rand(3,12);
    switch(skill){
      case 'percentage': {
        const base=x*100, percentage=y*5; answer=x*percentage;
        prompt=`What is ${percentage}% of ${base}?`; explanation=`Percent means out of 100. Multiply ${base} by ${percentage}/100 to get ${answer}.`; break;
      }
      case 'profit': {
        const cost=x*100, rate=y*5; answer=cost+x*rate;
        prompt=`An item costs ₹${cost}. What selling price gives a ${rate}% profit on cost, in rupees?`;
        explanation=`Profit is ${rate}% of ₹${cost} = ₹${x*rate}. Add it to cost: ₹${answer}.`;break;
      }
      case 'ratio': {
        const total=(x+y)*k; answer=x*k;
        prompt=`Red and blue counters are in the ratio ${x}:${y}. With ${total} total, how many are red?`;
        explanation=`There are ${x+y} parts. Each part is ${total} ÷ ${x+y} = ${k}; red has ${x} × ${k} = ${answer}.`;break;
      }
      case 'speed': {
        const speed=x*5, mins=y*12; answer=x*y;
        prompt=`A cyclist travels at a constant ${speed} km/h for ${mins} minutes. How many kilometres are covered?`;
        explanation=`Time is ${mins}/60 hours. Distance = ${speed} × ${mins}/60 = ${answer} km.`;break;
      }
      case 'mean': {
        const avg=x*4, removed=avg-y, original=k; answer=avg*(original+1)-removed;
        // Reuse an integer solution: given the total for the remaining items, find the removed one.
        prompt=`The mean of ${original+1} values is ${avg}. After one value is removed, the others sum to ${answer}. Which value was removed?`;
        explanation=`Original sum = ${original+1} × ${avg} = ${avg*(original+1)}. Subtract the remaining sum ${answer} to get ${removed}.`;
        answer=removed;break;
      }
    }
    const delta=rand(1,Math.min(8,answer-1));
    return {skill,prompt,answer,explanation,options:shuffled([answer,answer-delta,answer+delta,answer+delta*2],next)};
  });
}
export function grade(attempt:Attempt){
  const items=questions(attempt.seed,attempt.focus);
  return items.slice(0,attempt.answers.length).map((item,i)=>({...item,chosen:attempt.answers[i],correct:attempt.answers[i]===item.answer}));
}
export function makeAttempt(seed:number,focus:Skill|null,started:number):Attempt {
  return {seed:seed>>>0,focus,started,answers:[]};
}
export function submit(attempt:Attempt, index:number, answer:number, now:number):Attempt{
  const items=questions(attempt.seed,attempt.focus);
  if(attempt.finished || index!==attempt.answers.length || !items[index]?.options.includes(answer)) return attempt;
  const answers=[...attempt.answers,answer];
  return {...attempt,answers,...(answers.length===items.length ? {finished:now}: {})};
}
export function parseAttempt(raw:unknown):Attempt|null {
  if(!raw || typeof raw!=='object') return null;
  const a=raw as Partial<Attempt>;
  if(typeof a.seed!=='number'||!Number.isSafeInteger(a.seed)||a.seed<0||a.seed>0xffffffff||
    typeof a.started!=='number'||!Number.isSafeInteger(a.started)||a.started<=0||!(a.focus===null||isSkill(a.focus))||
    !Array.isArray(a.answers)||a.answers.length>5) return null;
  const checked=makeAttempt(a.seed,a.focus,a.started);
  const options=questions(checked.seed,checked.focus);
  if(!a.answers.every((v,i)=>options[i].options.includes(v)))return null;
  if(a.answers.length===5 && (typeof a.finished!=='number'||!Number.isSafeInteger(a.finished)||a.finished<a.started))return null;
  return {...checked,answers:[...a.answers],...(a.answers.length===5?{finished:a.finished}: {})};
}

/** Local evidence only: count at most the latest five graded answers per skill.
 * One miss is not a trend. No completed sets means no inferred focus. */
export function suggestedFocus(history: readonly Attempt[]) {
  const evidence = new Map<Skill, {skill:Skill; tried:number; missed:number}>();
  for (const attempt of [...history].reverse()) {
    if (!attempt.finished) continue;
    for (const row of grade(attempt).reverse()) {
      const count = evidence.get(row.skill) ?? {skill:row.skill,tried:0,missed:0};
      if (count.tried >= 5) continue;
      count.tried += 1;
      if (!row.correct) count.missed += 1;
      evidence.set(row.skill, count);
    }
  }
  return [...evidence.values()]
    .filter(s => s.missed >= 2 && s.missed * 2 >= s.tried)
    .sort((a,b) => b.missed / b.tried - a.missed / a.tried || b.tried - a.tried || a.skill.localeCompare(b.skill));
}
