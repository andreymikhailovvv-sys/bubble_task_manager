import test from 'node:test';
import assert from 'node:assert/strict';
import {writeOoxmlArchive} from '../src/services/ooxml-archive.js';
import {readWorkXlsxValues} from '../src/lib/work-google-xlsx.js';
import {parseGoogleConfig,parseGoogleRows,spreadsheetId} from '../src/lib/work-google-sheets.js';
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
