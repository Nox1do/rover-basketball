import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const raw='https://raw.githubusercontent.com/Nox1do/rover-basketball/main/Kalshi/dist/';
const expected={name:'Kalshi',namespace:'https://roversport.net/',updateURL:raw+'Kalshi.meta.js',downloadURL:raw+'Kalshi.user.js',homepageURL:'https://github.com/Nox1do/rover-basketball/tree/main/Kalshi'};
export function parseVersion(v){
 const m=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(v);
 if(!m||!m.slice(1).map(Number).every(Number.isSafeInteger))throw Error('Invalid version: '+v);
 return m.slice(1).map(Number);
}
export function compareVersions(a,b){
 const x=parseVersion(a),y=parseVersion(b);
 for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);
 return 0;
}
export function headerOf(source){
 const m=source.match(/^\/\/ ==UserScript==\n[\s\S]*?^\/\/ ==\/UserScript==\n/m);
 if(!m||m.index!==0)throw Error('Missing initial metadata');
 return m[0];
}
function value(header,tag){
 const rows=[...header.matchAll(new RegExp('^//[\\t ]*@'+tag+'[\\t ]+([^\\r\\n]+)$','gm'))];
 if(rows.length!==1)throw Error('Missing or duplicate @'+tag);
 return rows[0][1].trim();
}
export function validateBundle(source,meta,version){
 parseVersion(version);
 const h=headerOf(source);
 if(h!==meta)throw Error('Metadata mismatch');
 for(const [tag,want] of Object.entries({...expected,version}))if(value(h,tag)!==want)throw Error('Invalid @'+tag);
 if(source.length<=h.length)throw Error('Empty script body');
 return true;
}
export function publish({directory=root,builtDir=join(directory,'dist'),check=false}={}){
 const read=p=>readFileSync(join(directory,p),'utf8');
 const version=read('VERSION').trim();parseVersion(version);
 if(JSON.parse(read('package.json')).version!==version)throw Error('VERSION/package mismatch');
 if(!read('CHANGELOG.md').split(/\r?\n/).some(line=>line==='## '+version||line.startsWith('## '+version+' ')))throw Error('Missing release notes');
 const source=readFileSync(join(builtDir,'Kalshi.user.js'),'utf8'),meta=readFileSync(join(builtDir,'Kalshi.meta.js'),'utf8');
 validateBundle(source,meta,version);
 const dist=join(directory,'dist'),history=join(directory,'versions'),archive=join(history,'Kalshi-v'+version+'.user.js');
 const publishedMeta=join(dist,'Kalshi.meta.js'),publishedScript=join(dist,'Kalshi.user.js');
 if(existsSync(publishedMeta)!==existsSync(publishedScript))throw Error('Incomplete previous publication');
 if(existsSync(publishedMeta)){
  const previousMeta=readFileSync(publishedMeta,'utf8'),previousScript=readFileSync(publishedScript,'utf8'),previous=value(previousMeta,'version');
  validateBundle(previousScript,previousMeta,previous);
  if(compareVersions(version,previous)<0)throw Error('Version downgrade prohibited');
  if(compareVersions(version,previous)===0&&(previousMeta!==meta||previousScript!==source))throw Error('Published version changed; increment VERSION and package.json');
 }
 if(existsSync(archive)&&readFileSync(archive,'utf8')!==source)throw Error('Immutable archive differs; increment version');
 if(check){
  if(!existsSync(archive)||!existsSync(publishedMeta)||readFileSync(publishedMeta,'utf8')!==meta||readFileSync(publishedScript,'utf8')!==source)throw Error('Release not synchronized');
  return {version,checked:true};
 }
 mkdirSync(dist,{recursive:true});mkdirSync(history,{recursive:true});
 if(!existsSync(archive))writeFileSync(archive,source,{encoding:'utf8',flag:'wx'});
 writeFileSync(publishedScript,source,'utf8');writeFileSync(publishedMeta,meta,'utf8');
 return {version,published:true};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length===1&&args[0]==='--check')console.log('Release checked',publish({check:true}));
 else if(args.length===2&&args[0]==='--from')console.log('Release prepared',publish({builtDir:resolve(args[1])}));
 else throw Error('Usage: node scripts/release.mjs --from <tested artifact directory> | --check');
}
