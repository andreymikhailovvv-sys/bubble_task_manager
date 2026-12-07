import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {writeOoxmlArchive} from '../src/services/ooxml-archive.js';
import {readWorkXlsxValues} from '../src/lib/work-google-xlsx.js';
import {parseGoogleConfig,parseGoogleRows,spreadsheetId,readGoogleValues} from '../src/lib/work-google-sheets.js';
function workbook(sheet:string,date1904=false){
 const entries:Record<string,string>={
 '[Content_Types].xml':'<Types/>',
 'xl/workbook.xml':'<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="'+(date1904?'1':'0')+'"/><sheets><sheet name="Декабрь &amp; экскурсии" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/styles.xml':'<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/></numFmts><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="20"/><xf numFmtId="22"/></cellXfs></styleSheet>',
 'xl/sharedStrings.xml':'<sst><si><r><t>Название </t></r><r><t>экскурсии</t></r></si><si><t>Экскурсовод</t></si><si><t>Обзорная &amp; космос</t></si></sst>',
 'xl/worksheets/sheet1.xml':sheet};
 return writeOoxmlArchive(Object.entries(entries).map(([name,value])=>({name,data:Buffer.from(value)})));
}
const tab='Декабрь & экскурсии';
const serial=(Date.UTC(2026,11,1)-Date.UTC(1899,11,30))/86400000;
test('read-only XLSX imports typed dates, times, shared strings, cached formulas, sparse and merged cells',()=>{
 const bytes=workbook('<worksheet><sheetData><row r="1"><c r="C1" s="1"><v>'+serial+'</v></c></row><row r="2"><c r="A2" s="2"><v>0.5</v></c><c r="B2" t="s"><v>0</v></c><c r="C2" t="s"><v>2</v></c><c r="D2" t="inlineStr"><is><t>Вторая</t></is></c></row><row r="3"><c r="B3" t="s"><v>1</v></c><c r="C3" t="str"><f>DO_NOT_EXECUTE()</f><v>Анна</v></c><c r="D3" t="inlineStr"><is><t>Иван</t></is></c></row></sheetData><mergeCells><mergeCell ref="C1:D1"/><mergeCell ref="A2:A3"/></mergeCells></worksheet>');
 const rows=readWorkXlsxValues(bytes,tab,'A1:H30');
 assert.deepEqual(rows,[['','','2026-12-01'],['12:00','Название экскурсии','Обзорная & космос','Вторая'],['','Экскурсовод','Анна','Иван']]);
 const cfg=parseGoogleConfig({mode:'grid',range:'A1:H30',month:'2026-12',firstRow:2,dateRow:1,firstColumn:'C',timeColumn:'A',labelColumn:'B',fields:{title:'Название экскурсии',guideMemberIds:'Экскурсовод'}});
 const parsed=parseGoogleRows(rows,cfg);assert.equal(parsed.blocking,false);assert.equal(parsed.records.length,2);assert.equal(parsed.records[1].startsAt,'2026-12-01T09:00:00.000Z');assert.equal(parsed.records[1].fields.guideMemberIds,'Иван');
 assert.throws(()=>readWorkXlsxValues(bytes,'нет такого листа','A1:H30'),/Доступные листы/);
 assert.throws(()=>readWorkXlsxValues(Buffer.from('not a zip'),tab,'A1:H30'));
});
test('XLSX honors 1904 epoch, range and merged date anchor above first data row',()=>{
 const d=(Date.UTC(2026,11,1)-Date.UTC(1904,0,1))/86400000;
 const bytes=workbook('<worksheet><sheetData><row r="1"><c r="A1" s="1"><v>'+d+'</v></c></row><row r="3"><c r="B3" s="3"><v>'+(d+0.5)+'</v></c><c r="C3" t="inlineStr"><is><t>Экскурсия</t></is></c><c r="Z3" t="inlineStr"><is><t>Вне диапазона</t></is></c></row></sheetData><mergeCells><mergeCell ref="A1:A3"/></mergeCells></worksheet>',true);
 const rows=readWorkXlsxValues(bytes,tab,'A1:C10');
 assert.deepEqual(rows,[['2026-12-01'],[],['','2026-12-01 12:00','Экскурсия']]);
 const cfg=parseGoogleConfig({mode:'records',range:'A1:C10',month:'2026-12',firstRow:3,dateColumn:'A',timeColumn:'B',fields:{title:'C'}});
 assert.equal(parseGoogleRows(rows,cfg).records[0].startsAt,'2026-12-01T09:00:00.000Z');
 assert.equal(spreadsheetId('https://drive.google.com/file/d/abcdefghijklmnopqrst/view'),'abcdefghijklmnopqrst');
 assert.equal(spreadsheetId('https://drive.google.com/open?id=abcdefghijklmnopqrst'),'abcdefghijklmnopqrst');
});

