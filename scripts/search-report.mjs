import {readFile,writeFile,realpath} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve,sep,dirname,basename,join} from 'node:path';

export const site='https://github.skunkworksacademy.com/';
export function summarise(rows){
 if(!Array.isArray(rows)||!rows.length)return {status:'no-data',clicks:null,impressions:null,ctr:null,averagePosition:null};
 let clicks=0,impressions=0,weighted=0,positionComplete=true;
 for(const row of rows){
  for(const key of ['clicks','impressions'])if(typeof row[key]!=='number'||!Number.isFinite(row[key])||row[key]<0)throw Error('Invalid '+key);
  clicks+=row.clicks;impressions+=row.impressions;
  if(row.impressions>0){if(typeof row.position!=='number'||!Number.isFinite(row.position)||row.position<=0)positionComplete=false;else weighted+=row.position*row.impressions;}
 }
 return {status:'available',clicks,impressions,ctr:impressions?clicks/impressions:null,averagePosition:impressions&&positionComplete?weighted/impressions:null};
}
export async function googleReport(token,startDate,endDate,fetchImpl=fetch){
 if(!token)return {status:'not-configured'};
 const endpoint='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/searchAnalytics/query';
 const query=async dimensions=>{
  const res=await fetchImpl(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({startDate,endDate,dimensions,type:'web',dataState:'final',rowLimit:25000}),signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error('Google Search Console HTTP '+res.status);
  const body=await res.json();
  if(body.rows!==undefined&&!Array.isArray(body.rows))throw Error('Invalid Google response');
  return body.rows??[];
 };
 const totals=await query([]),pages=await query(['page']);
 return {source:'Google Search Console API',period:{startDate,endDate},...summarise(totals),pages:pages.map(row=>({page:row.keys[0],...summarise([row])})),pageRowsMayBeIncomplete:true};
}
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function bingReport(payload,startDate,endDate){
 if(!payload)return {status:'not-configured'};
 if(payload.site!==site||payload.startDate!==startDate||payload.endDate!==endDate||payload.source!=='Bing Webmaster Tools'||!Array.isArray(payload.daily))throw Error('Bing export does not match requested site, source or period');
 const dates=new Set();
 for(const row of payload.daily){if(!validDate(row.date)||row.date<startDate||row.date>endDate||dates.has(row.date))throw Error('Invalid or duplicate Bing daily date');dates.add(row.date);}
 return {source:payload.source,period:{startDate,endDate},...summarise(payload.daily),coverageDays:dates.size,notes:'Imported daily site totals; scope may differ from Google web search. No inferred indexing counts.'};
}
async function main(){
 const [startDate,endDate,output]=process.argv.slice(2);
 if(![startDate,endDate].every(validDate)||startDate>endDate||!output)throw Error('Usage: node scripts/search-report.mjs YYYY-MM-DD YYYY-MM-DD PRIVATE_OUTPUT.json');
 const target=resolve(output),publicDir=resolve('public');
 if(target===publicDir||target.startsWith(publicDir+sep))throw Error('Private reporting must not be written to public/');
 const canonicalPublic=await realpath(publicDir);
 const canonicalTarget=join(await realpath(dirname(target)),basename(target));
 if(canonicalTarget===canonicalPublic||canonicalTarget.startsWith(canonicalPublic+sep))throw Error('Private reporting must not be written to public/');
 const result={site,generatedAt:new Date().toISOString(),startDate,endDate};
 let failed=false;
 try{result.google=await googleReport(process.env.GSC_ACCESS_TOKEN,startDate,endDate);}catch(e){result.google={status:'error',reason:e.message.startsWith('Google Search Console HTTP ')?e.message:'Google report retrieval failed'};failed=true;}
 try{const path=process.env.BING_REPORT_FILE;result.bing=bingReport(path?JSON.parse(await readFile(path,'utf8')):null,startDate,endDate);}catch{result.bing={status:'error',reason:'Bing report import failed'};failed=true;}
 await writeFile(canonicalTarget,JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log('Private report written; Google: '+result.google.status+'; Bing: '+result.bing.status);
 if(failed)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
