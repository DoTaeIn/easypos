#!/usr/bin/env node
// Node 24 runtime; TypeScript is already part of this project's development dependencies.
const ts = require('typescript');
const fs = require('node:fs');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename);
// Load the same .env.local used by Next, without replacing explicitly set environment variables.
require('@next/env').loadEnvConfig(process.cwd());
const { storage } = require('../app/lib/pos-storage.ts');
const [command, file, flag] = process.argv.slice(2);
try {
 const store = storage();
 switch(command) {
 case 'check': console.log(JSON.stringify(store.status(),null,2)); break;
 case 'backup': console.log(JSON.stringify(store.backup(),null,2)); break;
 case 'list': console.log(JSON.stringify(store.list(),null,2)); break;
 case 'recover': {
  if(!file || flag !== '--server-stopped') throw new Error('먼저 모든 POS 서버를 중지한 뒤 npm run db -- recover /절대경로/백업.sqlite --server-stopped 를 실행하세요.');
  const backup=store.importBackup(fs.readFileSync(file));
  const archive=store.recoverOffline(backup.id);
  console.log(JSON.stringify({recovered:true,backup:backup.id,preservedOriginals:archive,instruction:'서버를 시작하고 모든 단말을 새로고침하세요.'},null,2));break;
 }
 default: throw new Error('사용법: npm run db -- check | backup | list | recover /백업파일.sqlite --server-stopped');
 }
} catch(e) {console.error(e.message);process.exitCode=1;}
