import {createHash,createSign,createPrivateKey} from 'node:crypto';
import {validShiftDay} from './work-shifts.js';
import {readWorkXlsxValues} from './work-google-xlsx.js';
export class GoogleSheetError extends Error{}
const fail=(s:string):never=>{throw new GoogleSheetError(s);};
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const clean=(v:unknown)=>typeof v==='string'?v.trim():'';
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const GOOGLE_FIELDS=['title','customerName','customerPhone','participantDetails','paymentItemId','paymentComment','transport','notes','guideMemberIds','recordedByMemberId'] as const;
type Field=typeof GOOGLE_FIELDS[number];
export type GoogleConfig={mode:'records'|'grid';range:string;month:string;firstRow:number;dateColumn:string;timeColumn:string;idColumn:string;dateRow:number;firstColumn:string;labelColumn:string;fields:Partial<Record<Field,string>>};
export function spreadsheetId(v:unknown){
 const s=clean(v);if(/^[A-Za-z0-9_-]{20,128}$/.test(s))return s;
 const m=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,128})(?:[/?#]|$)/.exec(s)??/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,128})(?:[/?#]|$)/.exec(s);
 if(m)return m[1];
 try{const u=new URL(s),id=u.searchParams.get('id');return u.origin==='https://drive.google.com'&&u.pathname==='/open'&&id&&/^[A-Za-z0-9_-]{20,128}$/.test(id)?id:null;}catch{return null;}
}
export function normalizeGoogleLabel(s:string){return s.normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[\s\u200B\uFEFF]+/g,' ').replace(/[\s:：]+$/g,'').trim();}
function col(s:string){return /^[A-Z]{1,3}$/.test(s)?[...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1:-1;}
export function parseGoogleConfig(v:unknown):GoogleConfig{
 const b=obj(v),mode=b.mode;
 if(mode!=='records'&&mode!=='grid')return fail('Выберите формат таблицы');
 const range=clean(b.range).toUpperCase(),m=/^A1:([A-Z]{1,3})([1-9]\d{0,3})$/.exec(range);
 if(!m||Number(m[2])>2000||(col(m[1])+1)*Number(m[2])>100000)return fail('Диапазон от A1, максимум 2000 строк и 100000 ячеек');
 const maxCol=col(m[1]),maxRow=Number(m[2]);
 const column=(v:unknown,optional=false)=>{const s=clean(v).toUpperCase();if(optional&&!s)return '';if(col(s)<0||col(s)>maxCol)return fail('Некорректная буква столбца');return s;};
 const row=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=maxRow?v:fail('Некорректный номер строки');
 const month=clean(b.month);if(month&&!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))return fail('Месяц в формате ГГГГ-ММ');
 const fields:GoogleConfig['fields']={};
 for(const [k,v] of Object.entries(obj(b.fields))){if(!GOOGLE_FIELDS.includes(k as Field))return fail('Неизвестное поле');const s=clean(v);if(!s)continue;if(s.length>120)return fail('Слишком длинная метка');fields[k as Field]=mode==='records'?column(s):s;}
 if(!fields.title)return fail('Укажите поле названия экскурсии');
 if(new Set(Object.values(fields).map(s=>mode==='grid'?normalizeGoogleLabel(s):s)).size!==Object.values(fields).length)return fail('Одно поле источника сопоставлено дважды');
 const dateColumn=mode==='records'?column(b.dateColumn):'',timeColumn=column(b.timeColumn),idColumn=mode==='records'?column(b.idColumn,true):'',firstRow=row(b.firstRow),dateRow=mode==='grid'?row(b.dateRow):1,firstColumn=mode==='grid'?column(b.firstColumn):'',labelColumn=mode==='grid'?column(b.labelColumn):'';
 if(mode==='records'&&new Set([dateColumn,timeColumn,...(idColumn?[idColumn]:[]),...Object.values(fields)]).size!==2+Number(!!idColumn)+Object.values(fields).length)return fail('Дата, время, ID и поля должны быть в разных столбцах');
 if(mode==='grid'&&(dateRow>=firstRow||col(timeColumn)>=col(firstColumn)||col(labelColumn)>=col(firstColumn)||timeColumn===labelColumn))return fail('Проверьте строки заголовков и служебные столбцы сетки');
 return {mode,range,month,firstRow,dateColumn,timeColumn,idColumn,dateRow,firstColumn,labelColumn,fields};
}
type Account={client_email:string;private_key:string};
export type GoogleConfigIssue='ENV_MISSING'|'INVALID_JSON'|'INVALID_ROOT'|'ORGANIZATION_MISSING'|'INVALID_ACCOUNT'|'INVALID_EMAIL'|'INVALID_KEY'|'DUPLICATE_EMAIL';
type AccountInspection={account:Account;issue:null}|{account:null;issue:GoogleConfigIssue};
export function inspectGoogleAccount(organizationId:string,raw=process.env.WORK_GOOGLE_SHEETS_ACCOUNTS):AccountInspection{
 const failure=(issue:GoogleConfigIssue):AccountInspection=>({account:null,issue});
 if(!raw?.trim())return failure('ENV_MISSING');
 let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return failure('INVALID_JSON');}
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return failure('INVALID_ROOT');
 const all=obj(parsed);
 if(!Object.prototype.hasOwnProperty.call(all,organizationId))return failure('ORGANIZATION_MISSING');
 const value=all[organizationId];if(!value||typeof value!=='object'||Array.isArray(value))return failure('INVALID_ACCOUNT');
 const a=obj(value),email=clean(a.client_email),key=clean(a.private_key).replace(/\\n/g,'\n');
 if(!/^[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+\.iam\.gserviceaccount\.com$/.test(email))return failure('INVALID_EMAIL');
 if(!key.includes('BEGIN PRIVATE KEY')||!key.includes('END PRIVATE KEY'))return failure('INVALID_KEY');
 try{if(createPrivateKey(key).asymmetricKeyType!=='rsa')return failure('INVALID_KEY');}catch{return failure('INVALID_KEY');}
 if(Object.entries(all).some(([org,other])=>org!==organizationId&&clean(obj(other).client_email).toLowerCase()===email.toLowerCase()))return failure('DUPLICATE_EMAIL');
 return {account:{client_email:email,private_key:key},issue:null};
}
export function googleAccount(organizationId:string):Account|null{return inspectGoogleAccount(organizationId).account;}
const cache=new Map<string,{key:string;token:string;expires:number}>();
async function responseBytes(response:Response,limit:number){
 if(!response.ok){if(response.status===403||response.status===404)return fail('Нет доступа к таблице или листу. Проверьте ссылку и права просмотра.');if(response.status===429)return fail('Google ограничил частоту запросов. Повторите позже.');return fail('Google API недоступен или отклонил запрос ('+response.status+')');}
 const reader=response.body?.getReader();if(!reader)return fail('Пустой ответ Google');
 let size=0;const chunks:Uint8Array[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();return fail('Ответ Google слишком большой');}chunks.push(value);}}finally{reader.releaseLock();}
 return Buffer.concat(chunks);
}
async function jsonResponse(response:Response,limit:number){const bytes=await responseBytes(response,limit);try{return obj(JSON.parse(bytes.toString('utf8')));}catch{return fail('Некорректный ответ Google');}}
const SHEETS_SCOPE='https://www.googleapis.com/auth/spreadsheets.readonly';
const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.readonly';
async function tokenFor(a:Account,scope=SHEETS_SCOPE){
 const cacheId=a.client_email+'|'+scope,key=hash(a.private_key),cached=cache.get(cacheId),now=Date.now();
 if(cached?.key===key&&cached.expires>now+60000)return cached.token;
 const enc=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const assertion=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iss:a.client_email,scope,aud:'https://oauth2.googleapis.com/token',iat:Math.floor(now/1000),exp:Math.floor(now/1000)+3600});
 let signed:string;try{signed=assertion+'.'+createSign('RSA-SHA256').update(assertion).end().sign(a.private_key).toString('base64url');}catch{return fail('Некорректный ключ сервисного аккаунта');}
 const data=await jsonResponse(await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:signed}),signal:AbortSignal.timeout(15000)}),65536);
 if(typeof data.access_token!=='string')return fail('Google не выдал токен доступа');
 if(cache.size>=1000)cache.clear();cache.set(cacheId,{key,token:data.access_token,expires:now+Math.min(Number(data.expires_in)||3600,3600)*1000});return data.access_token;
}
const XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const GOOGLE_MIME='application/vnd.google-apps.spreadsheet';
async function driveXlsxValues(a:Account,spreadsheet:string,sheet:string,config:GoogleConfig,original:Response){
 const token=await tokenFor(a,DRIVE_SCOPE),headers={Authorization:'Bearer '+token};
 const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(spreadsheet);
 const metadata=await fetch(url+'?fields=id,mimeType,size,trashed&supportsAllDrives=true',{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(metadata.status===403){await metadata.body?.cancel();return fail('Google Drive не дал доступ к файлу. Включите Google Drive API в проекте и проверьте доступ «Читатель» к оригиналу.');}
 const info=await jsonResponse(metadata,65536);
 if(info.mimeType===GOOGLE_MIME)return jsonResponse(original,8*1024*1024).then(()=>fail('Google Таблица отклонила запрос. Проверьте имя листа и диапазон.'));
 await original.body?.cancel();
 if(info.trashed===true)return fail('Исходный файл находится в корзине Google Drive.');
 if(info.mimeType!==XLSX_MIME)return fail('Поддерживаются нативные Google Таблицы и Excel .xlsx; другой формат файла не поддерживается.');
 const max=8*1024*1024;if(Number(info.size)>max)return fail('Excel-файл превышает лимит 8 МБ.');
 const response=await fetch(url+'?alt=media&supportsAllDrives=true',{headers,redirect:'error',signal:AbortSignal.timeout(30000)});
 const bytes=await responseBytes(response,max);
 try{return readWorkXlsxValues(bytes,sheet,config.range);}catch(e){return fail(e instanceof TypeError?e.message:'Не удалось безопасно прочитать Excel-файл.');}
}
export async function readGoogleValues(organizationId:string,spreadsheet:string,sheet:string,config:GoogleConfig){
 const a=googleAccount(organizationId);if(!a)return fail('Администратор сервиса ещё не настроил отдельный Google-аккаунт для этой организации');
 const token=await tokenFor(a),range="'"+sheet.replace(/'/g,"''")+"'!"+config.range;
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(spreadsheet)+'/values/'+encodeURIComponent(range)+'?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE';
 const response=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
 // Sheets API returns 400 for an Office document. Confirm its actual MIME
 // using Drive before downloading; never silently treat an arbitrary file as XLSX.
 if(response.status===400){
  try{return await driveXlsxValues(a,spreadsheet,sheet,config,response);}finally{await response.body?.cancel().catch(()=>{});}
 }
 const data=await jsonResponse(response,8*1024*1024);
 const values=data.values??[];if(!Array.isArray(values)||values.some(r=>!Array.isArray(r)))return fail('Некорректная таблица Google');
 return values.map(r=>(r as unknown[]).map(v=>String(v??'').trim()));
}
function date(s:string,month:string){
 s=s.normalize('NFKC').trim().replace(/^(?:понедельник|вторник|среда|четверг|пятница|суббота|воскресенье|пн|вт|ср|чт|пт|сб|вс)[,\s]+/i,'').replace(/,\s*(?:понедельник|вторник|среда|четверг|пятница|суббота|воскресенье|пн|вт|ср|чт|пт|сб|вс)$/i,'').trim();
 const iso=/^(20\d\d)-(\d{2})-(\d{2})(?:\s+(?:[а-яё]{2,12}|\d{2}:\d{2}(?::\d{2})?))?$/i.exec(s);if(iso){const d=iso.slice(1,4).join('-');return validShiftDay(d)?d:null;}
 const m=/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|20\d\d))?\.?(?:\s*\(?[а-яё]{2,12}\)?)?$/i.exec(s);
 if(m){const y=m[3]?(m[3].length===2?'20'+m[3]:m[3]):month.slice(0,4);const d=y+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');return validShiftDay(d)?d:null;}
 const names=['январ','феврал','март','апрел','мая','июн','июл','август','сентябр','октябр','ноябр','декабр'];
 const named=/^(\d{1,2})\s+([а-яё]+)(?:\s+(20\d\d))?(?:\s.*)?$/i.exec(s);
 if(named){const i=names.findIndex((n,i)=>i===4?/^(май|мая)$/i.test(named[2]):named[2].toLowerCase().startsWith(n)),d=(named[3]??month.slice(0,4))+'-'+String(i+1).padStart(2,'0')+'-'+named[1].padStart(2,'0');return i>=0&&validShiftDay(d)?d:null;}
 if(month&&/^\d{1,2}$/.test(s)){const d=month+'-'+s.padStart(2,'0');return validShiftDay(d)?d:null;}return null;
}
function time(day:string,s:string){
 s=s.normalize('NFKC').replace(/[\u200B\uFEFF]/g,'').trim().replace(/^\d{4}-\d{2}-\d{2}[T ](?=\d{2}:\d{2})/,'').replace(/\s*(?:мск|ч\.?|час(?:ов|а)?)$/i,'').trim();
 const m=/^(\d{1,2})[:.](\d{2})(?::00)?(?:\s*[-–—]\s*(\d{1,2})[:.](\d{2})(?::00)?)?$/.exec(s);
 if(!m||+m[1]>23||+m[2]>59||m[3]&&(+m[3]>23||+m[4]>59))return null;
 const start=+m[1]*60+ +m[2],end=m[3]?+m[3]*60+ +m[4]:start+60;
 if(end<=start||end>1440)return null;
 const ms=Date.parse(day+'T00:00:00+03:00');return {startsAt:new Date(ms+start*60000).toISOString(),endsAt:new Date(ms+end*60000).toISOString()};
}
export type GoogleRecord={key:string;fingerprint:string;label:string;startsAt:string;endsAt:string;fields:Partial<Record<Field,string>>};
export function googleGridLabels(values:string[][],c:GoogleConfig){
 const found=new Map<string,{text:string;firstRow:number;count:number}>();
 const labelCol=col(c.labelColumn);
 for(let r=c.firstRow-1;r<values.length;r++){
  const text=values[r]?.[labelCol]?.trim()??'',key=normalizeGoogleLabel(text);
  if(!key||text.length>120)continue;
  const old=found.get(key);if(old)old.count++;else if(found.size<150)found.set(key,{text,firstRow:r+1,count:1});
 }
 return [...found.values()];
}
export function parseGoogleRows(values:string[][],c:GoogleConfig){
 const records:GoogleRecord[]=[],issues:string[]=[],seen=new Set<string>();let issueCount=0,blocking=false;
 const problem=(s:string,fatal=false)=>{issueCount++;if(fatal)blocking=true;if(issues.length<20)issues.push(s);};
 const cell=(r:number,k:number)=>values[r]?.[k]?.trim()??'';
 const add=(day:string|null,t:string,fields:GoogleRecord['fields'],label:string,stable:string,lane='')=>{
  const title=fields.title??'';if(!title)return;
  const times=day?time(day,t):null;if(!day){problem(label+': дата не распознана — проверьте столбец/строку дат и месяц');return;}if(!times){problem(label+': время не распознано — ожидается ЧЧ:ММ или ЧЧ:ММ–ЧЧ:ММ');return;}if(title.length<2||title.length>240){problem(label+': название должно содержать 2–240 символов');return;}
  if(c.idColumn&&!stable){problem(label+': отсутствует ID записи');return;}
  const key=hash(stable||[times.startsAt,title.toLocaleLowerCase('ru-RU'),lane]);if(seen.has(key)){problem(label+': повторяющийся ID или запись с одинаковыми временем и названием',true);return;}seen.add(key);
  records.push({key,fingerprint:hash([times,fields]),label,...times,fields});
 };
 if(c.mode==='records'){
  let day:string|null=null;
  for(let r=0;r<c.firstRow-1;r++){const d=cell(r,col(c.dateColumn));if(d)day=date(d,c.month);}
  for(let r=c.firstRow-1;r<values.length;r++){
   const d=cell(r,col(c.dateColumn));if(d)day=date(d,c.month);
   const fields:GoogleRecord['fields']={};for(const [k,v] of Object.entries(c.fields))fields[k as Field]=cell(r,col(v));
   add(day,cell(r,col(c.timeColumn)),fields,'Строка '+(r+1),c.idColumn?cell(r,col(c.idColumn)):'');
  }
 }else{
  const dates:{column:number;day:string|null;lane:number}[]=[];let day:string|null=null,lane=0;
  const width=Math.max(0,...values.map(r=>r.length));
  for(let k=col(c.firstColumn);k<width;k++){const d=cell(c.dateRow-1,k);if(d){const next=date(d,c.month);if(next!==day)lane=0;day=next;}dates.push({column:k,day,lane:lane++});}
  const labels=new Map(Object.entries(c.fields).map(([k,v])=>[normalizeGoogleLabel(v),k as Field]));
  const available=new Set(googleGridLabels(values,c).map(v=>normalizeGoogleLabel(v.text)));
  for(const name of labels.keys())if(!available.has(name))problem('Не найдена метка параметра «'+name+'» в столбце '+c.labelColumn+'. Укажите текст параметра, а не адрес ячейки.',true);
  let block:{t:string;rows:Map<Field,number>;start:number}|null=null,currentTime='';
  const flush=()=>{if(!block)return;const b=block;for(const d of dates){const fields:GoogleRecord['fields']={};for(const k of Object.keys(c.fields) as Field[])fields[k]=b.rows.has(k)?cell(b.rows.get(k)!,d.column):'';add(d.day,b.t,fields,'Строка '+(b.start+1)+', столбец '+(d.column+1), '',String(d.lane));}};
  for(let r=c.firstRow-1;r<values.length;r++){
   const t=cell(r,col(c.timeColumn));if(t&&t!==currentTime){flush();block={t,rows:new Map(),start:r};currentTime=t;}
   const field=labels.get(normalizeGoogleLabel(cell(r,col(c.labelColumn))));
   if(field&&block){if(block.rows.has(field)){problem('Строка '+(r+1)+': повторная метка в одном временном блоке. Проверьте столбец времени и границы блока.',true);}else block.rows.set(field,r);}
   else if(field&&!block)problem('Строка '+(r+1)+': нет времени блока. Проверьте первую строку и столбец времени.',true);
  }flush();
 }
 if(records.length>2000)return fail('Более 2000 записей. Сократите диапазон.');
 if(!records.length){blocking=true;if(!issueCount)problem('Не найдено ни одной экскурсии. Проверьте диапазон, первую строку и сопоставление названия.',true);}
 return {records,issues,issueCount,blocking,scannedRows:values.length};
}
