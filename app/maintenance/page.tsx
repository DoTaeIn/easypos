import { pageActor } from '../lib/staff-page';
import './maintenance.css';
import Maintenance from './client';
import { storage } from '../lib/pos-storage';
export const dynamic='force-dynamic';
export default function Page(){pageActor(['owner']);
 try {return <Maintenance initial={storage().status()}/>;}
 catch {return <Maintenance initialError="저장소를 읽을 수 없습니다. DB가 손상된 경우 서버를 중지하고 README의 오프라인 복구 절차를 따르세요."/>;}
}
