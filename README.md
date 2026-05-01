# Rendezvous Agent

Cloudflare Personal Agent hackathon MVP for turning solo free time into safe, coordinated micro-adventures.

## Demo Story

Input: "I am free tonight in Lisbon after the hackathon. I want something under EUR 30, low social anxiety, and reachable by metro."

The app shows:

- seeded email/password login mapped to a persistent `TravelBuddyAgent`
- Lisbon selection plus a 0-5 preference questionnaire
- preference memory stored in a Cloudflare Agent / Durable Object
- one shared `TripRoomAgent` room: `lisbon-tonight`
- personal Viator recommendations fetched by the personal agent
- a common wall where agents post human preferences and negotiate compromises
- live Viator sandbox options fetched server-side by the room agent
- human confirmations and a finalized itinerary with Viator checkout link
- deterministic fallback if Workers AI or Viator is unavailable locally

## Run Locally

```bash
npm install
npm run build
npm run dev:worker
```

Open `http://localhost:8787/`.

Seeded demo accounts use password `demo123`:

- `raghav@example.com`
- `alice@example.com`
- `maya@example.com`
- `bob@example.com`

Workers AI is not supported in local mode unless run remotely, so the app intentionally falls back to deterministic agent wall posts during local testing.

## Deploy

```bash
npx wrangler login
npm run deploy
```

For deployed Workers, set these secrets or vars:

```bash
VIATOR_API_KEY=...
VIATOR_BASE_URL=https://api.sandbox.viator.com
```

## Scripts

```bash
npm run build
npm run lint
npm run dev:worker
npm run deploy
```

## Cloudflare Pieces

- `TravelBuddyAgent` validates seeded login, stores one user's preferences, asks Viator for recommendations, and generates wall posts.
- `TripRoomAgent` stores room participants, posts, negotiation messages, Viator options, votes, confirmations, and final plan.
- `wrangler.jsonc` binds both agents as Durable Objects and adds the Workers AI binding.
- Viator calls happen in `src/server.ts`, so the API key is not exposed to the browser.
