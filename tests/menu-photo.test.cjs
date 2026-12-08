const ts=require('typescript');const fs=require('node:fs');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,filename);
const {test}=require('node:test');const assert=require('node:assert/strict');const sharp=require('sharp');
const {normalizeMenuPhoto,readPhotoForm}=require('../app/lib/menu-photo-upload.ts');
const {validMenuPhoto,MAX_PHOTO_BYTES,MAX_UPLOAD_BYTES}=require('../app/lib/menu-photo.ts');
const {initialState}=require('../app/lib/pos.ts');const {validateState}=require('../app/lib/pos-validation.ts');
const photo=()=>sharp({create:{width:1600,height:1000,channels:4,background:{r:220,g:90,b:40,alpha:.5}}}).png().withMetadata({exif:{IFD0:{Artist:'PRIVATE_TEST_METADATA'}}}).toBuffer();
test('menu photos are decoded, resized, flattened and stripped of source metadata',async()=>{
 const normalized=await normalizeMenuPhoto(await photo());assert.ok(validMenuPhoto(normalized));
 const bytes=Buffer.from(normalized.split(',')[1],'base64');assert.ok(bytes.length<=MAX_PHOTO_BYTES);
 const m=await sharp(bytes).metadata();assert.equal(m.format,'jpeg');assert.ok(m.width<=1000&&m.height<=1000);assert.equal(m.hasAlpha,false);assert.equal(m.exif,undefined);assert.equal(m.xmp,undefined);
 for(const format of ['jpeg','webp'])assert.ok(validMenuPhoto(await normalizeMenuPhoto(await sharp(await photo())[format]().toBuffer())));
});
test('invalid, executable, oversized, animated and excessive-pixel uploads are rejected',async()=>{
 for(const b of [Buffer.from('not a photo'),Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'),Buffer.alloc(MAX_UPLOAD_BYTES+1)])await assert.rejects(normalizeMenuPhoto(b));
 const big=await sharp({create:{width:5001,height:5001,channels:3,background:'white'}}).png().toBuffer();await assert.rejects(normalizeMenuPhoto(big));
 const gif=await sharp({create:{width:2,height:2,channels:3,background:'white'}}).gif().toBuffer();await assert.rejects(normalizeMenuPhoto(gif));
 assert.equal(validMenuPhoto('https://untrusted.example/photo.jpg'),false);assert.equal(validMenuPhoto('data:image/svg+xml;base64,AAAA'),false);
});
test('multipart upload bounds the stream even without Content-Length',async()=>{
 const body=new FormData();body.set('id','m1');body.set('photo',new Blob([await photo()]),'menu.png');
 const form=await readPhotoForm(new Request('http://localhost/api/photo',{method:'POST',body}));assert.equal(form.get('id'),'m1');assert.ok(form.get('photo').size>0);
 const stream=new ReadableStream({start(c){for(let i=0;i<9;i++)c.enqueue(new Uint8Array(1024*1024));c.close();}});
 await assert.rejects(readPhotoForm(new Request('http://localhost/api/photo',{method:'POST',body:stream,duplex:'half',headers:{'Content-Type':'multipart/form-data; boundary=test'}})),/8MB/);
});
test('SQLite restart and backup restore preserve photo pixels; old menus still validate',async()=>{
 const os=require('node:os');const path=require('node:path');const {PosStorage}=require('../app/lib/pos-storage.ts');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'easypos-photo-'));
 try{
  const store=new PosStorage(dir);assert.ok(validateState(initialState()));const normalized=await normalizeMenuPhoto(await photo());
  store.update(s=>{s.menu[0].photo=normalized;s.version++;return s;});assert.equal(new PosStorage(dir).read().menu[0].photo,normalized);
  const backup=store.backup();store.update(s=>{delete s.menu[0].photo;s.version++;return s;});assert.equal(store.read().menu[0].photo,undefined);
  const restored=store.restore(backup.id,store.read().version);assert.equal(restored.state.menu[0].photo,normalized);
  const bad=initialState();bad.menu[0].photo='data:text/html;base64,AAAA';assert.throws(()=>validateState(bad));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
