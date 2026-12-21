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

test('calendar results reach the next model round before the task proposal',async()=>{
  const {runAiChatToolLoop}=await import('../src/services/ai-chat-tools.service.js');
  const device=createDeviceTools('me',{owner:'me',groups:['CALENDAR']},event=>{
    const {id,owner}=event as {id:string;owner:string};
    acceptDeviceResult(owner,{id,owner,result:{items:[{title:'Планёрка'}]}});
  })!;
  const calls:string[]=[];
  const result=await runAiChatToolLoop({
    initialInput:[{role:'user',content:'Перенеси встречу с телефона в задачи'}],
    request:async input=>{
      if(!calls.length)return {output:[{type:'function_call',name:'android_device',arguments:'{"kind":"events"}',call_id:'1'}]};
      if(calls.length===1){
        assert.match(JSON.stringify(input.at(-1)),/Планёрка/);
        return {output:[{type:'function_call',name:'task_actions',arguments:'{}',call_id:'2'}]};
      }
      return {output:[],output_text:'Подтвердите изменение'};
    },
    executeTool:async(name,args)=>{
      calls.push(name);
      return name==='android_device'?device.execute(args):{ok:true};
    }
  });
  assert.equal(result.answer,'Подтвердите изменение');
  assert.deepEqual(calls,['android_device','task_actions']);
});

test('archive automatically fetches all 44 matches without confusing them with pending work',async()=>{
  const offsets:number[]=[];
  const device=createDeviceTools('me',{owner:'me',groups:[],version:2},event=>{
    const {id,owner,args:{offset}}=event as {id:string;owner:string;args:{offset:number}};
    offsets.push(offset);
    const items=Array.from({length:Math.min(16,44-offset)},(_,i)=>offset+i);
    acceptDeviceResult(owner,{id,owner,result:{ok:true,offset,found:44,loaded:offset+items.length,items}});
  })!;
  const result=await device.execute({kind:'notifications',target:'',offset:17});
  assert.deepEqual(offsets,[0,16,32]);
  assert.equal(result.complete,true);
  assert.deepEqual(result.items,Array.from({length:44},(_,i)=>i));
});

test('large searches reduce completed pages and report partial coverage at budget limit',async()=>{
  const device=createDeviceTools('me',{owner:'me',groups:[],version:2},event=>{
    const {id,owner,args:{offset}}=event as {id:string;owner:string;args:{offset:number}};
    acceptDeviceResult(owner,{id,owner,result:{ok:true,offset,found:10,loaded:offset+1,items:['a'.repeat(16000)]}});
  })!;
  let rounds=0;
  const result=await device.execute({kind:'notifications'},async()=>++rounds===1?'первая часть':null);
  assert.equal(result.complete,false);
  assert.equal(result.loaded,8);
  assert.deepEqual(result.summaries,['первая часть']);
});

test('contact lookups require a new client and the phone group',async()=>{
  for(const [version,groups,enabled] of [[2,['PHONE'],false],[3,[],false],[3,['PHONE'],true]] as const){
    const device=createDeviceTools('me',{owner:'me',groups,version},event=>{
      const {id,owner}=event as {id:string;owner:string};
      acceptDeviceResult(owner,{id,owner,result:{ok:true,matches:[]}});
    })!;
    assert.equal(device.tools[0].parameters.properties.kind.enum.includes('contacts'),enabled);
    assert.equal((await device.execute({kind:'contacts',target:'Оля'})).ok,enabled);
    assert.equal(device.privateRead,enabled);
  }
});
