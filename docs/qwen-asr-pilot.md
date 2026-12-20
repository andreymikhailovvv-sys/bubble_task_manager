# Qwen ASR — owner-only pilot (PR 1)

## Timeweb: server environment only

Create a **pay-as-you-go** API key in [Alibaba Cloud Model Studio](https://modelstudio.console.alibabacloud.com/) in Singapore (International) and copy the matching Workspace ID (the portion before `.ap-southeast-1.maas.aliyuncs.com` in the workspace API Host).

```dotenv
DASHSCOPE_API_KEY=sk-REPLACE_WITH_KEY
DASHSCOPE_WORKSPACE_ID=llm-REPLACE_WITH_WORKSPACE_ID
QWEN_ASR_PILOT_USER_ID=REPLACE_WITH_YOUR_ACCOUNT_ID
```

The account ID is the authenticated internal `id` returned by `GET /api/auth/me` on the Planirovych website, not a Telegram ID or an email. Open that URL while logged into the right account; copy only the ID. Keep the key private. Do not remove any OpenAI environment variables. Leave the pilot ID unset until the owner explicitly agrees to send their test audio to Alibaba Cloud. Dedicated Singapore endpoint; no OpenAI proxy configuration is reused.

If the pilot ID is absent, every account continues using existing GPT transcription. The one configured account uses Qwen on the shared `/api/ai/audio/transcribe` endpoint (website, Mini App, Android, iOS clients that call this endpoint). A Qwen error is surfaced without automatic GPT fallback, so the same audio is not sent to two providers or billed twice. To revert, remove the pilot ID and redeploy/restart. Live voice and Telegram bot transcription are unchanged.

## Billing

The short model is pinned to `qwen-audio-3.1-asr-flash`; the long model is `qwen-audio-3.1-asr-flash-filetrans`. International pricing, USD 0.15 / 1M input and USD 0.47 / 1M output tokens, verified from Alibaba documentation 2026-12-20. The wallet conversion remains 600 nano-USD per millicredit. The normal two-minute/six-MB constraints remain. Use the existing conservative 16-credit reservation during the pilot and settle provider-reported input/output tokens, not client-reported duration. A provider failure or missing/malformed usage does not charge an invented estimate; the pilot operator may still incur provider expense if a completion was lost. Charges record Qwen in existing credit statistics, and usage events/logs record provider cost, elapsed time and duration when available. No raw speech, transcript, credentials or signed URL are logged by the web path. This is a canary, not a production commitment: inspect actual usage before reducing reserve or enabling general access.

## Operator-only file pilot

Requires Node/tsx in the server development environment. The script is intentionally not exposed through a web endpoint. Do not use real confidential meetings before verifying applicable consent/data-transfer requirements and provider policy. Use short consented test audio with the matching file format, preferably a mono recording.

```sh
cd server
npx tsx scripts/qwen-asr-pilot.ts short sample.m4a pilot-report.json
```

For a long meeting, set `QWEN_TEST_AUDIO_URL` to an expiring read-only HTTPS object-storage URL for a consented mono audio recording, and `QWEN_TEST_AUDIO_SECONDS` to its actual length (up to 7200 seconds). Do not use an unrestricted public bucket or paste signed URLs into logs/PRs. The script submits exactly one asynchronous job and prints its task ID. Report file is created locally with restrictive permissions (new files only); delete it after testing.

```sh
npx tsx scripts/qwen-asr-pilot.ts file - long-report.json
# If still pending, resume the existing job rather than making a paid duplicate:
npx tsx scripts/qwen-asr-pilot.ts resume TASK_ID long-report.json
```

Long-file script calls are billed by Alibaba directly; they deliberately do not debit a Planirovych account. JSON includes transcript, timed speaker segments, token counts, provider USD cost and elapsed time. It does not create tasks, store audio in the application's database, or implement a production meeting screen. Job identity, storage quotas, durable background queue and deletion policy are future work.

## Acceptance checks

- Compare same consented short Russian samples under GPT (pilot off) and Qwen (pilot on), across iOS M4A, Android MP4, and web WebM. Verify numbers, dates, terms, and names.
- Check normal user unaffected; verify an incorrectly configured key shows a clear error with no second provider call; verify wallet debits match returned usage and logs, including empty speech.
- Test long mono meeting with 2–5 speakers; check clear speech, overlap, timestamps, speaker swaps, and final cost. Test interrupted polling and resume.
- Reconcile provider dashboard costs including any failed calls; adjust rates/reserve before wider rollout.
- Only after this pilot: implement mobile recorder, private temporary S3 signed URLs, bounded persistent jobs, separate minute quota, GPT extraction, existing proposal chips and meeting history. Do not assume the initial cost projection is guaranteed.

Docs: [API key](https://www.alibabacloud.com/help/en/model-studio/get-api-key) · [Short ASR](https://www.alibabacloud.com/help/en/model-studio/qwen-audio-asr-http-api) · [Filetrans](https://www.alibabacloud.com/help/en/model-studio/qwen-audio-asr-filetrans-http-api) · [Pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing).
