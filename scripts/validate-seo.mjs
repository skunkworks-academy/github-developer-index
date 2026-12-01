import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parse} from 'parse5';
const origin='https://github.skunkworksacademy.com';
const registry=JSON.parse(await readFile('public/data/countries.json','utf8'));
const manifest=JSON.parse(await readFile('public/seo-manifest.json','utf8'));
const expected=registry.filter(c=>c.status==='live'&&c.developersIndexed>0);
assert.equal(manifest.length,expected.length+1);
assert.equal(new Set(manifest.map(p=>p.url)).size,manifest.length);
assert.deepEqual(manifest.map(p=>p.url).sort(),[origin+'/',...expected.map(c=>origin+'/countries/'+c.code.toLowerCase()+'/')].sort());
const sitemap=await readFile('public/sitemap.xml','utf8');
const home=await readFile('public/index.html','utf8');
assert.equal((sitemap.match(/<loc>/g)||[]).length,manifest.length);
// Validate the exact entry format emitted by build-seo.mjs.
const entries=[...sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*(?:<lastmod>([^<]+)<\/lastmod>\s*)?<\/url>/g)];
assert.equal(entries.length,manifest.length);
assert.deepEqual(entries.map(e=>e[1]).sort(),manifest.map(p=>p.url).sort());
const dates=new Map(entries.map(e=>[e[1],e[2]]));
assert.equal(dates.get(origin+'/'),undefined);
const folders=(await readdir('public/countries')).sort();
assert.deepEqual(folders,expected.map(c=>c.code.toLowerCase()).sort());
for(const c of expected){
 const path='countries/'+c.code.toLowerCase()+'/';
 const html=await readFile('public/'+path+'index.html','utf8');
 const url=origin+'/'+path;
 const dataset=JSON.parse(await readFile('public/'+c.dataset,'utf8'));
 assert.ok(home.includes('href="'+path+'"'));
 assert.ok(html.includes('rel="canonical" href="'+url+'"'));
 // Parse the original HTML without deleting text that could create new markup.
 // Only direct head children can supply the generated page's active brand links.
 const document=parse(html);
 const head=document.childNodes.find(node=>node.tagName==='html')?.childNodes.find(node=>node.tagName==='head');
 const styles=new Set();
 for(const node of head?.childNodes??[]){
  if(node.tagName!=='link')continue;
  const attrs=new Map(node.attrs.map(({name,value})=>[name,value]));
  const rel=(attrs.get('rel')??'').toLowerCase().split(/\s+/);
  const media=(attrs.get('media')??'').trim().toLowerCase();
  if(rel.includes('stylesheet')&&!rel.includes('alternate')&&attrs.has('href')&&!attrs.has('disabled')&&(media===''||media==='all'))styles.add(new URL(attrs.get('href'),url).href);
 }
 for(const asset of ['sk-tokens.css','sk-components.css'])assert.ok(styles.has(origin+'/assets/'+asset),'Missing active brand stylesheet: '+asset);
 const ld=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
 assert.equal(ld['@context'],'https://schema.org');
 assert.equal(ld['@type'],'Dataset');
 assert.equal(ld.url,url);
 assert.equal(ld.spatialCoverage.name,c.name);
 assert.equal(ld.dateModified,dataset.generatedAt);
 assert.equal(ld.distribution.contentUrl,origin+'/'+c.dataset);
 assert.equal((html.match(/<tbody>[\s\S]*?<\/tbody>/)[0].match(/<tr>/g)||[]).length,Math.min(20,dataset.developers.length));
 assert.equal(dates.get(url),new Date(dataset.generatedAt).toISOString());
 assert.equal(manifest.find(p=>p.url===url).date,dataset.generatedAt);
}
console.log('SEO validated: '+expected.length+' country pages, '+manifest.length+' unique sitemap URLs, dataset schema and brand assets');
