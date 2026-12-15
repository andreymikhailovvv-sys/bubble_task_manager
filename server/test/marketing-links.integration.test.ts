import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {prisma} from '../src/db/prisma.js';
import {createMarketingLink,getMarketingAnalytics,recordMarketingClick} from '../src/services/marketing-links.service.js';
import {isMarketingNavigation,marketingReferrer,marketingDay,marketingLinkUrl} from '../src/lib/marketing-link.js';

test('referrer retains only a domain and previews do not count',()=>{
  assert.equal(marketingReferrer('https://www.habr.com/ru/articles/1?private=secret'),'habr.com');
  assert.equal(marketingReferrer('https://planirovych.ru/admin'),'direct');
  assert.equal(marketingReferrer('http://127.0.0.1/'),'direct');
  assert.equal(marketingReferrer('javascript:alert(1)'),'direct');
  assert.equal(marketingReferrer(undefined),'direct');
  const browser='Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36';
  const request=(method:string,headers:Record<string,string>)=>({method,get:(name:string)=>headers[name]});
  assert.equal(isMarketingNavigation(request('GET',{'user-agent':browser,'sec-fetch-mode':'navigate','sec-fetch-dest':'document'}) as any),true);
  assert.equal(isMarketingNavigation(request('HEAD',{'user-agent':browser}) as any),false);
  assert.equal(isMarketingNavigation(request('GET',{'user-agent':'TelegramBot (like TwitterBot)'}) as any),false);
  assert.equal(isMarketingNavigation(request('GET',{'user-agent':browser,'sec-purpose':'prefetch'}) as any),false);
  assert.equal(isMarketingNavigation(request('GET',{'user-agent':browser,'sec-fetch-mode':'cors'}) as any),false);
  assert.equal(marketingLinkUrl('forum'),'https://planirovych.ru/r/forum');
});

test('marketing link stores aggregated counts and isolates source and link filters',async()=>{
  const slug='test-'+randomUUID().slice(0,12);
  const old=marketingDay(new Date(Date.now()-40*86400000));
  try{
    assert.ok(await prisma.marketingLink.findUnique({where:{slug:'forum'}}));
    await createMarketingLink({slug,label:'Test campaign'});
    await assert.rejects(()=>createMarketingLink({slug,label:'Duplicate'}),/существует/);
    await assert.rejects(()=>createMarketingLink({slug:'../x',label:'Invalid'}),/метку/);
    assert.equal(await recordMarketingClick('not-found-'+slug,'habr.com'),false);
    await Promise.all(Array.from({length:6},()=>recordMarketingClick(slug,'habr.com')));
    await recordMarketingClick(slug,'direct');
    await recordMarketingClick(slug,'reddit.com',old);
    const all=await getMarketingAnalytics('all',slug);
    assert.equal(all.total,8);
    assert.equal(all.sources.find(s=>s.source==='habr.com')?.clicks,6);
    assert.equal(all.sources.find(s=>s.source==='direct')?.clicks,1);
    assert.equal(all.sources.find(s=>s.source==='reddit.com')?.clicks,1);
    const recent=await getMarketingAnalytics('7',slug);
    assert.equal(recent.total,7);
    assert.equal(recent.sources.some(s=>s.source==='reddit.com'),false);
    assert.equal(recent.days.reduce((n,d)=>n+d.clicks,0),7);
    assert.equal(recent.links.find(l=>l.slug===slug)?.clicks,7);
    assert.doesNotThrow(()=>JSON.stringify(recent));
  }finally{await prisma.marketingLink.deleteMany({where:{slug}});}
});
test.after(async()=>{await prisma.$disconnect();});
