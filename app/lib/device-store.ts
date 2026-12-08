import { publishAccess } from './realtime-bus';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
export const DEVICE_COOKIE='easypos_device';
export const DEVICE_AGE=90*24*60*60;
export type Device = { id:string; name:string; tableId:number; kind:'tablet'|'mobile'; createdAt:string; expiresAt:string; revokedAt:string|null; visitId:string|null };
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export class DeviceStore {
 constructor(private dir=process.env.POS_DATA_DIR || './data'){}
 private open(){
  mkdirSync(this.dir,{recursive:true,mode:0o700});const file=path.resolve(this.dir,'devices.sqlite');const db=new DatabaseSync(file);chmodSync(file,0o600);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
   CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS pairing(code_hash TEXT PRIMARY KEY, payload TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);`);return db;
 }
 issue(tableId:number,name:string,kind:'tablet'|'mobile',visitId:string|null){
  if(!Number.isInteger(tableId)||tableId<1||typeof name!=='string'||!name.trim()||name.length>60||!['tablet','mobile'].includes(kind))throw new Error('테이블·기기 이름·종류를 확인하세요.');
  if(kind==='mobile'&&!visitId)throw new Error('모바일은 착석 후 현재 방문에 등록하세요.');
  const code=randomBytes(9).toString('base64url');const expires=Date.now()+10*60*1000;const db=this.open();
  try{db.prepare('DELETE FROM pairing WHERE expires<? OR used=1').run(Date.now());db.prepare('INSERT INTO pairing(code_hash,payload,expires) VALUES(?,?,?)').run(hash(code),JSON.stringify({tableId,name:name.trim(),kind,visitId:kind==='mobile'?visitId:null}),expires);return {code,expiresAt:new Date(expires).toISOString()};}finally{db.close();}
 }
 pair(code:string,currentVisit:(id:number)=>string|null){
  if(typeof code!=='string'||!/^[A-Za-z0-9_-]{12}$/.test(code))throw new Error('등록 코드가 올바르지 않습니다.');
  const db=this.open();try{
   db.exec('BEGIN IMMEDIATE');const row=db.prepare('SELECT * FROM pairing WHERE code_hash=? AND used=0 AND expires>?').get(hash(code),Date.now());if(!row)throw new Error('등록 코드가 만료되었거나 이미 사용되었습니다.');
   const p=JSON.parse(String(row.payload));if(p.kind==='mobile'&&currentVisit(p.tableId)!==p.visitId)throw new Error('방문이 종료되었습니다. 새 등록 코드를 발급받으세요.');
   const token=randomBytes(32).toString('base64url');const device:Device={id:randomUUID(),...p,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+DEVICE_AGE*1000).toISOString(),revokedAt:null};
   db.prepare('INSERT INTO devices VALUES(?,?,?)').run(device.id,hash(token),JSON.stringify(device));db.prepare('UPDATE pairing SET used=1 WHERE code_hash=?').run(hash(code));db.exec('COMMIT');return {token,device};
  }finally{if(db.isTransaction)db.exec('ROLLBACK');db.close();}
 }
 authenticate(token:string|undefined):Device|null {
  if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
  const db=this.open();try{const row=db.prepare('SELECT payload FROM devices WHERE token_hash=?').get(hash(token));if(!row)return null;const d:Device=JSON.parse(String(row.payload));return !d.revokedAt&&Date.parse(d.expiresAt)>Date.now()?d:null;}finally{db.close();}
 }
 list():Device[]{const db=this.open();try{return db.prepare('SELECT payload FROM devices ORDER BY rowid DESC').all().map(r=>JSON.parse(String(r.payload)));}finally{db.close();}}
 revoke(id:string){const db=this.open();try{const r=db.prepare('SELECT payload FROM devices WHERE id=?').get(id);if(!r)throw new Error('기기를 찾을 수 없습니다.');const d:Device=JSON.parse(String(r.payload));d.revokedAt=new Date().toISOString();db.prepare('UPDATE devices SET payload=? WHERE id=?').run(JSON.stringify(d),id);publishAccess([id]);}finally{db.close();}}
 invalidateAll(){const db=this.open();try{db.exec('BEGIN IMMEDIATE');const rows=db.prepare('SELECT id,payload FROM devices').all();for(const row of rows){const d:Device=JSON.parse(String(row.payload));d.revokedAt??=new Date().toISOString();db.prepare('UPDATE devices SET payload=? WHERE id=?').run(JSON.stringify(d),String(row.id));}db.exec('DELETE FROM pairing; COMMIT');publishAccess();}finally{if(db.isTransaction)db.exec('ROLLBACK');db.close();}}
 cancelCodes(){const db=this.open();try{db.exec('DELETE FROM pairing');}finally{db.close();}}
}
export const devices=()=>new DeviceStore();
