import test from 'node:test';
import assert from 'node:assert/strict';
import {summarise,bingReport,googleReport,site} from '../scripts/search-report.mjs';
test('missing metrics remain null and positions are impression weighted',()=>{
 assert.equal(summarise([]).clicks,null);
 const result=summarise([{clicks:2,impressions:10,position:5},{clicks:1,impressions:30,position:9}]);
 assert.equal(result.ctr,0.075);assert.equal(result.averagePosition,8);
 assert.equal(summarise([{clicks:0,impressions:1}]).averagePosition,null);
 assert.throws(()=>summarise([{clicks:-1,impressions:1}]));
});
test('Bing imports require matching property and period, and unique daily totals',()=>{
 const row={date:'2026-10-01',clicks:1,impressions:10};
 const payload={site,startDate:'2026-10-01',endDate:'2026-10-31',source:'Bing Webmaster Tools',daily:[row]};
 assert.equal(bingReport(payload,payload.startDate,payload.endDate).ctr,0.1);
 assert.throws(()=>bingReport({...payload,daily:[row,row]},payload.startDate,payload.endDate));
 assert.throws(()=>bingReport({...payload,site:'https://example.test/'},payload.startDate,payload.endDate));
});
test('Google uses authenticated property totals separately from page rows',async()=>{
 let calls=0;
 const mock=async(url,options)=>{calls++;assert.ok(url.includes(encodeURIComponent(site)));assert.equal(options.headers.Authorization,'Bearer synthetic');const dimensions=JSON.parse(options.body).dimensions;return {ok:true,json:async()=>({rows:dimensions.length?[{keys:[site],clicks:1,impressions:10,position:4}]:[{clicks:2,impressions:20,position:3}]})};};
 const result=await googleReport('synthetic','2026-10-01','2026-10-31',mock);
 assert.equal(calls,2);assert.equal(result.clicks,2);assert.equal(result.pages[0].clicks,1);
 assert.equal((await googleReport('', '2026-10-01','2026-10-31',mock)).status,'not-configured');
});
