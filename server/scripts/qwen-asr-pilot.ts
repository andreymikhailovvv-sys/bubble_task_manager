// Operator-only pilot. Run from server with npx tsx scripts/qwen-asr-pilot.ts.
import { readFile, stat, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { qwenConfig, transcribeQwenShort, submitQwenFile, queryQwenFile, QwenAsrError, QwenUsage, QwenSegment } from '../src/lib/qwen-asr.js';
const formats: Record<string,string> = { '.wav':'audio/wav', '.mp3':'audio/mpeg', '.mp4':'audio/mp4', '.m4a':'audio/m4a', '.webm':'audio/webm', '.ogg':'audio/ogg', '.opus':'audio/opus', '.flac':'audio/flac' };
async function save(result: { usage: QwenUsage; text: string; segments: QwenSegment[] }, path: string, started: number) {
  const { usage } = result;
  const report = { text: result.text, segments: result.segments, usage: { ...usage, providerCostNanoUsd: usage.providerCostNanoUsd.toString(), providerCostUsd: Number(usage.providerCostNanoUsd)/1e9 }, elapsedMs: Date.now()-started };
  await writeFile(path, JSON.stringify(report,null,2), { flag:'wx', mode:0o600 });
  console.info('Qwen ASR:', { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, audioSeconds: usage.durationSeconds, providerCostUsd: report.usage.providerCostUsd, credits: usage.estimatedCreditsMilli/1000, elapsedMs: report.elapsedMs, speakers: new Set(result.segments.map(s=>s.speakerId).filter(s=>s!==null)).size });
}
async function main() {
  const [mode, source, output] = process.argv.slice(2);
  if (!output || (mode !== 'short' && mode !== 'file' && mode !== 'resume')) throw new Error('Usage: short <local audio> <new report.json> | file - <new report.json> | resume <task-id> <new report.json>');
  // Refuse to submit paid work when the operator would overwrite a report.
  if (await stat(output).then(()=>true, error=>{ if(error.code==='ENOENT') return false; throw error; })) throw new Error('Report already exists.');
  const config = qwenConfig(), started = Date.now();
  if (mode === 'short') {
    const mimeType = formats[extname(source).toLowerCase()];
    if (!mimeType || (await stat(source)).size > 6*1024*1024) throw new Error('Unsupported or oversized sample.');
    await save(await transcribeQwenShort(config,{ buffer:await readFile(source), mimeType, diarize:true }),output,started);
    return;
  }
  const taskId = mode === 'resume' ? source : await (async () => {
    // The test URL is intentionally not accepted by any public HTTP route.
    // Use consented mono audio <= 120 minutes, with a temporary HTTPS signed URL.
    const seconds = Number(process.env.QWEN_TEST_AUDIO_SECONDS);
    const url = process.env.QWEN_TEST_AUDIO_URL;
    if (!url || !Number.isFinite(seconds) || seconds <= 0 || seconds > 7200) throw new Error('Set QWEN_TEST_AUDIO_URL and QWEN_TEST_AUDIO_SECONDS (1..7200).');
    return submitQwenFile(config,url);
  })();
  console.info('Task ID (save for resume without another paid submission):', taskId);
  for (let attempt=0;attempt<120;attempt++) {
    const result = await queryQwenFile(config,taskId);
    if (result.status === 'SUCCEEDED') { await save(result,output,started); return; }
    await sleep(5000);
  }
  throw new Error('Still running; resume with the existing task ID. Do not submit again.');
}
main().catch(error=>{ console.error(error instanceof QwenAsrError ? error.message : 'Pilot failed. Check arguments, local file permissions, configuration or saved task ID; do not blindly resubmit.'); process.exitCode=1; });
