import type { Request } from 'express';

export const MARKETING_ORIGIN='https://planirovych.ru';
export const MARKETING_SLUG_PATTERN=/^[a-z0-9][a-z0-9-]{0,39}$/;
export const marketingLinkUrl=(slug:string)=>MARKETING_ORIGIN+'/r/'+slug;
export const marketingDay=(date=new Date())=>date.toISOString().slice(0,10);

// Save only a public-looking hostname, never path, query, credentials, or IP literals.
export function marketingReferrer(value:unknown):string {
  if(typeof value!=='string'||value.length>2048)return 'direct';
  try {
    const url=new URL(value);
    if(url.protocol!=='https:'&&url.protocol!=='http:')return 'direct';
    const host=url.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'');
    if(host==='planirovych.ru'||host.endsWith('.planirovych.ru'))return 'direct';
    if(host.length>120||!/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host))return 'direct';
    return host;
  }catch{return 'direct';}
}

// HEAD, known crawlers, previews, prefetch and fetch/XHR are not counted.
export function isMarketingNavigation(req:Pick<Request,'method'|'get'>):boolean {
  if(req.method!=='GET')return false;
  const agent=req.get('user-agent')??'';
  if(!agent||/bot\b|crawler|spider|preview|facebookexternalhit|facebot|telegrambot|discordbot|slackbot|whatsapp|curl\/|wget\/|headless|python-requests|linkedinbot|skypeuripreview|vkshare|yandex|bingpreview/i.test(agent)) {
    // Yandex Browser is not the Yandex crawler.
    if(!/YaBrowser\//i.test(agent)||/bot\b|crawler|spider|preview|headless/i.test(agent))return false;
  }
  if(/prefetch|prerender|preview/i.test((req.get('purpose')??'')+' '+(req.get('sec-purpose')??'')))return false;
  const mode=req.get('sec-fetch-mode'),dest=req.get('sec-fetch-dest');
  return (!mode||mode==='navigate')&&(!dest||dest==='document');
}
