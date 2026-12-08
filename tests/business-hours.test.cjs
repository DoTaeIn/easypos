const ts=require('typescript'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,filename);
const {test}=require('node:test'),assert=require('node:assert/strict');const {initialState}=require('../app/lib/pos.ts');const {apply}=require('../app/lib/pos-engine.ts');const {validateState}=require('../app/lib/pos-validation.ts');
const {defaultBusinessHours,validateBusinessHours,fitsBusinessHours,validBusinessDate}=require('../app/lib/business-hours.ts');const {availableReservationTables,nextReservationTimes}=require('../app/lib/reservation-availability.ts');const {PosStorage}=require('../app/lib/pos-storage.ts');
let seq=0;const send=(s,type,extra={})=>apply(s,{type,version:s.version,requestId:'hours-'+(++seq),...extra});
// A future Monday, independent from the host's timezone or date.
const monday='2090-01-02',iso=(date,time)=>new Date(`${date}T${time}:00+09:00`).toISOString();
function hours(){const h=defaultBusinessHours();h.enabled=true;for(const d of h.week)Object.assign(d,{open:'09:00',close:'22:00',breakStart:'15:00',breakEnd:'17:00'});return h;}
function configure(){const s=initialState();send(s,'settings',{name:'매장',approval:false,businessHours:hours(),reservationCleanupMinutes:15});return s;}
const query=(date,time,extra={})=>({at:iso(date,time),guests:2,zoneId:null,durationMinutes:90,...extra});
test('business hours require the entire stay and cleanup inside an open segment, at exact boundaries',()=>{
 const s=configure();assert.equal(new Date(monday+'T00:00:00Z').getUTCDay(),1);
 for(const time of ['08:59','14:00','15:00','16:59','20:16','22:00'])assert.equal(availableReservationTables(s,query(monday,time)).length,0,time);
 for(const time of ['09:00','13:15','17:00','20:15'])assert.equal(availableReservationTables(s,query(monday,time)).length,8,time);
 assert.equal(fitsBusinessHours(s.settings.businessHours,iso(monday,'14:00'),60),true);assert.equal(fitsBusinessHours(s.settings.businessHours,iso(monday,'14:00'),75),false);
 assert.throws(()=>send(s,'reservation',{...query(monday,'14:00'),name:'예약',tableId:1}),/영업시간 밖/);
});
test('recommendations restart after breaks and opening hours, skip holidays and weekly closures',()=>{
 const s=configure();assert.equal(nextReservationTimes(s,query(monday,'14:00'))[0].at,iso(monday,'17:00'));
 assert.equal(nextReservationTimes(s,query(monday,'08:00'))[0].at,iso(monday,'09:00'));
 const h=hours();h.holidays=['2090-01-03'];h.week[3].closed=true;send(s,'settings',{name:'매장',approval:false,businessHours:h});
 assert.equal(nextReservationTimes(s,query(monday,'21:00'))[0].at,iso('2090-01-05','09:00'));
 assert.equal(availableReservationTables(s,query('2090-01-03','09:00')).length,0);assert.equal(availableReservationTables(s,query('2090-01-04','17:00')).length,0);
});
test('fully reserved operating windows move recommendations to the next opening, not into a break',()=>{
 const s=configure();for(const t of s.tables)send(s,'reservation',{...query(monday,'17:00',{durationMinutes:285}),name:'저녁 예약',tableId:t.id});
 const options=nextReservationTimes(s,query(monday,'14:00'));assert.equal(options[0].at,iso('2090-01-03','09:00'));for(const option of options)assert.ok(availableReservationTables(s,{...query(monday,'14:00'),at:option.at}).length);
});
test('overnight hours, overnight breaks, continuous 24-hour service and calendar-date closures are handled in KST',()=>{
 const h=hours();for(const d of h.week)Object.assign(d,{open:'18:00',close:'02:00',breakStart:'23:00',breakEnd:'00:30'});
 validateBusinessHours(h);assert.equal(fitsBusinessHours(h,iso('2090-01-03','00:30'),90),true);assert.equal(fitsBusinessHours(h,iso(monday,'22:30'),60),false);assert.equal(fitsBusinessHours(h,iso('2090-01-03','01:30'),45),false);
 h.holidays=['2090-01-03'];assert.equal(fitsBusinessHours(h,iso('2090-01-03','00:30'),30),false);assert.equal(fitsBusinessHours(h,iso(monday,'22:00'),30),true);
 h.holidays=[];h.week[2].closed=true;assert.equal(fitsBusinessHours(h,iso('2090-01-03','00:30'),30),false);
 const full=hours();for(const d of full.week)Object.assign(d,{open:'00:00',close:'00:00',breakStart:null,breakEnd:null});assert.equal(fitsBusinessHours(full,iso(monday,'23:00'),180),true);full.holidays=['2090-01-03'];assert.equal(fitsBusinessHours(full,iso(monday,'23:00'),180),false);
});
test('calendar and cleanup changes cannot invalidate confirmed bookings and roll back atomically',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-hours-'));try{const store=new PosStorage(dir);store.update(s=>{send(s,'settings',{name:'매장',approval:false,businessHours:hours()});return send(s,'reservation',{...query(monday,'14:00',{durationMinutes:60}),name:'확정 예약',tableId:1});});const before=store.read();
 assert.throws(()=>store.update(s=>send(s,'settings',{name:'매장',approval:false,reservationCleanupMinutes:15})),/영업일정/);assert.deepEqual(store.read(),before);
 const h=hours();h.holidays=[monday];assert.throws(()=>store.update(s=>send(s,'settings',{name:'매장',approval:false,businessHours:h})),/예정된 예약/);assert.deepEqual(store.read(),before);
 store.update(s=>send(s,'reservationStatus',{id:s.reservations[0].id,status:'cancelled'}));store.update(s=>send(s,'settings',{name:'매장',approval:false,businessHours:h}));const b=store.backup();store.update(s=>send(s,'settings',{name:'매장',approval:false,businessHours:defaultBusinessHours()}));assert.deepEqual(store.restore(b.id,store.read().version).state.settings.businessHours,h);assert.deepEqual(new PosStorage(dir).read().settings.businessHours,h);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('malformed schedules are rejected and older backups default to unrestricted reservations',()=>{
 for(const modify of [h=>h.week.pop(),h=>h.week[1].open='25:00',h=>h.week[1].breakEnd=null,h=>h.week[1].breakStart='08:00',h=>h.holidays=['2090-02-30'],h=>h.holidays=[monday,monday]]){const h=hours();modify(h);assert.throws(()=>validateBusinessHours(h));}
 assert.equal(validBusinessDate('2090-02-30'),false);assert.equal(validBusinessDate('2090-01-02'),true);
 const old=initialState();delete old.settings.businessHours;assert.equal(validateState(old).settings.businessHours.enabled,false);
 const h=hours();for(const d of h.week)d.closed=true;const s=initialState();s.settings.businessHours=h;assert.deepEqual(nextReservationTimes(s,query(monday,'10:00')),[]);
});

test('suggestions use a late opening when its short segment joins uninterrupted next-day hours',()=>{
 const s=configure(),h=hours();for(const d of h.week)Object.assign(d,{open:'00:00',close:'22:00',breakStart:null,breakEnd:null});Object.assign(h.week[1],{open:'23:30',close:'00:00'});send(s,'settings',{name:'매장',approval:false,businessHours:h});
 const q=query(monday,'23:00');assert.equal(nextReservationTimes(s,q)[0].at,iso(monday,'23:30'));
});
test('early reservation seating waits for opening even inside the configured early-seat allowance',t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.parse(iso(monday,'08:45'))});const s=configure();send(s,'reservation',{...query(monday,'09:00',{durationMinutes:60}),name:'오픈 예약',tableId:1});
 assert.throws(()=>send(s,'seatReservation',{id:s.reservations[0].id,tableId:1}),/현재 영업시간/);t.mock.timers.tick(15*60000);send(s,'seatReservation',{id:s.reservations[0].id,tableId:1});assert.equal(s.reservations[0].status,'seated');
});
