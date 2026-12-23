import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file: string) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
test('web and Mini App share a five-minute recorder; duration is captured at stop, not upload', () => {
  const voice = read('client/src/components/VoiceInputButton.tsx');
  assert.match(voice, /MAX_RECORDING_SECONDS = 300/);
  assert.match(voice, /if \(elapsed >= MAX_RECORDING_SECONDS\) stop\(true\)/);
  assert.match(voice, /stoppedDurationRef.current = Math.min\(MAX_RECORDING_SECONDS/);
  assert.match(voice, /api.transcribeVoice\(\{ audioBase64: base64, mimeType, durationSeconds \}\)/);
  assert.match(voice, /audioBitsPerSecond: 64_000/);
});
test('Android recorder, system panel and transport all accept five minutes', () => {
  const root = 'android-app/app/src/main/java/ru/planirovych/app/';
  assert.match(read(root+'feature/home/AiChatVoiceInput.kt'), /if\(second>=300\)\{\s*finishRecording\(true\)/);
  assert.match(read(root+'planik/PlanikAssistantPanel.kt'), /if\(elapsed>=300\)/);
  assert.match(read(root+'data/repository/WorkspaceRepository.kt'), /durationSeconds<=300/);
});
test('iOS auto-submits at the limit and preserves interrupted clips', () => {
  const root = 'ios-app/Planirovych/';
  const voice = read(root+'NativeChatView.swift');
  assert.match(voice, /maxDuration: TimeInterval = 300/);
  assert.match(voice, /current.record\(forDuration: Self.maxDuration\)/);
  assert.match(voice, /if !recorder.isRecording \|\| elapsed >= Self.maxDuration \{[\s\S]*?self.isRecording = false/);
  assert.match(voice, /guard hasRecording, let location = fileURL/);
  assert.match(voice, /if voice.hasRecording \{/);
  assert.match(voice, /onChange\(of: voice.limitReached\)[\s\S]*?await sendVoice\(\)/);
  for (const file of ['NativeQuickActions.swift','NativeTaskAIChatView.swift','PlanikShortcutSheet.swift']) {
    assert.match(read(root+file), /disabled\(!recorder.hasRecording\)/);
  }
  for (const file of ['NativeQuickActions.swift','NativeTaskAIChatView.swift']) assert.match(read(root+file), /onChange\(of: recorder.limitReached\)[\s\S]*?if reached \{ send\(\)/);
  assert.match(read(root+'PlanikShortcutSheet.swift'), /if !recorder.isRecording \|\|[\s\S]*?submit\(\)/);
  assert.match(read(root+'NativeAPI.swift'), /min\(duration, ChatVoiceRecorder.maxDuration\)/);
});
