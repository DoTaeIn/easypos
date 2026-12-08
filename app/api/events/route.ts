import { NextRequest } from 'next/server';
import { eventStream } from '@/app/lib/event-stream';
import { authorize, staffActor } from '@/app/lib/staff-auth';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){const actor=authorize(req);if(actor instanceof Response)return actor;return eventStream(req.signal,()=>{const current=staffActor(req);return !!current&&current.id===actor.id&&current.version===actor.version;},()=>true);}
