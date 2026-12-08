import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {socialMonthWeeks,socialMonday,shiftSocialMonth} from '../../client/src/lib/workSocialCalendar.js';
test('month grid includes complete weeks even across year boundary',()=>{
 assert.equal(socialMonthWeeks('2027-01')[0][0],'2026-12-28');
 assert.equal(socialMonthWeeks('2027-01').at(-1)?.at(-1),'2027-01-31');
 assert.equal(socialMonday('2026-12-08'),'2026-12-07');
 assert.equal(shiftSocialMonth('2026-12',1),'2027-01');
});
test('module is integrated with tenant tabs, settings, and permissions',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [shell,settings,company,role,admin]=await Promise.all(['BusinessApp.tsx','WorkModuleSettings.tsx','WorkCompanyView.tsx','WorkConfigurationPanel.tsx','AdminPage.tsx'].map(read));
 assert.match(shell,/id: 'social'/);
 assert.match(settings,/social\.read/);
 assert.match(company,/WorkSocialView organizationId=\{id\}/);
 assert.match(role,/social\.review/);
 assert.match(admin,/'social'/);
});
