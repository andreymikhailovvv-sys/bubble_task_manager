import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptDeviceResult,createDeviceTools} from '../src/services/android-device-tools.service.js';

test('device tools require matching Android account and enabled groups',async()=>{
  for(const config of [undefined,{owner:'other',groups:['PHONE']}]){
    assert.equal(createDeviceTools('me',config,()=>{}),undefined);
  }
  const device=createDeviceTools('me',{owner:'me',groups:['CLOCK','SETTINGS']},()=>assert.fail())!;
  const kinds=device.tools[0].parameters.properties.kind.enum;
  assert.ok(kinds.includes('timer'));
  for(const kind of ['dial','settings','volume','event']){
    assert.ok(!kinds.includes(kind));
    assert.equal((await device.execute({kind})).ok,false);
  }
});

test('scoped, one-time replies, no unsolicited archive upload',async()=>{
  const stream:unknown[]=[];
  const device=createDeviceTools('me',{owner:'me',groups:[]},event=>stream.push(event))!;
  assert.equal(stream.length,0);
  const pending=device.execute({kind:'notifications',target:'кофе'});
  assert.equal(device.privateRead,true);
  const body={id:(stream[0] as {id:string}).id,owner:'me',result:{ok:true}};
  assert.equal(acceptDeviceResult('other',{...body,owner:'other'}),false);
  assert.equal(acceptDeviceResult('me',{...body,result:{text:'x'.repeat(25000)}}),false);
  assert.equal(acceptDeviceResult('me',body),true);
  assert.equal(acceptDeviceResult('me',body),false);
  assert.deepEqual(await pending,{ok:true});
});
