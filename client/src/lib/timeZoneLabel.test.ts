import test from 'node:test';
import assert from 'node:assert/strict';
import {timeZoneLabel} from './timeZoneLabel';
test('zone labels show Moscow-relative offset for the actual date',()=>{
 const winter=new Date('2026-12-16T12:00:00Z'),summer=new Date('2026-07-16T12:00:00Z');
 assert.equal(timeZoneLabel('Europe/Moscow',winter),'Europe/Moscow (МСК+0)');
 assert.equal(timeZoneLabel('Asia/Yekaterinburg',winter),'Asia/Yekaterinburg (МСК+2)');
 assert.equal(timeZoneLabel('Europe/Berlin',winter),'Europe/Berlin (МСК−2)');
 assert.equal(timeZoneLabel('Europe/Berlin',summer),'Europe/Berlin (МСК−1)');
 assert.equal(timeZoneLabel('Asia/Kolkata',winter),'Asia/Kolkata (МСК+2:30)');
 assert.equal(timeZoneLabel('Invalid/Zone',winter),'Invalid/Zone');
});
