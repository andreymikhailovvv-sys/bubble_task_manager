import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const read=(name:string)=>readFileSync(new URL('../../ios-app/Planirovych/'+name,import.meta.url),'utf8');

test('floating plus menus share an explicit circular touch area, even while busy',()=>{
 const quick=read('NativeQuickActions.swift');
 assert.match(quick,/Menu\(content: actions\)[\s\S]*?\.contentShape\(\.interaction, Circle\(\)\)/);
 assert.match(quick,/\.disabled\(blocked\)\s*if blocked \{[\s\S]*?\.contentShape\(\.interaction, Circle\(\)\)\s*\.onTapGesture \{\}/);
 assert.match(read('RemoteWorkspaceView.swift'),/NativeQuickActionMenu\(diameter: 58, blocked: quickAIWaiting \|\| session\.isWorking\)/);
 assert.match(read('NativeEconomicView.swift'),/NativeQuickActionMenu\(diameter: 59, blocked: awaitingVoice \|\| isSaving\)/);
});
