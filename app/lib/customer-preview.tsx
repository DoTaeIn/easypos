import { pageActor } from './staff-page';
import Customer from '../customer-client';
import { readState } from './pos-storage';
import { customerState } from './customer-access';
export async function customerPreview(table:string|undefined,mobile:boolean){pageActor(['owner','floor']);const state=await readState();const parsed=Number(table);const tableId=state.tables.some(t=>t.id===parsed)?parsed:state.tables[0].id;const scoped=customerState(state,{id:'preview',tableId,kind:'tablet',name:'preview',visitId:null,createdAt:'',expiresAt:'',revokedAt:null});return <Customer initial={scoped} mobile={mobile} preview/>;}
