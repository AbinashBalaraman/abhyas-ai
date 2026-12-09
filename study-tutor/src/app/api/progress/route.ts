import { NextResponse } from 'next/server';
// The historical API used a single global row for everyone. Do not expose,
// mutate or automatically migrate records of unknown ownership.
function retired(){
  return NextResponse.json({error:'Study progress is now stored in this browser. Visit /dashboard.'},{status:410,headers:{'Cache-Control':'no-store'}});
}
export const GET=retired;
export const POST=retired;
