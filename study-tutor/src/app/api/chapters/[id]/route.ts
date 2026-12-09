import {readFile} from 'node:fs/promises';
import {NextResponse} from 'next/server';
import {getChapters} from '@/lib/db';

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  // Read the indexed path, not an arbitrary path constructed from URL input.
  const chapter=(await getChapters()).find(item=>item.id===id && item.contentPath);
  if(!chapter)return NextResponse.json({error:'Chapter not found.'},{status:404});
  try {
    const content=await readFile(chapter.contentPath,'utf8');
    return NextResponse.json({content,title:chapter.title,subject:chapter.subject});
  }catch{
    return NextResponse.json({error:'Chapter text is unavailable.'},{status:503});
  }
}
