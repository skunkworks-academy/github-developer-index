import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {bingReport,site} from '../scripts/search-report.mjs';
const run=(script,cwd,args=[])=>spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/'+script,import.meta.url)),...args],{cwd,encoding:'utf8',env:{PATH:process.env.PATH}});
const temp=t=>{const root=mkdtempSync(join(tmpdir(),'seo-regression-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;};
test('Bing calendar validity and leap years',()=>{
 const payload={site,source:'Bing Webmaster Tools',startDate:'2024-01-01',endDate:'2026-12-31'};
 const report=date=>bingReport({...payload,daily:[{date,clicks:1,impressions:2}]},payload.startDate,payload.endDate);
 for(const date of ['2026-02-30','2026-02-29','2026-04-31','2026-13-01'])assert.throws(()=>report(date));
 assert.equal(report('2024-02-29').coverageDays,1);
});
test('private report rejects direct and linked public paths; preserves exclusive private creation',t=>{
 const root=temp(t);mkdirSync(join(root,'public'));mkdirSync(join(root,'private'));symlinkSync(join(root,'public'),join(root,'reports'),'dir');
 const report=path=>run('search-report.mjs',root,['2026-01-01','2026-01-02',path]);
 for(const path of ['public/direct.json','reports/linked.json']){const result=report(path);assert.notEqual(result.status,0);assert.match(result.stderr,/Private reporting/);}
 assert.equal(existsSync(join(root,'public/linked.json')),false);
 assert.equal(report('private/report.json').status,0);assert.notEqual(report('private/report.json').status,0);
});
const origin=site.slice(0,-1), country=site+'countries/za/', date='2026-11-29T10:00:00.000Z';
function fixture(t){
 const root=temp(t),pub=join(root,'public');mkdirSync(join(pub,'data'),{recursive:true});mkdirSync(join(pub,'countries/za'),{recursive:true});
 const write=(path,value)=>writeFileSync(join(pub,path),typeof value==='string'?value:JSON.stringify(value));
 write('data/countries.json',[{code:'ZA',name:'South Africa',status:'live',developersIndexed:1,dataset:'data/ZA.json'}]);
 write('data/ZA.json',{generatedAt:date,developers:[{}]});
 write('index.html','<a href="countries/za/">ZA</a>');
 const manifest=[{url:site},{url:country,date}];write('seo-manifest.json',manifest);
 const sitemap=`<urlset><url><loc>${site}</loc></url><url><loc>${country}</loc><lastmod>${date}</lastmod></url></urlset>`;write('sitemap.xml',sitemap);
 const links='<link rel="stylesheet" href="../../assets/sk-tokens.css"><link rel="stylesheet" href="../../assets/sk-components.css">';
 const html=`<html><head><link rel="canonical" href="${country}">${links}<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'Dataset',url:country,spatialCoverage:{name:'South Africa'},dateModified:date,distribution:{contentUrl:origin+'/data/ZA.json'}})}</script></head><body><table><tbody><tr></tr></tbody></table></body></html>`;write('countries/za/index.html',html);
 return {write,manifest,sitemap,html,links,validate:()=>run('validate-seo.mjs',root)};
}
test('valid generated-format SEO fixture passes',t=>{const f=fixture(t);const r=f.validate();assert.equal(r.status,0,r.stderr);});
test('rejects matching but incorrect homepage URL in manifest and sitemap',t=>{const f=fixture(t);f.manifest[0].url=site+'missing/';f.write('seo-manifest.json',f.manifest);f.write('sitemap.xml',f.sitemap.replace(`<loc>${site}</loc>`,`<loc>${site}missing/</loc>`));assert.notEqual(f.validate().status,0);});
test('rejects incorrect, missing, malformed country dates and homepage lastmod',t=>{const f=fixture(t);for(const xml of [f.sitemap.replace(date,'2026-11-28T10:00:00.000Z'),f.sitemap.replace(`<lastmod>${date}</lastmod>`,''),f.sitemap.replace(date,'2026-02-30'),f.sitemap.replace(`<loc>${site}</loc>`,`<loc>${site}</loc><lastmod>${date}</lastmod>`)]){f.write('sitemap.xml',xml);assert.notEqual(f.validate().status,0);}});
test('rejects commented, wrong-origin, and non-stylesheet brand links',t=>{const f=fixture(t);for(const links of [`<!--${f.links}-->`,f.links.replaceAll('../../assets/','https://example.test/assets/'),f.links.replaceAll('stylesheet','preload')]){f.write('countries/za/index.html',f.html.replace(f.links,links));assert.notEqual(f.validate().status,0);}});
test('rejects alternate, disabled and non-screen brand stylesheets',t=>{
 const f=fixture(t);
 for(const attributes of ['rel="alternate stylesheet" title="Optional brand"','rel="STYLESHEET ALTERNATE" title="Optional brand"','rel="stylesheet" disabled','rel="stylesheet" media="print"','rel="stylesheet" media="screen and (min-width: 10000px)"']){
  const links=f.links.replaceAll('rel="stylesheet"',attributes);
  f.write('countries/za/index.html',f.html.replace(f.links,links));
  assert.notEqual(f.validate().status,0,attributes);
 }
});
test('accepts normal enabled brand links with empty or all media',t=>{
 const f=fixture(t);
 for(const attributes of ['rel="stylesheet"','rel="stylesheet" media=""','rel="stylesheet" media="  ALL  "']){
  f.write('countries/za/index.html',f.html.replace(f.links,f.links.replaceAll('rel="stylesheet"',attributes)));
  const r=f.validate();assert.equal(r.status,0,r.stderr);
 }
});
test('does not count brand links hidden by HTML parsing contexts',t=>{
 const f=fixture(t);
 for(const links of [
  `<script>${f.links}</script>`,
  `<style>${f.links}</style>`,
  `<noscript>${f.links}</noscript>`,
  `<template><template></template>${f.links}</template>`,
  `<script><!--<script></script>${f.links}</script>`,
  `<<!--discard-->!-->${f.links}-->`
 ]){
  f.write('countries/za/index.html',f.html.replace(f.links,links));
  assert.notEqual(f.validate().status,0,links);
 }
});
