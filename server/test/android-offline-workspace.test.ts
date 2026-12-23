import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root='../../android-app/app/src/main/';
const read=(path:string)=>readFileSync(new URL(root+path,import.meta.url),'utf8');
const kotlin='java/ru/planirovych/app/';
test('offline planner uses private atomic persistent snapshots, not HTTP cache or anonymous data',()=>{
    const store=read(kotlin+'data/repository/OfflineWorkspace.kt');
    assert.match(store,/AtomicFile\(File\(context.noBackupFilesDir/);
    assert.match(store,/file.finishWrite\(output\)/);
    assert.match(store,/file.failWrite\(output\)/);
    assert.match(store,/allowOffline && !online\(\).*current\(\).user/);
    assert.match(store,/user.id!=current\(\).user.id/);
    assert.match(store,/file.delete\(\)/);
    assert.match(read('AndroidManifest.xml'),/android.permission.ACCESS_NETWORK_STATE/);
});
test('offline changes use server endpoints and a persisted attempt marker; online API logic stays intact',()=>{
    const store=read(kotlin+'data/repository/OfflineWorkspace.kt');
    for(const method of ['createTask','updateTask','deleteTask','createNote','updateNote','deleteNote']){
        assert.match(store,new RegExp('api\\.'+method+'\\('));
    }
    assert.match(store,/if\(op.sent\)\{issue/);
    assert.ok(store.indexOf('op.copy(sent=true)')<store.indexOf('val serverId=if(op.kind'));
    assert.match(store,/changedRemotely\(before,remote,body\)/);
    assert.match(store,/rewriteOfflineIds\(op.body,s.aliases\)/);
    assert.match(store,/setRequiredNetworkType\(NetworkType.CONNECTED\)/);
    assert.match(store,/Result.retry\(\)/);
});
test('workspace opens offline and warms notes; synchronization refreshes visible UI',()=>{
    const vm=read(kotlin+'feature/home/HomeViewModel.kt');
    assert.match(vm,/repository.workspaceSession\(\) to repository.loadWorkspace\(\)/);
    assert.match(vm,/status.generation!=lastGeneration/);
    assert.match(vm,/loadNotes\(\).join\(\)/);
    assert.match(read(kotlin+'feature/home/ModernWorkspace.kt'),/OfflineWorkspaceStatus\(state,vm\)/);
});
