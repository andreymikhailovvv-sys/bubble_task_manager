import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const android='android-app/app/src/main/java/ru/planirovych/app/feature/home/';

test('proposal displays have a clean projection separate from editable descriptions',()=>{
  assert.match(read('server/src/services/ai-task-proposal.service.ts'),/descriptionPreview:proposalPreviewText/);
  assert.match(read('client/src/components/AiTaskProposalCard.tsx'),/proposalDescriptionPreview\(item\)/);
  assert.match(read('client/src/TestPageProposalCards.tsx'),/proposalDescriptionPreview\(item\)/);
  assert.match(read(android+'NativeAiTaskProposalCard.kt'),/item.pText\("descriptionPreview"\)/);
  assert.match(read('android-app/app/src/main/java/ru/planirovych/app/planik/PlanikPanelProposalCards.kt'),/proposalPreviewText\(description\)/);
  assert.match(read('ios-app/Planirovych/NativeAIProposalChip.swift'),/operation.descriptionPreview/);
});
test('Android chats keep navigation and monitoring, not model selection',()=>{
  const general=read(android+'NativeGeneralAiChat.kt'), task=read(android+'NativeTaskAiChat.kt');
  for(const chat of [general,task]) assert.doesNotMatch(chat,/modelMenu|modelOptions|МОДЕЛЬ ИИ/);
  assert.match(general,/Проекты/);
  assert.match(task,/aiMonitoringEnabled/);
  assert.match(read(android+'AiChatVoiceInput.kt'),/finishRecording\(true\)/);
  assert.match(read(android+'NativePlannerAchievements.kt'),/habits-all-\$key.*Все привычки на сегодня выполнены!/);
  assert.ok(Number(read('android-app/app/build.gradle.kts').match(/versionCode = (\d+)/)?.[1]) >= 42);
});
