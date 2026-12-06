# Alex voice on Workers AI

Alex (the virtual employee for client meetings) speaks and listens on free Cloudflare Workers AI models through the `AI` binding. No third-party key is needed. xAI realtime voice is still used when `XAI_API_KEY` is set (or pin `AI_VOICE_PROVIDER`).

## Models (checked against developers.cloudflare.com/workers-ai/models, December 2026)

| Step | Model | Cost (neurons) |
| --- | --- | --- |
| Speech to text | `@cf/openai/whisper-large-v3-turbo` | ~47 per audio minute |
| Reply | `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, fallback `@cf/meta/llama-3.1-8b-instruct-fast` | ~30-60 per turn |
| Text to speech | `@cf/deepgram/aura-1` (voice `asteria`, MP3) | ~1.36 per character |

`@cf/myshell-ai/melotts` is deprecated, and Aura-2 costs twice as much per character, so Aura-1 is used. Nova-3 STT costs about ten times more than Whisper turbo.

## Flow

1. `POST /api/meet/start` returns `provider: "workers"`, the disclosure line and `caps.maxMinutes`.
2. The browser plays the disclosure (`POST /api/meet/voice/speak {disclosure:true}`, cached in KV, not interruptible).
3. Browser VAD records each utterance (700 ms silence ends a turn, 15 s max) and sends a 16 kHz WAV to `POST /api/meet/voice/turn` (headers `x-meeting-id`, `x-meeting-secret`). The server transcribes, grounds the reply in the knowledge base and published USD ranges, runs the build-question and price guards, and returns `{heard, reply, sayId, parts}`. Audio is never stored.
4. The browser fetches each reply part from `/api/meet/voice/speak {sayId, part}` and plays them in order. Only text Alex just said can be spoken. Talking over Alex stops playback (barge-in).
5. `POST /api/meet/end` writes minutes and a summary. Workers AI meetings record `cost_cents: 0`.

## Limits (free tier)

- Daily budget: `MEET_AI_NEURONS_DAILY` (default 8,000 of the account's free 10,000 per UTC day, shared with the rest of the site). A typical turn costs about 300-450 neurons, mostly speech, so expect roughly 15-25 spoken turns a day. When it runs out, Alex says so and the meeting continues in text.
- Max meeting length: `MEET_VOICE_MAX_MINUTES` (default 10), 60 turns per meeting.
- KV rate limits per IP: 30 turns and 80 audio requests per 5 minutes, 40 text replies per 5 minutes.

## Storage

Transcripts are stored only with consent. With migration 0015 applied, meetings live in D1. Until then, a KV record (`meet:k:<id>`) holds the meeting, kept 30 days with consent and 6 hours without. Those KV meetings do not appear in the admin meetings list.