test('native Sheets stays on Sheets scope; XLSX uses separate read-only Drive scope and GET',async()=>{
 const originalFetch=globalThis.fetch,previous=process.env.WORK_GOOGLE_SHEETS_ACCOUNTS;
 const key=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey;
 process.env.WORK_GOOGLE_SHEETS_ACCOUNTS=JSON.stringify({test:{client_email:'xlsx-test@project.iam.gserviceaccount.com',private_key:key}});
 const calls:{url:string;method:string;scope?:string}[]=[];
 const bytes=workbook('<worksheet><sheetData><row r="1"><c r="A1" s="1"><v>'+serial+'</v></c></row><row r="2"><c r="B2" s="2"><v>0.5</v></c><c r="C2" t="inlineStr"><is><t>Экскурсия</t></is></c></row></sheetData></worksheet>');
 const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
 globalThis.fetch=async(input,init)=>{
  const url=String(input),method=init?.method??'GET',call:{url:string;method:string;scope?:string}={url,method};calls.push(call);
  if(url==='https://oauth2.googleapis.com/token'){
   const assertion=(init?.body as URLSearchParams).get('assertion')!;
   call.scope=JSON.parse(Buffer.from(assertion.split('.')[1],'base64url').toString('utf8')).scope;
   return json({access_token:'test-token',expires_in:3600});
  }
  if(url.startsWith('https://sheets.googleapis.com/'))return url.includes('native-sheet')?json({values:[['2026-12-01']]}):json({error:{message:'This operation is not supported for this document'}},400);
  if(url.startsWith('https://www.googleapis.com/drive/v3/files/')&&url.includes('alt=media'))return new Response(new Uint8Array(bytes));
  if(url.startsWith('https://www.googleapis.com/drive/v3/files/'))return json({mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',size:String(bytes.length)});
  throw new Error('Unexpected request');
 };
 try{
  const cfg=parseGoogleConfig({mode:'records',range:'A1:C10',month:'2026-12',firstRow:2,dateColumn:'A',timeColumn:'B',fields:{title:'C'}});
  assert.deepEqual(await readGoogleValues('test','native-sheet',tab,cfg),[['2026-12-01']]);
  assert.equal(calls.length,2);
  assert.equal(calls[0].scope,'https://www.googleapis.com/auth/spreadsheets.readonly');
  const rows=await readGoogleValues('test','office-file',tab,cfg);
  assert.equal(parseGoogleRows(rows,cfg).records.length,1);
  assert.equal(calls.filter(c=>c.scope==='https://www.googleapis.com/auth/drive.readonly').length,1);
  assert.equal(calls.filter(c=>c.url.includes('alt=media')).length,1);
  assert.ok(calls.filter(c=>c.url!=='https://oauth2.googleapis.com/token').every(c=>c.method==='GET'));
 }finally{
  globalThis.fetch=originalFetch;
  if(previous===undefined)delete process.env.WORK_GOOGLE_SHEETS_ACCOUNTS;else process.env.WORK_GOOGLE_SHEETS_ACCOUNTS=previous;
 }
});
