import {MultiTierModelGateway} from './core/gateway';
/** Only configured provider keys are used; no unauthenticated network cascade. */
export async function callLLM(model:string,system:string,prompt:string):Promise<string|null>{
  const result=await MultiTierModelGateway.getInstance().execute(model,system,prompt);
  return result.tierUsed==='TIER3_SAFE_FALLBACK'?null:result.text;
}
