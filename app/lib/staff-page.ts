import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { staffActor } from './staff-auth';
import { StaffRole, roleHome } from './staff-permissions';
export function pageActor(roles:StaffRole[]){const actor=staffActor(new Request('http://local',{headers:new Headers(headers())}));if(!actor)redirect('/login');if(!roles.includes(actor.role))redirect(roleHome(actor.role));return actor;}
