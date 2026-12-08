import { pageActor } from '../lib/staff-page';
import Devices from './client';
import { devices } from '../lib/device-store';
import { readState } from '../lib/pos-storage';
export const dynamic='force-dynamic';
export default async function Page(){pageActor(['owner','floor']);return <Devices initial={{devices:devices().list(),tables:(await readState()).tables}}/>;}
