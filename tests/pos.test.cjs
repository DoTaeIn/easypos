const ts = require('typescript');
const fs = require('node:fs');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,filename);
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {initialState,total,migrateState,unpaidOrders} = require('../app/lib/pos.ts');
const {apply} = require('../app/lib/pos-engine.ts');
let seq=0;
const send=(s,type,extra={})=>apply(s,{type,version:s.version,requestId:String(++seq),...extra});
test('visit lifecycle, immutable prices, settlement and next guest isolation',()=>{
 const s=initialState(); send(s,'seat',{tableId:1,guests:2}); const first=s.tables[0].visitId;
 send(s,'order',{tableId:1,items:[{id:'m1',quantity:2}]}); const o=s.orders[0]; assert.equal(o.status,'received'); s.menu[0].price=999;
 assert.equal(total(s.orders),18000); assert.throws(()=>send(s,'pay',{tableId:1})); send(s,'orderStatus',{id:o.id,status:'cooking'}); send(s,'orderStatus',{id:o.id,status:'done'});
 send(s,'pay',{tableId:1,source:'external',method:'card',confirmed:true}); assert.equal(s.payments[0].amount,18000); assert.equal(s.tables[0].status,'occupied'); assert.throws(()=>send(s,'orderStatus',{id:o.id,status:'cancelled'})); send(s,'leave',{tableId:1}); send(s,'clean',{tableId:1}); send(s,'seat',{tableId:1,guests:1}); assert.notEqual(s.tables[0].visitId,first); assert.equal(s.orders.filter(o=>o.visitId===s.tables[0].visitId).length,0);
});
test('approval applies only to new orders; duplicate and stale requests',()=>{
 const s=initialState(); send(s,'seat',{tableId:1,guests:1}); const c={type:'order',version:s.version,requestId:'duplicate',tableId:1,items:[{id:'m1',quantity:1}]}; apply(s,c); apply(s,c); assert.equal(s.orders.length,1);
 assert.throws(()=>apply(s,{...c,requestId:'stale'})); send(s,'settings',{name:'식당',approval:true}); send(s,'order',{tableId:1,items:[{id:'m2',quantity:1}]}); assert.equal(s.orders[0].status,'received'); assert.equal(s.orders[1].status,'pending'); assert.throws(()=>send(s,'orderStatus',{id:s.orders[1].id,status:'done'})); send(s,'orderStatus',{id:s.orders[1].id,status:'received'});
});
test('sold out, invalid quantities and waiting capacity are rejected',()=>{
 const s=initialState(); send(s,'seat',{tableId:1,guests:2}); send(s,'soldOut',{id:'m1'}); assert.throws(()=>send(s,'order',{tableId:1,items:[{id:'m1',quantity:1}]})); assert.throws(()=>send(s,'order',{tableId:1,items:[{id:'m2',quantity:-1}]})); send(s,'wait',{name:'손님',guests:4}); assert.throws(()=>send(s,'seat',{tableId:7,guests:4,id:s.waiting[0].id})); send(s,'seat',{tableId:2,guests:4,id:s.waiting[0].id}); assert.equal(s.waiting[0].status,'seated');
});
test('storage serializes writes and persists across reloads',async()=>{
 const os=require('node:os'); const path=require('node:path'); const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-test-')); process.env.POS_DATA_DIR=dir;
 try {const {readState,updateState}=require('../app/lib/pos-storage.ts'); await Promise.all([updateState(s=>send(s,'wait',{name:'A',guests:1})),updateState(s=>send(s,'wait',{name:'B',guests:2}))]); const s=await readState(); assert.equal(s.waiting.length,2); assert.equal(s.version,2); assert.ok(fs.existsSync(path.join(dir,'pos.sqlite')));} finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('prepayment waits for verified payment and keeps original approval settings',()=>{
 const s=initialState(); send(s,'settings',{name:'식당',approval:true,paymentMode:'prepaid'}); send(s,'seat',{tableId:1,guests:2}); send(s,'order',{tableId:1,items:[{id:'m1',quantity:1}]});
 const o=s.orders[0]; assert.equal(o.status,'payment_due'); assert.throws(()=>send(s,'orderStatus',{id:o.id,status:'received'}));
 send(s,'settings',{name:'식당',approval:false,paymentMode:'postpaid'}); assert.equal(o.status,'payment_due');
 assert.throws(()=>send(s,'pay',{tableId:1,source:'external',method:'card'}));
 send(s,'pay',{tableId:1,source:'external',method:'card',confirmed:true,reference:'receipt-123',note:'확인'}); assert.equal(o.status,'pending'); assert.equal(s.payments[0].reference,'receipt-123');
 assert.throws(()=>send(s,'leave',{tableId:1})); send(s,'orderStatus',{id:o.id,status:'received'}); send(s,'orderStatus',{id:o.id,status:'cooking'}); send(s,'orderStatus',{id:o.id,status:'done'}); send(s,'leave',{tableId:1});
});
test('mock failures and unknown results remain unpaid, block duplicates, then release kitchen once',()=>{
 const s=initialState(); send(s,'settings',{name:'식당',approval:false,paymentMode:'prepaid'}); send(s,'seat',{tableId:1,guests:1}); send(s,'order',{tableId:1,items:[{id:'m2',quantity:1}]});
 assert.throws(()=>send(s,'pay',{tableId:1,source:'mock',method:'card',outcome:'success'})); send(s,'settings',{name:'식당',approval:false,mockEnabled:true});
 send(s,'pay',{tableId:1,source:'mock',method:'card',outcome:'failed'}); assert.equal(s.orders[0].status,'payment_due');
 const c={type:'pay',version:s.version,requestId:'unknown-payment',tableId:1,source:'mock',method:'card',outcome:'unknown'}; apply(s,c); apply(s,c); assert.equal(s.payments.length,2);
 assert.throws(()=>send(s,'pay',{tableId:1,source:'external',method:'card',confirmed:true})); assert.throws(()=>send(s,'orderStatus',{id:s.orders[0].id,status:'cancelled'}));
 send(s,'resolveMock',{id:s.payments[1].id,outcome:'success'}); assert.equal(s.orders[0].status,'received'); assert.equal(unpaidOrders(s,s.tables[0].visitId).length,0); assert.throws(()=>send(s,'resolveMock',{id:s.payments[1].id,outcome:'failed'})); assert.equal(s.payments.filter(p=>p.status==='success'&&p.source!=='mock').length,0);
});
test('additional orders charge only the new balance and cancellation cannot invalidate paid orders',()=>{
 const s=initialState(); send(s,'settings',{name:'식당',approval:false,paymentMode:'prepaid'}); send(s,'seat',{tableId:1,guests:1}); send(s,'order',{tableId:1,items:[{id:'m1',quantity:1}]});
 const c={type:'pay',version:s.version,requestId:'external-once',tableId:1,source:'external',method:'cash',confirmed:true}; apply(s,c); apply(s,c); assert.equal(s.payments.length,1); assert.throws(()=>send(s,'orderStatus',{id:s.orders[0].id,status:'cancelled'}));
 send(s,'order',{tableId:1,items:[{id:'m6',quantity:1}]}); assert.equal(s.tables[0].paid,false); send(s,'pay',{tableId:1,source:'external',method:'transfer',confirmed:true}); assert.equal(s.payments[1].amount,2000); assert.deepEqual(s.payments[1].orderIds,[s.orders[1].id]); assert.throws(()=>send(s,'pay',{tableId:1,source:'external',method:'cash',confirmed:true}));
});
test('legacy storage migrates without losing amounts or reopening paid orders',()=>{
 const s=initialState(); send(s,'seat',{tableId:1,guests:1}); send(s,'order',{tableId:1,items:[{id:'m1',quantity:1}]}); delete s.settings.paymentMode; delete s.settings.mockEnabled; delete s.orders[0].paymentMode; delete s.orders[0].approval;
 s.payments=[{id:'old',visitId:s.tables[0].visitId,amount:9000,at:new Date().toISOString()}]; const m=migrateState(s); assert.equal(m.settings.paymentMode,'postpaid'); assert.equal(m.payments[0].source,'legacy'); assert.equal(unpaidOrders(m,m.tables[0].visitId).length,0); assert.equal(m.payments[0].amount,9000);
});

function storeFixture(run) {
 const os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-db-'));const {PosStorage}=require('../app/lib/pos-storage.ts');const store=new PosStorage(dir);
 try{return run(store,dir,PosStorage);}finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('SQLite imports legacy JSON once, preserves original and survives reopening',()=>storeFixture((store,dir,Storage)=>{
 const path=require('node:path');const s=initialState();send(s,'wait',{name:'기존 손님',guests:2});const raw=JSON.stringify(s);fs.writeFileSync(path.join(dir,'pos.json'),raw);
 assert.equal(store.read().waiting[0].name,'기존 손님');assert.equal(fs.readFileSync(path.join(dir,'pos.json'),'utf8'),raw);
 store.update(s=>send(s,'wait',{name:'새 손님',guests:1}));fs.writeFileSync(path.join(dir,'pos.json'),'invalid legacy after import');
 assert.equal(new Storage(dir).read().waiting.length,2);assert.equal(store.status().integrity,'ok');assert.ok(store.status().legacyImportedAt);
}));
test('SQLite rolls back failed writes and prevents stale concurrent changes',()=>storeFixture(store=>{
 const before=store.read();assert.throws(()=>store.update(s=>{s.settings.name='저장되면 안됨';throw new Error('failure');}));assert.deepEqual(store.read(),before);
 store.update(s=>send(s,'wait',{name:'첫 단말',guests:1}));assert.throws(()=>store.update(s=>apply(s,{type:'wait',version:before.version,requestId:'other-device',name:'둘째',guests:1})));assert.equal(store.read().waiting.length,1);
 assert.throws(()=>store.update(s=>({...s,version:-1})));assert.equal(store.read().waiting.length,1);
}));
test('consistent SQLite backup, portable import, safe restore and monotonic state versions',()=>storeFixture((store,dir,Storage)=>{
 store.update(s=>send(s,'wait',{name:'백업 손님',guests:2}));const b=store.backup();const bytes=store.download(b.id);assert.equal(bytes.subarray(0,15).toString(),'SQLite format 3');
 store.update(s=>send(s,'wait',{name:'이후 손님',guests:1}));const prior=store.read();const uploaded=store.importBackup(bytes);assert.equal(uploaded.createdAt,b.createdAt);assert.equal(store.read().waiting.length,2);
 assert.throws(()=>store.restore(uploaded.id,prior.version-1));assert.equal(store.read().waiting.length,2);
 const restored=store.restore(uploaded.id,prior.version);assert.equal(restored.state.waiting.length,1);assert.ok(restored.state.version>prior.version);assert.equal(store.read().requests.length,prior.requests.length);assert.equal(restored.safetyBackup.orders,0);
 const safety=store.restore(restored.safetyBackup.id,restored.state.version);assert.equal(safety.state.waiting.length,2);assert.equal(new Storage(dir).read().waiting.length,2);
 assert.equal(store.list().filter(b=>b.reason==='automatic').length,1);
}));
test('damaged or foreign backups cannot change live data; paths cannot escape backup directory',()=>storeFixture(store=>{
 const before=store.read();const b=store.backup();assert.throws(()=>store.download('../pos.sqlite'));assert.throws(()=>store.importBackup(Buffer.from('not a database')));
 const {DatabaseSync}=require('node:sqlite');const os=require('node:os'),path=require('node:path');const file=path.join(os.tmpdir(),'foreign-'+Date.now()+'.sqlite');const foreign=new DatabaseSync(file);foreign.exec('CREATE TABLE other(id INTEGER)');foreign.close();try{assert.throws(()=>store.importBackup(fs.readFileSync(file)));}finally{fs.rmSync(file);}
 const filePath=path.join(store.backupDir,b.id);fs.appendFileSync(filePath,'changed');assert.throws(()=>store.restore(b.id,before.version));assert.deepEqual(store.read(),before);
}));
test('invalid legacy JSON fails closed rather than creating an empty store',()=>storeFixture((store,dir)=>{
 const path=require('node:path');fs.writeFileSync(path.join(dir,'pos.json'),'{broken');assert.throws(()=>store.read());assert.equal(fs.readFileSync(path.join(dir,'pos.json'),'utf8'),'{broken');
}));
test('offline disaster recovery preserves corrupt DB and reopens verified backup',()=>storeFixture((store,dir,Storage)=>{
 const path=require('node:path');store.update(s=>send(s,'wait',{name:'복구 손님',guests:3}));const b=store.backup();fs.writeFileSync(store.file,'corrupt database');assert.throws(()=>store.read());
 const archive=store.recoverOffline(b.id);assert.equal(fs.readFileSync(path.join(archive,'pos.sqlite'),'utf8'),'corrupt database');assert.equal(new Storage(dir).read().waiting[0].name,'복구 손님');assert.equal(fs.existsSync(path.join(dir,'recovery-in-progress')),false);
}));
test('process death inside a write transaction rolls back on next connection',()=>storeFixture(store=>{
 const {spawnSync}=require('node:child_process');const before=store.read();
 const child=spawnSync(process.execPath,['-e',`const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.argv[1]);db.exec("BEGIN IMMEDIATE; UPDATE metadata SET value='9999' WHERE key='version'");process.kill(process.pid,'SIGKILL');`,store.file]);
 assert.equal(child.signal,'SIGKILL');assert.deepEqual(store.read(),before);assert.equal(store.status().integrity,'ok');
}));
test('automatic backup is taken again on the next write day',()=>storeFixture(store=>{
 const {DatabaseSync}=require('node:sqlite');store.update(s=>send(s,'wait',{name:'오늘',guests:1}));
 const db=new DatabaseSync(store.file);db.prepare("UPDATE metadata SET value=? WHERE key='daily_backup'").run('2000-01-01');db.close();
 store.update(s=>send(s,'wait',{name:'다음날',guests:1}));assert.equal(store.list().filter(b=>b.reason==='automatic').length,2);
}));
test('relational storage preserves order lines, settings and payment links through restore',()=>storeFixture(store=>{
 store.update(s=>send(s,'settings',{name:'실제 매장',approval:true,paymentMode:'prepaid',mockEnabled:true}));
 store.update(s=>send(s,'seat',{tableId:1,guests:2}));store.update(s=>send(s,'order',{tableId:1,items:[{id:'m1',quantity:2},{id:'m6',quantity:1}],note:'덜 맵게'}));
 store.update(s=>send(s,'pay',{tableId:1,source:'mock',method:'card',outcome:'unknown'}));
 const before=store.read(),b=store.backup();assert.equal(before.orders[0].items.length,2);assert.equal(before.payments[0].amount,20000);assert.deepEqual(before.payments[0].orderIds,[before.orders[0].id]);
 store.update(s=>send(s,'resolveMock',{id:before.payments[0].id,outcome:'success'}));assert.equal(store.read().orders[0].status,'pending');
 const result=store.restore(b.id,store.read().version);assert.equal(result.state.payments[0].status,'unknown');assert.equal(result.state.orders[0].status,'payment_due');assert.equal(result.state.orders[0].note,'덜 맵게');assert.deepEqual(result.state.orders[0].items,before.orders[0].items);assert.equal(result.state.settings.name,'실제 매장');
}));
test('failed payment history remains valid when its unpaid order is cancelled',()=>storeFixture(store=>{
 store.update(s=>send(s,'settings',{name:'식당',approval:false,paymentMode:'prepaid',mockEnabled:true}));store.update(s=>send(s,'seat',{tableId:1,guests:1}));store.update(s=>send(s,'order',{tableId:1,items:[{id:'m1',quantity:1}]}));store.update(s=>send(s,'pay',{tableId:1,source:'mock',method:'card',outcome:'failed'}));store.update(s=>send(s,'orderStatus',{id:s.orders[0].id,status:'cancelled'}));assert.equal(store.read().payments[0].amount,9000);assert.equal(store.read().orders[0].status,'cancelled');
}));
test('LAN origins match actual Host header and foreign/missing origins are rejected',()=>{
 const {hasSameOrigin}=require('../app/lib/request-origin.ts');
 assert.equal(hasSameOrigin(new Request('http://localhost:3000/api/storage',{headers:{host:'192.168.0.20:3000',origin:'http://192.168.0.20:3000'}})),true);
 assert.equal(hasSameOrigin(new Request('http://localhost:3000/api/storage',{headers:{host:'localhost:3000',origin:'https://attacker.example'}})),false);
 assert.equal(hasSameOrigin(new Request('http://localhost:3000/api/storage',{headers:{host:'localhost:3000'}})),false);
});
function deviceFixture(run){
 const path=require('node:path'),os=require('node:os');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-device-'));const {DeviceStore}=require('../app/lib/device-store.ts');
 try{return run(new DeviceStore(dir),dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}
}
test('pairing is single use, hashes secrets, persists revocation and rejects expired codes',()=>deviceFixture((store,dir)=>{
 const path=require('node:path');const code=store.issue(1,'테이블 태블릿','tablet',null);const {token,device}=store.pair(code.code,()=>null);assert.equal(store.authenticate(token).id,device.id);assert.throws(()=>store.pair(code.code,()=>null));assert.equal(store.authenticate('invented'),null);
 const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(path.join(dir,'devices.sqlite'));const raw=JSON.stringify(db.prepare('SELECT * FROM devices').all());assert.equal(raw.includes(token),false);const expiring=store.issue(2,'기기2','tablet',null);db.exec('UPDATE pairing SET expires=0');db.close();assert.throws(()=>store.pair(expiring.code,()=>null));store.revoke(device.id);assert.equal(store.authenticate(token),null);assert.equal(store.list()[0].revokedAt!==null,true);
}));
test('customers cannot read other tables, payments, waiting or previous visits',()=>deviceFixture(store=>{
 const {customerState,customerOrder}=require('../app/lib/customer-access.ts');const s=initialState();send(s,'seat',{tableId:1,guests:1});send(s,'seat',{tableId:2,guests:1});send(s,'order',{tableId:2,items:[{id:'m1',quantity:1}]});send(s,'wait',{name:'비공개 손님',guests:1});
 const {device}=store.pair(store.issue(1,'태블릿','tablet',null).code,()=>null);const visible=customerState(s,device);assert.equal(visible.tables.length,1);assert.equal(visible.tables[0].id,1);assert.deepEqual(visible.orders,[]);assert.deepEqual(visible.payments,[]);assert.deepEqual(visible.waiting,[]);assert.deepEqual(visible.requests,[]);
 const order={type:'order',tableId:1,visitId:s.tables[0].visitId,version:s.version,requestId:'device-request',items:[{id:'m1',quantity:1,price:1}]};customerOrder(s,device,order);customerOrder(s,device,order);assert.equal(s.orders.length,2);assert.equal(s.orders[1].items[0].price,9000);
 assert.throws(()=>customerOrder(s,device,{...order,tableId:2,version:s.version}));assert.throws(()=>customerOrder(s,device,{...order,type:'pay',version:s.version}));assert.throws(()=>customerOrder(s,device,{...order,type:'settings',version:s.version}));assert.throws(()=>customerOrder(s,device,{...order,type:'seat',version:s.version}));assert.throws(()=>customerOrder(s,device,{...order,visitId:'previous-visit',version:s.version}));
}));
test('mobile credentials expire with the visit while fixed tablets reject stale visit orders',()=>deviceFixture(store=>{
 const {customerState,customerOrder}=require('../app/lib/customer-access.ts');const s=initialState();send(s,'seat',{tableId:1,guests:1});const visit=s.tables[0].visitId;const getVisit=id=>s.tables.find(t=>t.id===id)?.visitId??null;
 const mobile=store.pair(store.issue(1,'손님 휴대폰','mobile',visit).code,getVisit).device;const tablet=store.pair(store.issue(1,'고정 태블릿','tablet',null).code,getVisit).device;
 const unused=store.issue(1,'미사용 모바일','mobile',visit);send(s,'leave',{tableId:1});send(s,'clean',{tableId:1});send(s,'seat',{tableId:1,guests:2});assert.throws(()=>customerState(s,mobile));assert.throws(()=>store.pair(unused.code,getVisit));assert.equal(customerState(s,tablet).orders.length,0);
 assert.throws(()=>customerOrder(s,tablet,{type:'order',tableId:1,visitId:visit,version:s.version,requestId:'stale-cart',items:[{id:'m1',quantity:1}]}));
 store.cancelCodes();const all=store.list();assert.equal(all.length,2);
}));
test('business backup restore cannot resurrect a revoked device',()=>storeFixture((store,dir)=>{
 const {DeviceStore}=require('../app/lib/device-store.ts');const auth=new DeviceStore(dir);const {device,token}=auth.pair(auth.issue(1,'기기','tablet',null).code,()=>null);const b=store.backup();auth.revoke(device.id);store.restore(b.id,store.read().version);assert.equal(auth.authenticate(token),null);
}));
test('restoring an older active visit invalidates all devices and pending pairing codes',()=>storeFixture((store,dir)=>{
 const {DeviceStore}=require('../app/lib/device-store.ts');const auth=new DeviceStore(dir);store.update(s=>send(s,'seat',{tableId:1,guests:1}));const visit=store.read().tables[0].visitId;
 const {token}=auth.pair(auth.issue(1,'휴대폰','mobile',visit).code,()=>visit);const code=auth.issue(1,'미사용','tablet',null).code;const b=store.backup();store.restore(b.id,store.read().version);assert.equal(auth.authenticate(token),null);assert.throws(()=>auth.pair(code,()=>visit));
}));
function requestFixture(){const s=initialState();send(s,'seat',{tableId:1,guests:2});send(s,'order',{tableId:1,items:[{id:'m1',quantity:2},{id:'m6',quantity:1}],note:'원래 요청'});return s;}
test('calls persist with duplicate prevention and staff acknowledge/complete/reject state',()=>{
 const s=requestFixture();send(s,'serviceRequest',{tableId:1,kind:'call',message:'물 주세요'});const r=s.serviceRequests[0];assert.equal(r.status,'pending');assert.throws(()=>send(s,'serviceRequest',{tableId:1,kind:'call',message:'물 주세요'}));send(s,'resolveServiceRequest',{id:r.id,decision:'acknowledge',note:'가져다 드릴게요'});assert.equal(r.status,'acknowledged');send(s,'resolveServiceRequest',{id:r.id,decision:'complete',note:'전달했습니다'});assert.equal(r.status,'completed');assert.ok(r.resolvedAt);send(s,'serviceRequest',{tableId:1,kind:'call',message:'물 주세요'});assert.equal(s.serviceRequests.length,2);assert.throws(()=>send(s,'resolveServiceRequest',{id:s.serviceRequests[1].id,decision:'reject'}));send(s,'resolveServiceRequest',{id:s.serviceRequests[1].id,decision:'reject',note:'직접 안내하겠습니다'});assert.equal(s.serviceRequests[1].status,'rejected');
});
test('quantity reduction is atomic with audit snapshot and durable kitchen acknowledgement',()=>{
 const s=requestFixture();const o=s.orders[0];send(s,'serviceRequest',{tableId:1,kind:'change',id:o.id,message:'찌개 1개로 바꿔주세요',quantities:[1,0],changeNote:'덜 맵게'});const r=s.serviceRequests[0];assert.equal(o.items[0].quantity,2);assert.equal(o.items.length,2);assert.throws(()=>send(s,'pay',{tableId:1,source:'external',method:'card',confirmed:true}));send(s,'resolveServiceRequest',{id:r.id,decision:'approve',note:'수정했습니다'});assert.equal(o.items.length,1);assert.equal(o.items[0].quantity,1);assert.equal(o.items[0].price,9000);assert.equal(o.note,'덜 맵게');assert.equal(r.before.items[0].quantity,2);assert.equal(r.status,'completed');assert.equal(r.kitchenAcknowledgedAt,null);send(s,'ackServiceRequest',{id:r.id});assert.ok(r.kitchenAcknowledgedAt);assert.throws(()=>send(s,'resolveServiceRequest',{id:r.id,decision:'approve'}));
});
test('cooking cancellation needs explicit staff confirmation, rejects stale order changes',()=>{
 const s=requestFixture();const o=s.orders[0];send(s,'serviceRequest',{tableId:1,kind:'cancel',id:o.id,message:'취소해주세요'});send(s,'orderStatus',{id:o.id,status:'cooking'});const r=s.serviceRequests[0];assert.throws(()=>send(s,'resolveServiceRequest',{id:r.id,decision:'approve'}));assert.equal(o.status,'cooking');send(s,'resolveServiceRequest',{id:r.id,decision:'approve',confirmCooking:true});assert.equal(o.status,'cancelled');
 const s2=requestFixture();send(s2,'serviceRequest',{tableId:1,kind:'change',id:s2.orders[0].id,message:'수량 변경',quantities:[1,1],changeNote:'원래 요청'});s2.orders[0].note='직원이 이미 바꿈';assert.throws(()=>send(s2,'resolveServiceRequest',{id:s2.serviceRequests[0].id,decision:'approve'}));send(s2,'resolveServiceRequest',{id:s2.serviceRequests[0].id,decision:'reject',note:'주문 내용을 다시 확인해 주세요'});assert.equal(s2.orders[0].items[0].quantity,2);
});
test('paid or unknown payment orders accept a request but cannot be modified automatically',()=>{
 for(const outcome of ['success','unknown']){const s=initialState();send(s,'settings',{name:'식당',approval:false,paymentMode:'prepaid',mockEnabled:true});send(s,'seat',{tableId:1,guests:1});send(s,'order',{tableId:1,items:[{id:'m1',quantity:2}]});send(s,'pay',{tableId:1,source:'mock',method:'card',outcome});send(s,'serviceRequest',{tableId:1,kind:'cancel',id:s.orders[0].id,message:'취소 부탁합니다'});assert.throws(()=>send(s,'resolveServiceRequest',{id:s.serviceRequests[0].id,decision:'approve'}));assert.equal(s.orders[0].items[0].quantity,2);send(s,'resolveServiceRequest',{id:s.serviceRequests[0].id,decision:'reject',note:'결제 확인 후 직접 안내합니다'});}
});
test('customer requests remain scoped and cannot resolve or acknowledge staff work',()=>deviceFixture(store=>{
 const {customerOrder,customerState}=require('../app/lib/customer-access.ts');const s=requestFixture();send(s,'seat',{tableId:2,guests:1});send(s,'order',{tableId:2,items:[{id:'m1',quantity:1}]});send(s,'serviceRequest',{tableId:2,kind:'call',message:'다른 테이블 비공개 요청'});const {device}=store.pair(store.issue(1,'태블릿','tablet',null).code,()=>null);
 const c={type:'serviceRequest',version:s.version,requestId:'customer-call',tableId:1,visitId:s.tables[0].visitId,kind:'call',message:'물 주세요'};customerOrder(s,device,c);customerOrder(s,device,c);assert.equal(s.serviceRequests.length,2);assert.equal(customerState(s,device).serviceRequests.length,1);assert.equal(customerState(s,device).serviceRequests[0].message,'물 주세요');assert.throws(()=>customerOrder(s,device,{...c,type:'resolveServiceRequest'}));assert.throws(()=>customerOrder(s,device,{...c,type:'ackServiceRequest'}));assert.throws(()=>customerOrder(s,device,{...c,version:s.version,kind:'cancel',id:s.orders[1].id,requestId:'cross-table-order'}));assert.throws(()=>send(s,'serviceRequest',{tableId:1,kind:'change',id:s.orders[0].id,message:'수량 늘리기',quantities:[3,1],changeNote:''}));
}));
test('schema v1 DB and backups migrate to v3 and service requests survive restart/restore',()=>storeFixture((store,dir,Storage)=>{
 const {DatabaseSync}=require('node:sqlite');store.read();const db=new DatabaseSync(store.file);db.exec('DROP TABLE service_requests; DROP TABLE reservations; DROP TABLE zones; PRAGMA user_version=1;');const oldFile=require('node:path').join(dir,'old.sqlite');db.prepare('VACUUM INTO ?').run(oldFile);db.close();const legacy=store.importBackup(fs.readFileSync(oldFile));assert.equal(store.status().schemaVersion,3);
 store.update(s=>send(s,'seat',{tableId:1,guests:1}));store.update(s=>send(s,'order',{tableId:1,items:[{id:'m1',quantity:2}]}));store.update(s=>send(s,'serviceRequest',{tableId:1,kind:'change',id:s.orders[0].id,message:'한 개로',quantities:[1],changeNote:''}));const b=store.backup();assert.equal(new Storage(dir).read().serviceRequests.length,1);store.update(s=>send(s,'resolveServiceRequest',{id:s.serviceRequests[0].id,decision:'approve'}));store.update(s=>send(s,'ackServiceRequest',{id:s.serviceRequests[0].id}));assert.ok(new Storage(dir).read().serviceRequests[0].kitchenAcknowledgedAt);store.restore(b.id,store.read().version);assert.equal(store.read().serviceRequests[0].status,'pending');assert.equal(store.read().orders[0].items[0].quantity,2);store.restore(legacy.id,store.read().version);assert.equal(store.read().serviceRequests.length,0);
}));
test('real-time signals publish only after a committed write and scope table changes',()=>storeFixture(store=>{
 const {subscribe}=require('../app/lib/realtime-bus.ts');const events=[];const stop=subscribe(event=>{events.push(event);assert.ok(store.read().version>0);});
 try{assert.throws(()=>store.update(()=>{throw new Error('rollback');}));assert.equal(events.length,0);store.update(s=>send(s,'seat',{tableId:1,guests:1}));assert.deepEqual(events[0].tableIds,[1]);assert.equal(events[0].all,false);store.update(s=>send(s,'settings',{name:'새 매장명',approval:false}));assert.equal(events[1].all,true);}finally{stop();}
}));
test('SSE emits a ready signal, filters unrelated tables, expires access and closes cleanly',async()=>{
 const {eventStream}=require('../app/lib/event-stream.ts');const {publish}=require('../app/lib/realtime-bus.ts');const abort=new AbortController();let valid=true;const response=eventStream(abort.signal,()=>valid,e=>e.tableIds.includes(1));assert.match(response.headers.get('content-type'),/text\/event-stream/);const reader=response.body.getReader(),decoder=new TextDecoder();assert.match(decoder.decode((await reader.read()).value),/event: ready/);
 publish({kind:'state',tableIds:[2],all:false});publish({kind:'state',tableIds:[1],all:false});const frame=decoder.decode((await reader.read()).value);assert.equal(frame,'event: change\ndata: {}\n\n');valid=false;publish({kind:'state',tableIds:[1],all:false});assert.match(decoder.decode((await reader.read()).value),/event: expired/);assert.equal((await reader.read()).done,true);abort.abort();
});
test('notification eligibility separates staff prepayment/pending from released kitchen orders',()=>{
 const {notificationKeys}=require('../app/lib/notification-keys.ts');const s=initialState();send(s,'settings',{name:'매장',approval:true,paymentMode:'prepaid'});send(s,'seat',{tableId:1,guests:1});send(s,'order',{tableId:1,items:[{id:'m1',quantity:1}]});const id=s.orders[0].id;assert.ok(notificationKeys(s,'staff').includes('order:'+id));assert.ok(!notificationKeys(s,'kitchen').includes('order:'+id));send(s,'pay',{tableId:1,source:'external',method:'cash',confirmed:true});assert.ok(!notificationKeys(s,'kitchen').includes('order:'+id));send(s,'orderStatus',{id,status:'received'});assert.ok(notificationKeys(s,'kitchen').includes('order:'+id));send(s,'serviceRequest',{tableId:1,kind:'call',message:'물 주세요'});const call='call:'+s.serviceRequests[0].id;assert.ok(notificationKeys(s,'staff').includes(call));assert.ok(notificationKeys(s,'kitchen').includes(call));send(s,'resolveServiceRequest',{id:s.serviceRequests[0].id,decision:'complete'});assert.ok(!notificationKeys(s,'kitchen').includes(call));
});
function staffFixture(run){const path=require('node:path'),os=require('node:os');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-staff-'));const {StaffStore}=require('../app/lib/staff-store.ts');try{return run(new StaffStore(dir,'initial-owner-password'),dir,StaffStore);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
test('legacy staff credentials bootstrap one owner, with salted hashes and opaque sessions',()=>staffFixture((store,dir,Storage)=>{
 const path=require('node:path'),{DatabaseSync}=require('node:sqlite');const owner=store.passwordLogin('staff','initial-owner-password');assert.equal(owner.role,'owner');const session=store.login('staff','initial-owner-password');assert.equal(store.authenticate(session.token).id,owner.id);assert.equal(store.passwordLogin('staff','wrong'),null);assert.equal(new Storage(dir,'changed-environment-password').passwordLogin('staff','changed-environment-password'),null);assert.equal(store.list().length,1);
 const db=new DatabaseSync(path.join(dir,'staff.sqlite'));const data=JSON.stringify(db.prepare('SELECT * FROM accounts').all())+JSON.stringify(db.prepare('SELECT * FROM sessions').all());db.close();assert.equal(data.includes('initial-owner-password'),false);assert.equal(data.includes(session.token),false);assert.equal(JSON.stringify(store.list()).includes('password_hash'),false);store.logout(session.token);assert.equal(store.authenticate(session.token),null);
}));
test('account role, privilege, password and activation changes invalidate existing sessions',()=>staffFixture(store=>{
 store.create({username:'hall01',name:'홀 담당',role:'floor',password:'hall-password'});const actor=store.list().find(a=>a.username==='hall01');const login=store.login('hall01','hall-password');store.update(actor.id,{canCancelOrders:true});assert.equal(store.authenticate(login.token),null);assert.equal(store.login('hall01','hall-password').actor.canCancelOrders,true);const next=store.login('hall01','hall-password');store.update(actor.id,{role:'kitchen',password:'kitchen-password'});assert.equal(store.authenticate(next.token),null);assert.equal(store.passwordLogin('hall01','hall-password'),null);assert.equal(store.login('hall01','kitchen-password').actor.role,'kitchen');assert.equal(store.login('hall01','kitchen-password').actor.canCancelOrders,false);store.update(actor.id,{active:false});assert.equal(store.login('hall01','kitchen-password'),null);
}));
test('last active owner protection is transactional and duplicate/weak accounts are rejected',()=>staffFixture(store=>{
 const owner=store.list()[0];assert.throws(()=>store.update(owner.id,{active:false}));assert.throws(()=>store.update(owner.id,{role:'floor'}));assert.equal(store.list()[0].active,true);assert.throws(()=>store.create({username:'ab',name:'직원',role:'floor',password:'short'}));assert.throws(()=>store.create({username:'STAFF',name:'중복',role:'owner',password:'another-owner-pass'}));store.create({username:'owner02',name:'공동 사장',role:'owner',password:'another-owner-pass'});store.update(owner.id,{active:false});const last=store.list().find(a=>a.username==='owner02');assert.throws(()=>store.update(last.id,{active:false}));
}));
test('staff projections and command allowlists enforce role and cancellation permission',()=>{
 const {staffState,allowedCommand}=require('../app/lib/staff-permissions.ts');const s=requestFixture();const base={id:'account',username:'hall',name:'홀',active:true,canCancelOrders:false,createdAt:new Date().toISOString(),version:0};const floor={...base,role:'floor'},kitchen={...base,role:'kitchen'},owner={...base,role:'owner'};
 s.payments.push({id:'past-payment',visitId:'old-visit',orderIds:[],amount:123456789,at:new Date().toISOString(),source:'legacy',method:'other',status:'success',reference:'PRIVATE_REF',note:''});s.waiting.push({id:'wait',name:'PRIVATE_WAIT',guests:1,status:'waiting'});
 const f=staffState(s,floor),k=staffState(s,kitchen);assert.equal(f.payments.length,0);assert.deepEqual(k.payments,[]);assert.deepEqual(k.waiting,[]);assert.deepEqual(k.menu,[]);assert.equal(k.orders[0].items[0].price,0);assert.equal(staffState(s,owner).payments.length,1);
 for(const type of ['settings','menu','resolveMock','ackServiceRequest'])assert.equal(allowedCommand(floor,{type,role:'owner'},s),false);assert.equal(allowedCommand(floor,{type:'pay',source:'mock'},s),false);assert.equal(allowedCommand(floor,{type:'pay',source:'external'},s),true);assert.equal(allowedCommand(floor,{type:'orderStatus',status:'cancelled'},s),false);assert.equal(allowedCommand({...floor,canCancelOrders:true},{type:'orderStatus',status:'cancelled'},s),true);assert.equal(allowedCommand(kitchen,{type:'pay',source:'external'},s),false);assert.equal(allowedCommand(kitchen,{type:'orderStatus',status:'received'},s),false);assert.equal(allowedCommand(kitchen,{type:'orderStatus',status:'cooking'},s),true);assert.equal(allowedCommand(kitchen,{type:'ackServiceRequest'},s),true);
});
test('restoring business data cannot restore disabled staff accounts',()=>storeFixture((store,dir)=>{
 const {StaffStore}=require('../app/lib/staff-store.ts');const accounts=new StaffStore(dir,'owner-password');accounts.create({username:'hall01',name:'홀',role:'floor',password:'hall-password'});const a=accounts.list().find(a=>a.username==='hall01');const session=accounts.login('hall01','hall-password');const b=store.backup();accounts.update(a.id,{active:false});store.restore(b.id,store.read().version);assert.equal(accounts.authenticate(session.token),null);assert.equal(accounts.passwordLogin('hall01','hall-password'),null);
}));
