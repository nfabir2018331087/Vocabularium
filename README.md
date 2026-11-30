# Vocabularium

**Live site:** https://vocabularium.vercel.app/

A personal vocabulary builder. Add words you come across, let AI fill in meanings, part of speech, and example sentences, then practice with flashcards, multiple choice, type-answer, and match-pairs quizzes — or turn your saved words into an AI-generated story.

## Features

- **Add & organize words** — meanings (English + Bengali), part of speech, explanations, example sentences, and tags
- **AI Assist** — auto-fills word details via Google Gemini (Groq as a backup)
- **Playground** — four quiz modes with weighted practice based on your accuracy history
- **AI Story Generator** — turns a set of your words into a short story that naturally uses all of them
- **Progress tracking** — per-word accuracy and quiz history
- **Word sharing** — send a word to another user's inbox
- **Guest mode** — use the app fully offline with no account, stored locally on-device; sign up later to migrate everything to the cloud
- **Installable PWA** with light/dark/system theming

## Tech stack

- [Next.js](https://nextjs.org/) (App Router) + React
- [Prisma](https://www.prisma.io/) + PostgreSQL (via Supabase)
- [Supabase](https://supabase.com/) for auth
- Google Gemini / Groq for AI features
- Tailwind CSS

## Local development

```bash
npm install
npm run dev
```

Requires a `.env` with `DATABASE_URL`, `DIRECT_URL`, your Supabase project keys, and your Gemini/Groq API keys.

## AI Assist cache

Dictionary Lookup and AI Assist remain independent buttons. Only AI Assist uses
the shared PostgreSQL `AiAssistCache` table. Signed-in users reuse validated AI
suggestions for the same normalized word for 90 days. Personal saved words and
edits never update the shared cache. Failures and not-found responses are not
cached. A 60-second database lease coordinates concurrent requests across server
instances; callers wait up to 20 seconds before receiving a retry message.
Cache database failures fall back to uncached generation.

Set `GEMINI_MODEL=gemini-3.5-flash-lite` (also the default) and retain
`GROQ_API_KEY` for fallback. Before running the updated application against a
database, apply the migration and generate its Prisma client:

```bash
npx prisma migrate deploy
npx prisma generate
```

For Vercel, update `GEMINI_MODEL` in the project's environment settings and
redeploy. The build generates the Prisma client but does not apply migrations.
Restart an existing development server after client generation so its cached
Prisma instance includes the new model. No additional API or cache service is
required. Keep the cache table accessible only to the server's database role;
the migration enables row-level security without public client policies.

To invalidate one bad result, delete its row in `AiAssistCache` using the
database dashboard. To invalidate all results after changing the AI Assist
prompt or response contract, increment `ASSIST_VERSION` in
`lib/ai-assist-cache.js`. Model/provider metadata is recorded for diagnosis;
switching providers does not automatically invalidate otherwise reusable
answers. Expired entries are refreshed on demand, without a scheduled job.
Caching validates structure and word matching, not factual accuracy.

Run cache behavior tests with `node --test tests/ai-assist-cache.test.mjs`.
