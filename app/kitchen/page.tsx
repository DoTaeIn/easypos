import { pageActor } from '../lib/staff-page';
import { staffState } from '../lib/staff-permissions';
import KitchenClient from './kitchen-client';
import { readState } from '@/app/lib/pos-storage';

export const dynamic = 'force-dynamic';

export default async function KitchenPage() {
  const actor=pageActor(['owner','kitchen']);return <KitchenClient initial={staffState(await readState(),actor)} role={actor.role}/>;
}
