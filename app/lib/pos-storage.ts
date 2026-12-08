import { publishState, publish } from './realtime-bus';
import { DeviceStore } from './device-store';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, closeSync, fsyncSync, openSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { initialState, State } from './pos';
import { validateState } from './pos-validation';

const SCHEMA = 3;
const APP_ID = 0x45504f53; // EPOS
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
export type BackupInfo = { id: string; createdAt: string; bytes: number; sha256: string; reason: string; version: number; orders: number; payments: number };
const schemaSQL = `
 CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
 CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE dining_tables (id INTEGER PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE menu_items (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE orders (id TEXT PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES dining_tables(id), visit_id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE INDEX orders_visit ON orders(visit_id);
 CREATE TABLE order_items (order_id TEXT NOT NULL REFERENCES orders(id), position INTEGER NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99), PRIMARY KEY(order_id,position)) STRICT;
 CREATE TABLE payments (id TEXT PRIMARY KEY, visit_id TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0), payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE INDEX payments_visit ON payments(visit_id);
 CREATE TABLE payment_orders (payment_id TEXT NOT NULL REFERENCES payments(id), order_id TEXT NOT NULL REFERENCES orders(id), position INTEGER NOT NULL, PRIMARY KEY(payment_id,order_id)) STRICT;
 CREATE TABLE waiting (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE service_requests(id TEXT PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES dining_tables(id), visit_id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE zones(id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE reservations(id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;
 CREATE TABLE processed_requests (id TEXT PRIMARY KEY) STRICT;
 PRAGMA application_id=${APP_ID}; PRAGMA user_version=${SCHEMA};
`;
function rollback(db: DatabaseSync) { if(db.isTransaction) db.exec('ROLLBACK'); }
function checkDatabase(db: DatabaseSync) {
 if(Number(db.prepare('PRAGMA application_id').get()!.application_id)!==APP_ID || ![1,2,SCHEMA].includes(Number(db.prepare('PRAGMA user_version').get()!.user_version))) throw new Error('지원하지 않는 EasyPOS 백업 또는 DB 버전입니다.');
 if(db.prepare('PRAGMA integrity_check').get()!.integrity_check !== 'ok' || db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('DB 무결성 검증에 실패했습니다.');
}
function readDatabase(db: DatabaseSync): State {
 const payloads = (table: string) => db.prepare(`SELECT payload FROM ${table} ORDER BY rowid`).all().map(r=>JSON.parse(String(r.payload)));
 const version = db.prepare("SELECT value FROM metadata WHERE key='version'").get();
 if(!version) throw new Error('매장 DB의 상태 버전이 없습니다.');
 const orders = payloads('orders').map(o=>({...o,items:db.prepare('SELECT name, price, quantity FROM order_items WHERE order_id=? ORDER BY position').all(o.id).map(i=>({...i}))}));
 const payments = payloads('payments').map(p=>({...p,orderIds:db.prepare('SELECT order_id FROM payment_orders WHERE payment_id=? ORDER BY position').all(p.id).map(r=>String(r.order_id))}));
 return validateState({version:Number(version.value),settings:payloads('settings')[0],tables:payloads('dining_tables'),menu:payloads('menu_items'),orders,payments,serviceRequests:Number(db.prepare('PRAGMA user_version').get()!.user_version)>=2?payloads('service_requests'):[],waiting:payloads('waiting'),zones:Number(db.prepare('PRAGMA user_version').get()!.user_version)>=3?payloads('zones'):[],reservations:Number(db.prepare('PRAGMA user_version').get()!.user_version)>=3?payloads('reservations'):[],requests:db.prepare('SELECT id FROM processed_requests ORDER BY rowid').all().map(r=>r.id)});
}
function writeDatabase(db: DatabaseSync, value: State) {
 const s = validateState(value);
 // Every table is committed together. This snapshot writer can later be replaced by incremental repositories.
 db.exec('DELETE FROM reservations; DELETE FROM zones; DELETE FROM service_requests; DELETE FROM payment_orders; DELETE FROM order_items; DELETE FROM payments; DELETE FROM orders; DELETE FROM dining_tables; DELETE FROM menu_items; DELETE FROM waiting; DELETE FROM settings; DELETE FROM processed_requests;');
 db.prepare('INSERT INTO settings VALUES(1,?)').run(JSON.stringify(s.settings));
 const tables = db.prepare('INSERT INTO dining_tables VALUES(?,?)'); for(const t of s.tables) tables.run(t.id,JSON.stringify(t));
 const menu = db.prepare('INSERT INTO menu_items VALUES(?,?)'); for(const m of s.menu) menu.run(m.id,JSON.stringify(m));
 const order = db.prepare('INSERT INTO orders VALUES(?,?,?,?)'); const item = db.prepare('INSERT INTO order_items VALUES(?,?,?,?,?)');
 for(const o of s.orders) {const {items,...record}=o; order.run(o.id,o.tableId,o.visitId,JSON.stringify(record)); items.forEach((i,n)=>item.run(o.id,n,i.name,i.price,i.quantity));}
 const payment = db.prepare('INSERT INTO payments VALUES(?,?,?,?)'); const link = db.prepare('INSERT INTO payment_orders VALUES(?,?,?)');
 for(const p of s.payments) {const {orderIds,...record}=p;payment.run(p.id,p.visitId,p.amount,JSON.stringify(record));orderIds.forEach((id,n)=>link.run(p.id,id,n));}
 const waiting = db.prepare('INSERT INTO waiting VALUES(?,?)'); for(const w of s.waiting) waiting.run(w.id,JSON.stringify(w));
 const services=db.prepare('INSERT INTO service_requests VALUES(?,?,?,?)');for(const r of s.serviceRequests)services.run(r.id,r.tableId,r.visitId,JSON.stringify(r));
 const zone=db.prepare('INSERT INTO zones VALUES(?,?)');for(const z of s.zones)zone.run(z.id,JSON.stringify(z));
 const reservation=db.prepare('INSERT INTO reservations VALUES(?,?)');for(const r of s.reservations)reservation.run(r.id,JSON.stringify(r));
 const request = db.prepare('INSERT INTO processed_requests VALUES(?)'); for(const id of s.requests) request.run(id);
 db.prepare("INSERT INTO metadata(key,value) VALUES('version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(s.version));
}
function syncFile(file: string, bytes: Uint8Array | string) {
 writeFileSync(file,bytes,{mode:0o600,flush:true});
}

export class PosStorage {
 readonly dir: string;
 readonly file: string;
 readonly backupDir: string;
 constructor(dir: string, backupDir?: string) {
  this.dir=path.resolve(dir); this.file=path.join(this.dir,'pos.sqlite'); this.backupDir=path.resolve(backupDir || path.join(this.dir,'backups'));
 }
 private open(): DatabaseSync {
  mkdirSync(this.dir,{recursive:true,mode:0o700});
  if(existsSync(path.join(this.dir,'recovery-in-progress')))throw new Error('오프라인 복구가 완료되지 않았습니다. 복구 도구를 다시 실행하세요.');
  const db = new DatabaseSync(this.file);
  try {
   chmodSync(this.file,0o600);
   db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
   db.exec('BEGIN IMMEDIATE');
   const version = Number(db.prepare('PRAGMA user_version').get()!.user_version);
   if(version === 0) {
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().length) throw new Error('알 수 없는 DB를 덮어쓸 수 없습니다.');
    const legacy = path.join(this.dir,'pos.json');
    const state = existsSync(legacy) ? validateState(JSON.parse(readFileSync(legacy,'utf8'))) : initialState();
    db.exec(schemaSQL); writeDatabase(db,state);
    db.prepare('INSERT INTO metadata VALUES(?,?)').run('initialized_at',new Date().toISOString());
    if(existsSync(legacy)) db.prepare('INSERT INTO metadata VALUES(?,?)').run('legacy_imported_at',new Date().toISOString());
   } else {
    if(![1,2,SCHEMA].includes(version)||Number(db.prepare('PRAGMA application_id').get()!.application_id)!==APP_ID)throw new Error('지원하지 않는 DB 버전입니다.');
    if(version===1)db.exec("CREATE TABLE service_requests(id TEXT PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES dining_tables(id), visit_id TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT;");
    if(version<3)db.exec("CREATE TABLE zones(id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT; CREATE TABLE reservations(id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload))) STRICT; PRAGMA user_version=3;");
   }
   db.exec('COMMIT'); return db;
  } catch(e) {rollback(db);db.close();throw e;}
 }
 read(): State {
  const db=this.open();
  try {db.exec('BEGIN');const s=readDatabase(db);db.exec('COMMIT');return s;}
  finally {rollback(db);db.close();}
 }
 update(fn: (s: State)=>State): State {
  const db=this.open();
  try {
   // Save a consistent pre-change snapshot once per Korean calendar day.
   this.ensureDailyBackup(db);
   db.exec('BEGIN IMMEDIATE'); const before=readDatabase(db);const next=fn(structuredClone(before)); writeDatabase(db,next); db.exec('COMMIT');publishState(before,next);return next;
  } finally {rollback(db);db.close();}
 }
 private ensureDailyBackup(db: DatabaseSync) {
  const day=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
  if(db.prepare("SELECT value FROM metadata WHERE key='daily_backup'").get()?.value===day)return;
  this.backupOpen(db,'automatic');
  db.prepare("INSERT INTO metadata VALUES('daily_backup',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(day);
 }
 private backupPath(id: string): string {
  if(!/^\d{13}-[0-9a-f-]{36}\.sqlite$/.test(id)) throw new Error('올바르지 않은 백업 식별자입니다.');
  return path.join(this.backupDir,id);
 }
 private describe(file: string, id: string, reason: string): BackupInfo {
  const db=new DatabaseSync(file,{readOnly:true});
  try {checkDatabase(db);const state=readDatabase(db);const bytes=readFileSync(file);return {id,createdAt:String(db.prepare("SELECT value FROM metadata WHERE key='backup_created_at'").get()?.value || new Date(statSync(file).mtimeMs).toISOString()),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),reason,version:state.version,orders:state.orders.length,payments:state.payments.length};}
  finally {db.close();}
 }
 private backupOpen(db: DatabaseSync, reason: string): BackupInfo {
  mkdirSync(this.backupDir,{recursive:true,mode:0o700});
  const id=`${Date.now()}-${randomUUID()}.sqlite`;const file=this.backupPath(id);const tmp=file+'.tmp';
  try {
   db.prepare('VACUUM INTO ?').run(tmp);chmodSync(tmp,0o600);
   const snapshot=new DatabaseSync(tmp);
   try {snapshot.prepare("INSERT INTO metadata VALUES('backup_created_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(new Date().toISOString());}finally{snapshot.close();}
   const info=this.describe(tmp,id,reason);
   const handle=openSync(tmp,'r');try{fsyncSync(handle);}finally{closeSync(handle);}
   renameSync(tmp,file); syncFile(file+'.json',JSON.stringify(info));return info;
  } catch(e) {if(existsSync(tmp))unlinkSync(tmp);throw e;}
 }
 backup(): BackupInfo {const db=this.open();try{return this.backupOpen(db,'manual');}finally{db.close();}}
 list(): BackupInfo[] {
  if(!existsSync(this.backupDir))return [];
  return readdirSync(this.backupDir).filter(id=>/^\d{13}-[0-9a-f-]{36}\.sqlite$/.test(id)).map(id=>{
   const file=this.backupPath(id);
   try {const saved=JSON.parse(readFileSync(file+'.json','utf8')) as BackupInfo;return {...saved,id,bytes:statSync(file).size};} catch {return this.describe(file,id,'recovered');}
  }).sort((a,b)=>b.id.localeCompare(a.id));
 }
 download(id: string): Buffer {
  const file=this.backupPath(id);const bytes=readFileSync(file);
  const info=this.describe(file,id,'download');
  if(existsSync(file+'.json') && JSON.parse(readFileSync(file+'.json','utf8')).sha256!==info.sha256)throw new Error('백업 파일의 체크섬이 일치하지 않습니다.');
  return bytes;
 }
 importBackup(bytes: Uint8Array): BackupInfo {
  if(bytes.length>MAX_BACKUP_BYTES || bytes.length<16 || Buffer.from(bytes.subarray(0,16)).toString()!=='SQLite format 3\0')throw new Error('50MB 이하의 EasyPOS SQLite 백업 파일을 선택하세요.');
  mkdirSync(this.backupDir,{recursive:true,mode:0o700});
  const id=`${Date.now()}-${randomUUID()}.sqlite`;const file=this.backupPath(id);const tmp=file+'.tmp';
  try {syncFile(tmp,bytes);const info=this.describe(tmp,id,'uploaded');renameSync(tmp,file);syncFile(file+'.json',JSON.stringify(info));return info;}
  finally {if(existsSync(tmp))unlinkSync(tmp);}
 }
 restore(id: string, expectedVersion: number): {state: State; safetyBackup: BackupInfo} {
  // Validate the entire candidate before opening a transaction against live data.
  this.download(id);
  const source=new DatabaseSync(this.backupPath(id),{readOnly:true});let restored: State;
  try {restored=readDatabase(source);}finally{source.close();}
  const db=this.open();
  try {
   const safetyBackup=this.backupOpen(db,'before-restore');
   db.exec('BEGIN IMMEDIATE');const current=readDatabase(db);
   if(current.version!==expectedVersion || safetyBackup.version!==current.version)throw new Error('다른 단말에서 변경되었습니다. 최신 상태를 확인한 뒤 복원하세요.');
   new DeviceStore(this.dir).invalidateAll();
   restored.version=Math.max(current.version,restored.version)+1;
   restored.requests=Array.from(new Set([...current.requests,...restored.requests]));
   writeDatabase(db,restored);
   db.prepare("INSERT INTO metadata VALUES('last_restore',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify({at:new Date().toISOString(),id,safetyBackup:safetyBackup.id}));
   db.exec('COMMIT');publish({kind:'state',all:true,tableIds:[]});return {state:restored,safetyBackup};
  } finally {rollback(db);db.close();}
 }
 recoverOffline(id: string): string {
  // Call only with all server processes stopped. Preserve damaged DB/WAL/SHM as one set.
  this.download(id);
  const source=new DatabaseSync(this.backupPath(id),{readOnly:true});let recovered: State;
  try {recovered=readDatabase(source);}finally{source.close();}
  recovered.version++;
  mkdirSync(this.dir,{recursive:true,mode:0o700});
  const stamp=randomUUID();const temp=path.join(this.dir,`recovery-${stamp}.sqlite`);
  const db=new DatabaseSync(temp);
  try {db.exec('PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;');db.exec(schemaSQL);writeDatabase(db,recovered);db.exec('COMMIT');checkDatabase(db);}finally{rollback(db);db.close();}
  chmodSync(temp,0o600);const handle=openSync(temp,'r');try{fsyncSync(handle);}finally{closeSync(handle);}
  new DeviceStore(this.dir).invalidateAll();
  const marker=path.join(this.dir,'recovery-in-progress');syncFile(marker,JSON.stringify({id,at:new Date().toISOString()}));
  const archive=path.join(this.dir,`recovery-original-${stamp}`);mkdirSync(archive,{mode:0o700});
  for(const suffix of ['', '-wal', '-shm']) {const file=this.file+suffix;if(existsSync(file))renameSync(file,path.join(archive,path.basename(file)));}
  renameSync(temp,this.file);unlinkSync(marker);return archive;
 }
 status() {
  const db=this.open();try {checkDatabase(db);return {engine:'SQLite',schemaVersion:SCHEMA,integrity:'ok',journalMode:'WAL',version:readDatabase(db).version,legacyImportedAt:String(db.prepare("SELECT value FROM metadata WHERE key='legacy_imported_at'").get()?.value??'')||null,lastRestore:String(db.prepare("SELECT value FROM metadata WHERE key='last_restore'").get()?.value??'')||null,backups:this.list()};}finally{db.close();}
 }
}
export const storage = () => new PosStorage(process.env.POS_DATA_DIR || './data',process.env.POS_BACKUP_DIR);
export async function readState(): Promise<State> {return storage().read();}
export async function updateState(fn: (s: State)=>State): Promise<State> {return storage().update(fn);}
