import { pageActor } from '../lib/staff-page';
import { readState } from '../lib/pos-storage';
import { staffStore } from '../lib/staff-store';
import Owner from './owner-client';
export const dynamic='force-dynamic';
export default async function Page(){const actor=pageActor(['owner']);return <Owner initial={await readState()} identity={actor} initialAccounts={staffStore().list()}/>;}
