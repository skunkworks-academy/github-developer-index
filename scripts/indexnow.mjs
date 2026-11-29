import {readFile} from 'node:fs/promises';
const host='github.skunkworksacademy.com';
const key=process.env.INDEXNOW_KEY;
if(!key){console.log('IndexNow disabled: no configured key');process.exit(0);}
if(!/^[a-zA-Z0-9-]{8,128}$/.test(key))throw Error('Invalid IndexNow key');
const keyLocation='https://'+host+'/'+key+'.txt';
const proof=await fetch(keyLocation,{signal:AbortSignal.timeout(15000)});
if(!proof.ok||(await proof.text()).trim()!==key)throw Error('Published key verification failed');
const manifest=JSON.parse(await readFile('public/seo-manifest.json','utf8'));
const urlList=manifest.map(x=>x.url);
if(urlList.some(x=>new URL(x).origin!=='https://'+host))throw Error('Invalid URL origin');
const response=await fetch('https://api.indexnow.org/indexnow',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({host,key,keyLocation,urlList}),signal:AbortSignal.timeout(20000)});
if(![200,202].includes(response.status))throw Error('IndexNow HTTP '+response.status);
console.log('IndexNow accepted '+urlList.length+' URLs; indexing not guaranteed');
