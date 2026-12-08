import { pageActor } from './lib/staff-page';
import { staffState } from './lib/staff-permissions';
import Home from './pos-client';
import { readState } from './lib/pos-storage';
export const dynamic = 'force-dynamic';
export default async function Page() {
 const actor=pageActor(['owner','floor']);return <Home initial={staffState(await readState(),actor)} identity={actor}/>;
}
