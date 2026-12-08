const ts=require('typescript'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,filename);
const {test}=require('node:test'),assert=require('node:assert/strict');
const {initialState}=require('../app/lib/pos.ts');const {apply}=require('../app/lib/pos-engine.ts');const {validateState}=require('../app/lib/pos-validation.ts');
const {PosStorage}=require('../app/lib/pos-storage.ts');const {allowedCommand,staffState}=require('../app/lib/staff-permissions.ts');const {customerState}=require('../app/lib/customer-access.ts');
let seq=0;const send=(s,type,extra={})=>apply(s,{type,version:s.version,requestId:'reservation-test-'+(++seq),...extra});
const at=(minutes=10)=>new Date(Date.now()+minutes*60000).toISOString();
function setup(){const s=initialState();send(s,'zone',{name:'창가'});const zoneId=s.zones[0].id;send(s,'tableZone',{tableId:7,zoneId});send(s,'tableZone',{tableId:8,zoneId});return {s,zoneId};}
function reserve(s,zoneId,extra={}){return send(s,'reservation',{name:'예약 손님',phone:'010-1234-5678',guests:2,at:at(),durationMinutes:90,zoneId,note:'아기 의자',...extra});}
test('zone assignment, auto allocation, overlap exclusion and editing use table capacity and intervals',()=>{
 const {s,zoneId}=setup();reserve(s,zoneId);reserve(s,zoneId);assert.deepEqual(s.reservations.map(r=>r.tableId),[7,8]);assert.throws(()=>reserve(s,zoneId),/예약 가능한/);
 const first=s.reservations[0];assert.throws(()=>reserve(s,zoneId,{guests:3}),/예약 가능한/);
 reserve(s,zoneId,{at:new Date(Date.parse(first.at)+90*60000).toISOString(),tableId:7});assert.equal(s.reservations.length,3);
 assert.throws(()=>send(s,'tableZone',{tableId:7,zoneId:null}),/예정된 예약/);assert.throws(()=>send(s,'zone',{name:'창가'}));
 send(s,'zone',{id:zoneId,name:'창가석'});assert.equal(s.zones[0].name,'창가석');
 send(s,'reservation',{...first,name:'예약 변경',note:'메모 수정'});assert.equal(first.name,'예약 변경');assert.equal(s.reservations.length,3);assert.ok(validateState(s));
 send(s,'reservationStatus',{id:first.id,status:'cancelled'});reserve(s,zoneId,{tableId:7,at:first.at});assert.equal(s.reservations.length,4);
});
test('reservation seating is atomic, visit-linked, idempotent and enforces zone, empty seat and timing',()=>{
 const {s,zoneId}=setup();reserve(s,zoneId);const r=s.reservations[0];assert.throws(()=>send(s,'seat',{tableId:r.tableId,guests:2}),/예약/);
 send(s,'reservationStatus',{id:r.id,status:'arrived'});assert.throws(()=>send(s,'seatReservation',{id:r.id,tableId:1}),/구역/);
 send(s,'seat',{tableId:8,guests:1});assert.throws(()=>send(s,'seatReservation',{id:r.id,tableId:8}),/빈 테이블/);
 const cmd={type:'seatReservation',id:r.id,tableId:7,version:s.version,requestId:'seat-once'};apply(s,cmd);apply(s,cmd);
 assert.equal(r.status,'seated');assert.equal(r.visitId,s.tables[6].visitId);assert.equal(s.tables[6].guests,2);assert.ok(r.seatedAt);
 assert.throws(()=>send(s,'seatReservation',{id:r.id}));send(s,'order',{tableId:7,items:[{id:'m1',quantity:1}]});assert.equal(s.orders[0].visitId,r.visitId);
 assert.ok(validateState(s));
 const other=setup();reserve(other.s,other.zoneId,{at:at(120)});assert.throws(()=>send(other.s,'seatReservation',{id:other.s.reservations[0].id}),/30분/);
});
test('reassignment cannot steal another booking; early seating checks the current interval',()=>{
 const {s,zoneId}=setup();const start=at();reserve(s,zoneId,{at:start,tableId:7});reserve(s,zoneId,{at:start,tableId:8});assert.throws(()=>send(s,'seatReservation',{id:s.reservations[0].id,tableId:8}),/겹치/);
 const other=setup();const soon=at(20);reserve(other.s,other.zoneId,{at:new Date(Date.parse(soon)-60*60000).toISOString(),durationMinutes:60,tableId:7});reserve(other.s,other.zoneId,{at:soon,tableId:7});assert.throws(()=>send(other.s,'seatReservation',{id:other.s.reservations[1].id}),/현재 시간/);
});
test('invalid and ended bookings, invalid status transitions and early no-shows are rejected',()=>{
 const {s,zoneId}=setup();for(const extra of [{guests:0},{at:'invalid'},{durationMinutes:0},{at:at(-120)},{zoneId:'missing'},{tableId:999}])assert.throws(()=>reserve(s,zoneId,extra));
 reserve(s,zoneId);const r=s.reservations[0];assert.throws(()=>send(s,'reservationStatus',{id:r.id,status:'no_show'}),/지난 뒤/);assert.throws(()=>send(s,'reservationStatus',{id:r.id,status:'seated'}));
 send(s,'reservationStatus',{id:r.id,status:'cancelled'});assert.throws(()=>send(s,'reservationStatus',{id:r.id,status:'arrived'}));
 reserve(s,zoneId,{at:at(-5)});send(s,'reservationStatus',{id:s.reservations[1].id,status:'no_show'});assert.equal(s.reservations[1].status,'no_show');
 const bad=structuredClone(s);bad.tables[0].zoneId='bad';assert.throws(()=>validateState(bad));
});
test('reservation data is hidden from guests and kitchen, floor can seat but cannot configure/create',()=>{
 const {s,zoneId}=setup();reserve(s,zoneId);const floor={role:'floor',canCancelOrders:false},chef={role:'kitchen'},owner={role:'owner'};
 for(const type of ['zone','tableZone','reservation'])assert.equal(allowedCommand(floor,{type},s),false);
 for(const type of ['seatReservation','reservationStatus'])assert.equal(allowedCommand(floor,{type},s),true);
 assert.equal(allowedCommand(chef,{type:'seatReservation'},s),false);assert.equal(allowedCommand(owner,{type:'zone'},s),true);
 assert.equal(staffState(s,floor).reservations.length,1);assert.deepEqual(staffState(s,chef).reservations,[]);assert.deepEqual(staffState(s,chef).zones,[]);
 const guest=customerState(s,{tableId:1,kind:'tablet'});assert.deepEqual(guest.reservations,[]);assert.deepEqual(guest.zones,[]);assert.equal(JSON.stringify(guest).includes('010-1234-5678'),false);
});
test('zones, bookings and linked visits persist through SQLite reopen and backup restore',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-reservation-'));
 try{const store=new PosStorage(dir);store.update(s=>{send(s,'zone',{name:'룸'});send(s,'tableZone',{tableId:1,zoneId:s.zones[0].id});return reserve(s,s.zones[0].id,{tableId:1});});const b=store.backup();const before=store.read();store.update(s=>send(s,'seatReservation',{id:s.reservations[0].id}));assert.ok(new PosStorage(dir).read().reservations[0].visitId);const result=store.restore(b.id,store.read().version);assert.deepEqual(result.state.reservations,before.reservations);assert.deepEqual(result.state.zones,before.zones);assert.equal(result.state.tables[0].zoneId,before.zones[0].id);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('v2 database and portable backups gain reservation tables without losing existing records',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-reservation-v2-'));
 try{const store=new PosStorage(dir);store.update(s=>send(s,'wait',{name:'기존 대기',guests:2}));const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(store.file);db.exec('DROP TABLE zones; DROP TABLE reservations; PRAGMA user_version=2;');const old=path.join(dir,'old.sqlite');db.prepare('VACUUM INTO ?').run(old);db.close();const portable=store.importBackup(fs.readFileSync(old));const migrated=store.read();assert.equal(migrated.waiting[0].name,'기존 대기');assert.deepEqual(migrated.reservations,[]);assert.equal(store.status().schemaVersion,3);const result=store.restore(portable.id,migrated.version);assert.equal(result.state.waiting[0].name,'기존 대기');assert.deepEqual(result.state.zones,[]);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('owner policy changes control early reservation seating and walk-in protection immediately',()=>{
 const first=setup();reserve(first.s,first.zoneId,{at:at(45)});const id=first.s.reservations[0].id;
 assert.throws(()=>send(first.s,'seatReservation',{id}),/30분/);
 send(first.s,'settings',{name:first.s.settings.name,approval:false,reservationEarlySeatingMinutes:60,reservationProtectionMinutes:120});
 send(first.s,'seatReservation',{id});assert.equal(first.s.reservations[0].status,'seated');
 const second=setup();reserve(second.s,second.zoneId,{at:at(60),tableId:7});assert.throws(()=>send(second.s,'seat',{tableId:7,guests:2}),/예약 보호/);
 send(second.s,'settings',{name:second.s.settings.name,approval:false,reservationProtectionMinutes:30});send(second.s,'seat',{tableId:7,guests:2});assert.equal(second.s.tables[6].status,'occupied');assert.equal(second.s.settings.reservationEarlySeatingMinutes,30);
});
test('zero policy values allow no early seating and protect only an ongoing reservation',()=>{
 const first=setup();send(first.s,'settings',{name:'매장',approval:false,reservationEarlySeatingMinutes:0,reservationProtectionMinutes:0});reserve(first.s,first.zoneId,{at:at(10),tableId:7});
 assert.throws(()=>send(first.s,'seatReservation',{id:first.s.reservations[0].id}),/0분/);send(first.s,'seat',{tableId:7,guests:2});
 const second=setup();send(second.s,'settings',{name:'매장',approval:false,reservationEarlySeatingMinutes:0,reservationProtectionMinutes:0});reserve(second.s,second.zoneId,{at:at(-5),tableId:7});assert.throws(()=>send(second.s,'seat',{tableId:7,guests:2}),/예약 보호/);send(second.s,'seatReservation',{id:second.s.reservations[0].id});
 const {overlaps}=require('../app/lib/reservation-availability.ts');const start='2026-10-27T03:00:00.000Z';assert.equal(overlaps(start,90,start,0),true);assert.equal(overlaps(start,90,'2026-10-27T04:30:00.000Z',0),false);
});
test('reservation policies validate limits, preserve other settings, migrate and survive backup restore',()=>{
 const s=initialState();for(const field of ['reservationEarlySeatingMinutes','reservationProtectionMinutes'])for(const value of [-1,361,1.5,'30',null]){assert.throws(()=>send(s,'settings',{name:s.settings.name,approval:false,[field]:value}),/0~360/);const bad=structuredClone(s);bad.settings[field]=value;if(value!==null)assert.throws(()=>validateState(bad));}
 const legacy=initialState();delete legacy.settings.reservationEarlySeatingMinutes;delete legacy.settings.reservationProtectionMinutes;const upgraded=validateState(legacy);assert.equal(upgraded.settings.reservationEarlySeatingMinutes,30);assert.equal(upgraded.settings.reservationProtectionMinutes,90);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-policy-'));try{const store=new PosStorage(dir);store.update(s=>send(s,'settings',{name:s.settings.name,approval:false,reservationEarlySeatingMinutes:0,reservationProtectionMinutes:360,reservationDefaultDurationMinutes:120}));const backup=store.backup();assert.equal(new PosStorage(dir).read().settings.reservationProtectionMinutes,360);assert.equal(new PosStorage(dir).read().settings.reservationDefaultDurationMinutes,120);store.update(s=>send(s,'settings',{name:s.settings.name,approval:true,reservationEarlySeatingMinutes:10,reservationProtectionMinutes:15,reservationDefaultDurationMinutes:60}));const restored=store.restore(backup.id,store.read().version);assert.equal(restored.state.settings.reservationEarlySeatingMinutes,0);assert.equal(restored.state.settings.reservationProtectionMinutes,360);assert.equal(restored.state.settings.reservationDefaultDurationMinutes,120);assert.equal(restored.state.settings.mockEnabled,false);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('default reservation duration applies to new bookings, preserves overrides and existing bookings',()=>{
 const {s,zoneId}=setup();reserve(s,zoneId,{tableId:7,durationMinutes:60});const first=s.reservations[0];
 send(s,'settings',{name:s.settings.name,approval:false,reservationDefaultDurationMinutes:120});assert.equal(first.durationMinutes,60);
 reserve(s,zoneId,{tableId:8,durationMinutes:undefined});assert.equal(s.reservations[1].durationMinutes,120);
 send(s,'reservation',{...first,durationMinutes:undefined,note:'변경'});assert.equal(first.durationMinutes,60);
 send(s,'reservationStatus',{id:s.reservations[1].id,status:'cancelled'});reserve(s,zoneId,{tableId:8,durationMinutes:45});assert.equal(s.reservations[2].durationMinutes,45);
 for(const value of [0,29,361,90.5,'120',null])assert.throws(()=>send(s,'settings',{name:s.settings.name,approval:false,reservationDefaultDurationMinutes:value}),/30~360/);
 const legacy=initialState();delete legacy.settings.reservationDefaultDurationMinutes;assert.equal(validateState(legacy).settings.reservationDefaultDurationMinutes,90);
 const invalid=initialState();invalid.settings.reservationDefaultDurationMinutes=0;assert.throws(()=>validateState(invalid));
});
test('cleanup is reserved after both existing and candidate bookings; exact cleanup boundary is allowed',()=>{
 const {s,zoneId}=setup();send(s,'settings',{name:s.settings.name,approval:false,reservationCleanupMinutes:15});
 const start=at(120);reserve(s,zoneId,{at:start,tableId:7,durationMinutes:60});
 assert.throws(()=>reserve(s,zoneId,{at:new Date(Date.parse(start)+60*60000).toISOString(),tableId:7}),/정리 시간/);
 reserve(s,zoneId,{at:new Date(Date.parse(start)+75*60000).toISOString(),tableId:7});assert.equal(s.reservations.length,2);
 assert.throws(()=>reserve(s,zoneId,{at:new Date(Date.parse(start)-60*60000).toISOString(),tableId:7,durationMinutes:60}),/정리 시간/);
 reserve(s,zoneId,{at:new Date(Date.parse(start)-75*60000).toISOString(),tableId:7,durationMinutes:60});assert.equal(s.reservations.length,3);assert.ok(validateState(s));
 reserve(s,zoneId,{at:start,durationMinutes:60});assert.equal(s.reservations[3].tableId,8);
 const other=s.reservations[3];assert.throws(()=>send(s,'reservation',{...other,tableId:7,at:new Date(Date.parse(start)+60*60000).toISOString()}),/정리 시간/);
});
test('cleanup increase refuses conflicting future bookings atomically and permits adjustment first',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-cleanup-'));
 try{const store=new PosStorage(dir);const start=at(60);store.update(s=>{reserve(s,null,{at:start,tableId:1,durationMinutes:60});return reserve(s,null,{at:new Date(Date.parse(start)+60*60000).toISOString(),tableId:1});});const before=store.read();
 assert.throws(()=>store.update(s=>send(s,'settings',{name:s.settings.name,approval:false,reservationCleanupMinutes:15})),/예정된 예약이 겹칩니다/);assert.deepEqual(store.read(),before);
 store.update(s=>send(s,'reservationStatus',{id:s.reservations[1].id,status:'cancelled'}));store.update(s=>send(s,'settings',{name:s.settings.name,approval:false,reservationCleanupMinutes:15}));const backup=store.backup();store.update(s=>send(s,'settings',{name:s.settings.name,approval:false,reservationCleanupMinutes:0}));assert.equal(store.restore(backup.id,store.read().version).state.settings.reservationCleanupMinutes,15);assert.equal(new PosStorage(dir).read().settings.reservationCleanupMinutes,15);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('POS early seating and reassignment respect previous cleanup even after a physical table is cleared',()=>{
 const {s,zoneId}=setup();send(s,'settings',{name:s.settings.name,approval:false,reservationCleanupMinutes:15,reservationEarlySeatingMinutes:60});const start=at(1);
 reserve(s,zoneId,{at:start,tableId:7,durationMinutes:30});const first=s.reservations[0];
 reserve(s,zoneId,{at:new Date(Date.parse(start)+45*60000).toISOString(),tableId:7,durationMinutes:30});const next=s.reservations[1];
 send(s,'seatReservation',{id:first.id});send(s,'leave',{tableId:7});send(s,'clean',{tableId:7});assert.equal(s.tables[6].status,'empty');
 // Completed visit ended five minutes ago; ten minutes of the configured cleanup remain.
 first.at=at(-35);first.seatedAt=first.at;first.createdAt=at(-60);
 assert.throws(()=>send(s,'seatReservation',{id:next.id}),/현재 시간/);
 reserve(s,zoneId,{at:at(5),tableId:8,durationMinutes:30});const other=s.reservations[2];assert.throws(()=>send(s,'seatReservation',{id:other.id,tableId:7}),/겹치/);
 send(s,'settings',{name:s.settings.name,approval:false,reservationProtectionMinutes:0});assert.throws(()=>send(s,'seat',{tableId:7,guests:2}),/예약 보호/);
});
test('cleanup defaults migrate safely and accept only integer settings within bounds',()=>{
 const s=initialState();delete s.settings.reservationCleanupMinutes;assert.equal(validateState(s).settings.reservationCleanupMinutes,0);
 for(const value of [-1,121,0.5,'15',null])assert.throws(()=>send(initialState(),'settings',{name:'식당',approval:false,reservationCleanupMinutes:value}),/0~120/);
 const bad=initialState();bad.settings.reservationCleanupMinutes=121;assert.throws(()=>validateState(bad));
 const {s:active,zoneId}=setup();send(active,'settings',{name:'식당',approval:false,reservationCleanupMinutes:120});reserve(active,zoneId,{tableId:7});send(active,'reservationStatus',{id:active.reservations[0].id,status:'cancelled'});reserve(active,zoneId,{tableId:7});assert.equal(active.reservations.length,2);
});
test('availability lists only tables matching zone, capacity, whole stay and cleanup; edits exclude themselves',()=>{
 const {availableReservationTables,nextReservationTimes}=require('../app/lib/reservation-availability.ts');const {s,zoneId}=setup();send(s,'settings',{name:'매장',approval:false,reservationCleanupMinutes:15});const start=at(60);reserve(s,zoneId,{at:start,tableId:7,durationMinutes:60});
 const query={at:start,guests:2,zoneId,durationMinutes:60};assert.deepEqual(availableReservationTables(s,query).map(t=>t.id),[8]);assert.deepEqual(nextReservationTimes(s,query),[]);
 assert.deepEqual(availableReservationTables(s,{...query,guests:3}),[]);assert.deepEqual(availableReservationTables(s,{...query,except:s.reservations[0].id}).map(t=>t.id),[7,8]);
 const before={...query,at:new Date(Date.parse(start)-60*60000).toISOString()};assert.deepEqual(availableReservationTables(s,before).map(t=>t.id),[8]);
 reserve(s,zoneId,{at:start,tableId:8,durationMinutes:60});assert.deepEqual(availableReservationTables(s,query),[]);
 const options=nextReservationTimes(s,query);assert.ok(options.length);assert.deepEqual(options[0].tableIds,[7,8]);assert.ok(Date.parse(options[0].at)>=Date.parse(start)+75*60000);
 for(const option of options)assert.deepEqual(availableReservationTables(s,{...query,at:option.at}).map(t=>t.id),option.tableIds);
});
test('next slots skip too-small gaps and pick the earliest fit across tables including cleanup',()=>{
 const {availableReservationTables,nextReservationTimes}=require('../app/lib/reservation-availability.ts');const {s,zoneId}=setup();send(s,'settings',{name:'매장',approval:false,reservationCleanupMinutes:15});
 const base=new Date(Math.ceil((Date.now()+60*60000)/60000)*60000).toISOString();const time=minutes=>new Date(Date.parse(base)+minutes*60000).toISOString();
 reserve(s,zoneId,{at:base,tableId:7,durationMinutes:30});reserve(s,zoneId,{at:time(60),tableId:7,durationMinutes:60});reserve(s,zoneId,{at:base,tableId:8,durationMinutes:90});
 const q={at:base,guests:2,zoneId,durationMinutes:60};const next=nextReservationTimes(s,q);assert.equal(next[0].at,time(105));assert.deepEqual(next[0].tableIds,[8]);assert.equal(next[1].at,time(135));assert.deepEqual(next[1].tableIds,[7,8]);assert.equal(next.some(o=>o.at===time(45)),false,'15-minute gap cannot hold 60+15 minutes');
 const proposed=next[0];reserve(s,zoneId,{at:proposed.at,tableId:8,durationMinutes:60});assert.equal(availableReservationTables(s,{...q,at:proposed.at}).some(t=>t.id===8),false,'new reservation invalidates previously offered availability');
});
test('suggested times round cleanup ends up to form minute precision and work across dates',()=>{
 const {nextReservationTimes,availableReservationTables}=require('../app/lib/reservation-availability.ts');const {s,zoneId}=setup();send(s,'settings',{name:'매장',approval:false,reservationCleanupMinutes:15});
 const future=new Date(Date.now()+2*86400000).toISOString().slice(0,10);const start=future+'T23:30:30.000Z';reserve(s,zoneId,{at:start,tableId:7,durationMinutes:60});reserve(s,zoneId,{at:start,tableId:8,durationMinutes:60});
 const q={at:start,guests:2,zoneId,durationMinutes:90};const first=nextReservationTimes(s,q)[0];assert.equal(Date.parse(first.at),Math.ceil((Date.parse(start)+75*60000)/60000)*60000);assert.equal(first.at.slice(11,19),'00:46:00');assert.equal(availableReservationTables(s,{...q,at:first.at}).length,2);
 assert.deepEqual(nextReservationTimes(s,{...q,guests:99}),[]);assert.deepEqual(nextReservationTimes(s,{...q,at:'invalid'}),[]);assert.deepEqual(nextReservationTimes(s,{...q,durationMinutes:0}),[]);
 send(s,'reservationStatus',{id:s.reservations[0].id,status:'cancelled'});assert.equal(availableReservationTables(s,q).length,1);assert.deepEqual(nextReservationTimes(s,q),[]);
});
