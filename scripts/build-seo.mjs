import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export const origin='https://github.skunkworksacademy.com';
export const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const jsonLd=v=>JSON.stringify(v).replace(/</g,'\\u003c');
export function countryPage(c,d){
 const name=escapeHtml(c.name), url=origin+'/countries/'+c.code.toLowerCase()+'/', title='GitHub Developer Rankings in '+c.name+' | Skunkworks Academy';
 const rows=[...d.developers].sort((a,b)=>a.rank-b.rank).slice(0,20);
 const schema={'@context':'https://schema.org','@type':'Dataset',name:'GitHub Developer Index — '+c.name,description:'Independent sampled GitHub developer rankings for '+c.name,url,spatialCoverage:{'@type':'Country',name:c.name},dateModified:d.generatedAt,creator:{'@type':'Organization',name:'Skunkworks Academy',url:'https://www.skunkworksacademy.com/'},isAccessibleForFree:true,distribution:{'@type':'DataDownload',encodingFormat:'application/json',contentUrl:origin+'/'+c.dataset}};
 return '<!doctype html><html lang="en-ZA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title><meta name="description" content="Explore independent GitHub developer rankings and public contribution metrics for '+name+'."><link rel="canonical" href="'+url+'"><meta name="robots" content="index, follow"><meta property="og:title" content="'+escapeHtml(title)+'"><meta property="og:url" content="'+url+'"><meta name="color-scheme" content="light dark"><link rel="stylesheet" href="../../assets/sk-tokens.css"><link rel="stylesheet" href="../../assets/sk-components.css"><link rel="stylesheet" href="../../assets/seo.css"><script type="application/ld+json">'+jsonLd(schema)+'</script></head><body><main class="country-shell"><header><nav aria-label="Breadcrumb"><a href="../../">Developer Index</a> / '+name+'</nav><h1>GitHub developer rankings in '+name+'</h1></header><p>'+d.developers.length+' indexed developers in this sampled dataset. Updated '+escapeHtml(d.generatedAt)+'.</p><p>Independent current Developer Index ranking; not an official or exhaustive GitHub leaderboard. Locations are self-reported and heuristically normalised.</p><div class="sk-table-wrap" tabindex="0" role="region" aria-label="Developer rankings"><table class="sk-table"><caption>Top '+rows.length+' indexed developers</caption><thead><tr><th scope="col">Rank</th><th scope="col">Developer</th><th scope="col">Index</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+escapeHtml(x.rank)+'</td><td><a href="https://github.com/'+encodeURIComponent(x.login)+'">'+escapeHtml(x.login)+'</a></td><td>'+Number(x.scores?.overall??0).toFixed(2)+'</td></tr>').join('')+'</tbody></table></div><p><a class="sk-button" href="../../">Explore interactive rankings and methodology</a> <a class="sk-button secondary" href="../../'+escapeHtml(c.dataset)+'">Download dataset</a></p></main></body></html>';
}
export async function build(root='public'){
 const registry=JSON.parse(await readFile(join(root,'data/countries.json'),'utf8'));
 const pages=[];
 for(const c of registry){
  if(c.status!=='live'||!c.developersIndexed)continue;
  if(!/^[A-Z]{2}$/.test(c.code)||c.dataset!=='data/'+c.code+'.json')throw Error('Invalid country path');
  const d=JSON.parse(await readFile(join(root,c.dataset),'utf8'));
  if(d.country?.code!==c.code||!Array.isArray(d.developers)||d.developers.length!==c.developersIndexed||!Number.isFinite(Date.parse(d.generatedAt)))throw Error('Invalid dataset '+c.code);
  pages.push({c,d,html:countryPage(c,d)});
 }
 await rm(join(root,'countries'),{recursive:true,force:true});
 for(const p of pages){const dir=join(root,'countries',p.c.code.toLowerCase());await mkdir(dir,{recursive:true});await writeFile(join(dir,'index.html'),p.html);}
 const links=pages.map(({c})=>'<li><a href="countries/'+c.code.toLowerCase()+'/">'+escapeHtml(c.name)+'</a></li>').join('');
 const home=join(root,'index.html');let html=await readFile(home,'utf8');
 html=html.replace(/<!-- SEO_COUNTRIES_START -->[\s\S]*?<!-- SEO_COUNTRIES_END -->/,'');
 html=html.replace('</main>','<!-- SEO_COUNTRIES_START --><section aria-label="Country rankings"><h2 class="section-heading">Country rankings</h2><ul class="country-directory">'+links+'</ul></section><!-- SEO_COUNTRIES_END --></main>');
 await writeFile(home,html);
 const urls=[{url:origin+'/'},...pages.map(({c,d})=>({url:origin+'/countries/'+c.code.toLowerCase()+'/',date:d.generatedAt}))];
 await writeFile(join(root,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(x=>'<url><loc>'+escapeHtml(x.url)+'</loc>'+(x.date?'<lastmod>'+new Date(x.date).toISOString()+'</lastmod>':'')+'</url>').join('')+'</urlset>');
 await writeFile(join(root,'seo-manifest.json'),JSON.stringify(urls,null,2));
 console.log('Generated '+pages.length+' country pages');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await build();
