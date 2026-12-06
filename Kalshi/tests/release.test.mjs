import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {compareVersions,validateBundle,publish} from '../scripts/release.mjs';
const raw='https://raw.githubusercontent.com/Nox1do/rover-basketball/main/Kalshi/dist/';
function bundle(v,body='console.log("test");\n'){
 const meta=['// ==UserScript==','// @name Kalshi','// @namespace https://roversport.net/','// @version '+v,'// @updateURL '+raw+'Kalshi.meta.js','// @downloadURL '+raw+'Kalshi.user.js','// @homepageURL https://github.com/Nox1do/rover-basketball/tree/main/Kalshi','// ==/UserScript==',''].join('\n');
 return {meta,source:meta+body};
}
function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'kalshi-release-')),builtDir=join(directory,'candidate');mkdirSync(builtDir);
 t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const stage=(v,body)=>{const b=bundle(v,body);for(const [p,s] of [['VERSION',v+'\n'],['package.json',JSON.stringify({version:v})],['CHANGELOG.md','## '+v+'\n'],['candidate/Kalshi.user.js',b.source],['candidate/Kalshi.meta.js',b.meta]])writeFileSync(join(directory,p),s);return b;};
 return {directory,builtDir,stage};
}
test('semantic versions compare numerically and reject invalid syntax',()=>{assert.equal(compareVersions('0.0.10','0.0.9'),1);assert.throws(()=>compareVersions('0.01.0','0.1.0'));});
test('metadata must match stable GitHub URLs and exact version',()=>{const b=bundle('0.0.3');assert.equal(validateBundle(b.source,b.meta,'0.0.3'),true);assert.throws(()=>validateBundle(b.source,b.meta,'0.0.4'));const bad=b.meta.replace('main/Kalshi','other/Kalshi');assert.throws(()=>validateBundle(bad+'x',bad,'0.0.3'));});
test('publication is monotonic, idempotent and keeps previous archive',t=>{
 const f=fixture(t),old=f.stage('0.0.3');publish(f);publish(f);assert.equal(publish({...f,check:true}).checked,true);
 f.stage('0.0.4');publish(f);assert.equal(readFileSync(join(f.directory,'versions/Kalshi-v0.0.3.user.js'),'utf8'),old.source);
 f.stage('0.0.3');assert.throws(()=>publish(f),/downgrade/);
});
test('same version cannot replace previously published code',t=>{const f=fixture(t);f.stage('0.0.3');publish(f);f.stage('0.0.3','different();\n');assert.throws(()=>publish(f),/increment/);});
