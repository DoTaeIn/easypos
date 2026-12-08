import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { StaffIdentity, StaffRole } from './staff-permissions';
import { publishAccess } from './realtime-bus';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
function passwordHash(password:string,salt:string){return scryptSync(password,salt,32).toString('hex');}
function publicAccount(row:Record<string,unknown>):StaffIdentity{return {id:String(row.id),username:String(row.username),name:String(row.name),role:row.role as StaffRole,active:row.active===1,canCancelOrders:row.can_cancel===1,createdAt:String(row.created_at),version:Number(row.version)};}
export class StaffStore{
 constructor(private dir=process.env.POS_DATA_DIR||'./data',private bootstrap=process.env.POS_STAFF_PASSWORD){}
 private open(){mkdirSync(this.dir,{recursive:true,mode:0o700});const file=path.resolve(this.dir,'staff.sqlite');const db=new DatabaseSync(file);chmodSync(file,0o600);try{db.exec(`PRAGMA busy_timeout=5000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE COLLATE NOCASE,name TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('owner','floor','kitchen')),active INTEGER NOT NULL,can_cancel INTEGER NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,version INTEGER NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),version INTEGER NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS auth_metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);`);
 db.exec('BEGIN IMMEDIATE');if(!db.prepare("SELECT value FROM auth_metadata WHERE key='initialized'").get()){if(!this.bootstrap)throw new Error('최초 사장 계정 생성을 위해 POS_STAFF_PASSWORD를 설정하세요.');const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),'staff','사장','owner',1,1,salt,passwordHash(this.bootstrap,salt),0,new Date().toISOString());db.prepare("INSERT INTO auth_metadata VALUES('initialized','1')").run();}db.exec('COMMIT');return db;}catch(e){if(db.isTransaction)db.exec('ROLLBACK');db.close();throw e;}}
 list(){const db=this.open();try{return db.prepare('SELECT * FROM accounts ORDER BY created_at').all().map(publicAccount);}finally{db.close();}}
 passwordLogin(username:string,password:string):StaffIdentity|null{if(typeof username!=='string'||typeof password!=='string'||password.length>128)return null;const db=this.open();try{const row=db.prepare('SELECT * FROM accounts WHERE username=? AND active=1').get(username);const salt=row?String(row.salt):'invalid-account-salt';const candidate=passwordHash(password,salt);if(!row||!timingSafeEqual(Buffer.from(candidate,'hex'),Buffer.from(String(row.password_hash),'hex')))return null;return publicAccount(row);}finally{db.close();}}
 login(username:string,password:string){const actor=this.passwordLogin(username,password);if(!actor)return null;const token=randomBytes(32).toString('base64url');const db=this.open();try{db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(digest(token),actor.id,actor.version,Date.now()+12*60*60*1000);return {actor,token};}finally{db.close();}}
 authenticate(token:string|undefined):StaffIdentity|null{if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;const db=this.open();try{const row=db.prepare('SELECT a.* FROM accounts a JOIN sessions s ON s.account_id=a.id WHERE s.token_hash=? AND s.expires>? AND s.version=a.version AND a.active=1').get(digest(token),Date.now());return row?publicAccount(row):null;}finally{db.close();}}
 logout(token:string|undefined){if(!token)return;const db=this.open();try{db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token));publishAccess();}finally{db.close();}}
 create(input:{username:string;name:string;role:StaffRole;password:string;canCancelOrders?:boolean}){
 if(!input||typeof input.username!=='string'||!/^[A-Za-z0-9_.-]{3,32}$/.test(input.username)||typeof input.name!=='string'||!input.name.trim()||input.name.length>60||!['owner','floor','kitchen'].includes(input.role)||typeof input.password!=='string'||input.password.length<8||input.password.length>128)throw new Error('아이디(3~32자), 이름, 역할, 비밀번호(8~128자)를 확인하세요.');
 const db=this.open();try{const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),input.username,input.name.trim(),input.role,1,input.role==='owner'||(input.role==='floor'&&input.canCancelOrders===true)?1:0,salt,passwordHash(input.password,salt),0,new Date().toISOString());return this.list();}catch(e){if(e instanceof Error&&e.message.includes('UNIQUE'))throw new Error('이미 사용 중인 아이디입니다.');throw e;}finally{db.close();}}
 update(id:string,input:{role?:StaffRole;active?:boolean;canCancelOrders?:boolean;password?:string}){
 if(!input||typeof id!=='string'||(input.role!==undefined&&!['owner','floor','kitchen'].includes(input.role))||(input.active!==undefined&&typeof input.active!=='boolean')||(input.canCancelOrders!==undefined&&typeof input.canCancelOrders!=='boolean')||(input.password!==undefined&&(typeof input.password!=='string'||input.password.length<8||input.password.length>128)))throw new Error('계정 변경 내용을 확인하세요.');
 const db=this.open();try{db.exec('BEGIN IMMEDIATE');const row=db.prepare('SELECT * FROM accounts WHERE id=?').get(id);if(!row)throw new Error('계정을 찾을 수 없습니다.');const role=input.role??row.role as StaffRole;const active=input.active??row.active===1;
 if(row.role==='owner'&&row.active===1&&(role!=='owner'||!active)&&Number(db.prepare("SELECT count(*) AS count FROM accounts WHERE role='owner' AND active=1").get()!.count)<=1)throw new Error('마지막 활성 사장 계정은 비활성화하거나 역할을 바꿀 수 없습니다.');
 const salt=input.password?randomBytes(16).toString('hex'):String(row.salt);const hash=input.password?passwordHash(input.password,salt):String(row.password_hash);
 db.prepare('UPDATE accounts SET role=?,active=?,can_cancel=?,salt=?,password_hash=?,version=version+1 WHERE id=?').run(role,active?1:0,role==='owner'||(role==='floor'&&(input.canCancelOrders??row.can_cancel===1))?1:0,salt,hash,id);db.prepare('DELETE FROM sessions WHERE account_id=?').run(id);db.exec('COMMIT');publishAccess();
 }finally{if(db.isTransaction)db.exec('ROLLBACK');db.close();}}
}
export const staffStore=()=>new StaffStore();
