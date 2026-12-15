import { Prisma } from '@prisma/client';
import type { RequestHandler } from 'express';
import { prisma } from '../db/prisma.js';
import { FixedWindowRateLimiter } from '../lib/security-rate-limiter.js';
import { MARKETING_ORIGIN, MARKETING_SLUG_PATTERN, isMarketingNavigation, marketingDay, marketingLinkUrl, marketingReferrer } from '../lib/marketing-link.js';

export const MARKETING_MAX_LINKS=100;
const MAX_DAILY_DOMAINS=100;
const globalLimiter=new FixedWindowRateLimiter(600,60_000,1);
let inFlight=0;

export async function createMarketingLink(input:unknown) {
  const value=input as {slug?:unknown;label?:unknown}|null;
  const slug=typeof value?.slug==='string'?value.slug.trim().toLowerCase():'';
  const label=typeof value?.label==='string'?value.label.trim():'';
  if(!MARKETING_SLUG_PATTERN.test(slug)||!label||label.length>100)throw new TypeError('Укажите название до 100 символов и метку из латинских букв, цифр или дефисов (до 40 символов).');
  return prisma.$transaction(async tx=>{
    await tx.$executeRaw`LOCK TABLE "MarketingLink" IN SHARE ROW EXCLUSIVE MODE`;
    if(await tx.marketingLink.findUnique({where:{slug}}))throw new TypeError('Такая метка уже существует.');
    if(await tx.marketingLink.count()>=MARKETING_MAX_LINKS)throw new TypeError('Достигнут лимит в 100 маркетинговых ссылок.');
    return tx.marketingLink.create({data:{slug,label}});
  });
}

export async function recordMarketingClick(slug:string,source:string,day=marketingDay()) {
  if(!MARKETING_SLUG_PATTERN.test(slug))return false;
  return prisma.$transaction(async tx=>{
    // Unknown links never create rows. All updates for one link/day serialize
    // on the summary row; no per-visitor identifiers or event logs are stored.
    if(!await tx.marketingLink.findUnique({where:{slug},select:{slug:true}}))return false;
    await tx.$executeRaw`INSERT INTO "MarketingDailyClick" ("slug","day","source","clicks")
      VALUES (${slug},${day},'',1) ON CONFLICT ("slug","day","source")
      DO UPDATE SET "clicks"="MarketingDailyClick"."clicks"+1`;
    let bucket=source==='direct'?'direct':marketingReferrer('https://'+source);
    if(bucket!=='direct'){
      const existing=await tx.marketingDailyClick.findUnique({where:{slug_day_source:{slug,day,source:bucket}},select:{slug:true}});
      if(!existing&&await tx.marketingDailyClick.count({where:{slug,day,source:{notIn:['','direct','other']}}})>=MAX_DAILY_DOMAINS)bucket='other';
    }
    await tx.$executeRaw`INSERT INTO "MarketingDailyClick" ("slug","day","source","clicks")
      VALUES (${slug},${day},${bucket},1) ON CONFLICT ("slug","day","source")
      DO UPDATE SET "clicks"="MarketingDailyClick"."clicks"+1`;
    return true;
  });
}

// A failed or slow analytics write must never block access to the planner.
// Limit concurrent DB transactions even if visitors have disconnected.
export const marketingRedirect:RequestHandler=(req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.set('X-Robots-Tag','noindex, nofollow');
  res.set('Referrer-Policy','no-referrer');
  const redirect=()=>{if(!res.headersSent)res.redirect(302,MARKETING_ORIGIN+'/');};
  const slug=req.params.slug;
  if(typeof slug!=='string'||!MARKETING_SLUG_PATTERN.test(slug)||!isMarketingNavigation(req)||inFlight>=12||!globalLimiter.consume('all').allowed){redirect();return;}
  inFlight++;
  const timer=setTimeout(redirect,700);
  void recordMarketingClick(slug,marketingReferrer(req.get('referer'))).catch(()=>{
    // Do not log request headers, source URL or other visitor data.
    console.warn('[Marketing] analytics write failed');
  }).finally(()=>{inFlight--;clearTimeout(timer);redirect();});
};

type CountRow={key:string;clicks:bigint};
export async function getMarketingAnalytics(rawPeriod:unknown,rawSlug:unknown) {
  const period=rawPeriod==='7'||rawPeriod==='30'||rawPeriod==='90'?rawPeriod:'all';
  const slug=typeof rawSlug==='string'&&MARKETING_SLUG_PATTERN.test(rawSlug)?rawSlug:null;
  const now=new Date();
  const start=period==='all'?null:marketingDay(new Date(now.getTime()-(Number(period)-1)*86400000));
  const recent=marketingDay(new Date(now.getTime()-29*86400000));
  const dayFilter=start?Prisma.sql`AND "day">=${start}`:Prisma.empty;
  const linkFilter=slug?Prisma.sql`AND "slug"=${slug}`:Prisma.empty;
  const [links,counts,sources,days]=await prisma.$transaction([
    prisma.marketingLink.findMany({orderBy:{createdAt:'asc'},take:MARKETING_MAX_LINKS}),
    prisma.$queryRaw<CountRow[]>`SELECT "slug" AS key,SUM("clicks")::bigint AS clicks FROM "MarketingDailyClick"
      WHERE "source"='' ${dayFilter} GROUP BY "slug"`,
    prisma.$queryRaw<CountRow[]>`SELECT "source" AS key,SUM("clicks")::bigint AS clicks FROM "MarketingDailyClick"
      WHERE "source"<>'' ${dayFilter} ${linkFilter} GROUP BY "source" ORDER BY clicks DESC,key LIMIT 30`,
    prisma.$queryRaw<CountRow[]>`SELECT "day" AS key,SUM("clicks")::bigint AS clicks FROM "MarketingDailyClick"
      WHERE "source"='' AND "day">=${recent} ${dayFilter} ${linkFilter} GROUP BY "day" ORDER BY "day"`
  ],{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  const bySlug=new Map(counts.map(row=>[row.key,Number(row.clicks)]));
  const total=slug?(bySlug.get(slug)??0):[...bySlug.values()].reduce((a,b)=>a+b,0);
  const sourceTotal=sources.reduce((sum,row)=>sum+Number(row.clicks),0);
  const resultSources=sources.map(row=>({source:row.key,clicks:Number(row.clicks)}));
  if(total>sourceTotal)resultSources.push({source:'remaining',clicks:total-sourceTotal});
  return {period,slug,total,links:links.map(link=>({slug:link.slug,label:link.label,url:marketingLinkUrl(link.slug),clicks:bySlug.get(link.slug)??0})),
    sources:resultSources,days:days.map(row=>({day:row.key,clicks:Number(row.clicks)})),checkedAt:now.toISOString()};
}
