# Krikbuzz Live

A live cricket match centre for phones, with AI. Built solo for Round 2 of India AI Open (AccioJob), Full Stack Developer track.

**Live:** https://krikbuzz.muzzn8n.me

Follow a match ball by ball without video, get back every ball you missed after a network drop, guess the runs in the next over, chat with other fans, and ask questions about the match.

## Try it

You can watch without an account. To chat, predict and ask, sign up or use a test login:

| Role | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.test` | `12345678` |
| Admin | `admin@krikbuzz.test` | `12345678` |

Things to try:
1. Tap **Lose network for 10 s**. When it reconnects, the balls you missed are marked in yellow, in order.
2. Tap **Hear commentary** and pick a voice.
3. In **Predict**, guess the runs in the next over and watch the leaderboard.
4. In **Ask AI**, try "Who is the top scorer?" and then "Will it rain tomorrow?" You can also tap **Ask by voice** (best in Chrome or Safari) and hear the answer.
5. As admin, tap **Bowl a ball now**. Every fan gets the extra ball.

## What works

| Feature | Status |
|---|---|
| Sign up, login, `fan` and `admin` roles checked on the server | Done |
| Live scoreboard and ball-by-ball feed | Done |
| Every ball to every fan within 1 second, missed balls replayed in order | Done |
| Over predictions with points and a live leaderboard | Done |
| Fan chat, 5 messages per 10 seconds, AI blocks abuse | Done |
| AI commentary for every ball | Done |
| Ask AI, with answers only from saved balls | Done |
| Ask AI by voice, and hear the answer (bonus) | Done, in browsers with speech recognition |
| Voice commentary: man, woman or browser voice (extra) | Done |
| Can be installed on a phone's home screen (extra) | Done |

**Tested on the live site** with 50 fans on one laptop, some of them losing connection again and again: no ball was missed or out of order, and the slowest arrived in 0.24 seconds.

**What I'd add next:** more WebSocket servers with Redis between them for a much bigger crowd (the plan is in [ARCHITECTURE.md](ARCHITECTURE.md)), an AI summary after each innings, and a scorecard that works offline.

## Run it on your computer

You need Node.js 24 (22.12 or newer should work) and a Postgres database (a free Supabase one works).

```bash
npm install
cp .env.example .env      # then fill in DATABASE_URL and JWT_SECRET
npm run dev:server        # API and live match on http://localhost:3000
npm run dev:web           # in a second terminal: website on http://localhost:5173
```

- Tables are created on the first start, and the match begins by itself.
- The AI keys are optional. Without them, commentary uses ready-made lines, chat uses the word list, and Ask AI understands common questions only.
- Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to get an admin account.

### Tests

```bash
npm run typecheck
npm test                  # set TEST_DATABASE_URL to an empty Postgres database first
npm run load-test -w apps/server -- ws://localhost:3000 50 40    # 50 fans for 40 seconds
```

GitHub runs the type check and all tests on every push. Only then does it build the Docker image that the server uses.

## The API

All addresses and fields are in [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md). Good to know when testing:

- Overs count from 1, so the first over is over 1.
- `GET /api/matches/demo/balls?since=N` returns the saved balls after ball N. The last 3 matches are kept.
- Errors look like `{ "error": "over_locked", "message": "..." }`. A few, such as an unknown address, have no `message`.

| Code | Meaning |
|---|---|
| 400 | Something in the request is missing or wrong |
| 401 | Not logged in, or a wrong login |
| 403 | Logged in, but not an admin |
| 404 | No such match or address |
| 409 | This over is closed, already guessed, or the email is taken |
| 422 | The chat message was blocked as abuse |
| 429 | Too many requests. Wait a little |

## How it's built

TypeScript, Node.js with Express and `ws`, Postgres on Supabase, React with Vite. It runs in Docker on my own server.

| Folder | What is inside |
|---|---|
| `apps/server` | API, WebSocket, match simulator, cricket rules, AI |
| `apps/web` | The website |
| `tools/voice` | The three steps that made the commentary sounds |

More to read:
- [ARCHITECTURE.md](ARCHITECTURE.md): how the parts work together, the data, and what breaks first with many fans
- [docs/OPTIONS.md](docs/OPTIONS.md): the options I compared, with pros and cons
- [docs/DECISIONS.md](docs/DECISIONS.md): the choices and why
- [docs/AI.md](docs/AI.md): how the AI and the voices work

## How I used AI

I worked like the lead of a small team, with Claude as my coding assistant. I spent most of my time on the system design and architecture instead of on writing code. Claude suggested options and wrote most of the code. I made the decisions, tested the result, and sent back what wasn't good enough.

**My part**
- **Design:** I went through the design and the options before building, and approved the main ones: WebSockets with numbered balls so nobody misses one, Postgres as the source of truth, and one server with a clear way to grow.
- **Limits I set:** free AI services only, hosting on my own server without touching my other apps, and one honest commit for each step.
- **Product choices:** three matches that take turns, a clearer points display, separate AI services for commentary and fans, voice commentary (my idea), and which voices to use.
- **Testing:** I used the app myself and found problems the automatic tests missed: slow touch in chat, a Tamil insult that got through, a robotic voice, skipped commentary and uneven buttons on phones.
- **Review:** I went through the core setup code file by file, and checked the features by using them in the running app.
- **Final check:** before submitting, I had four Claude agents check the app in different roles: code reviewer, tester, product analyst, and design and speed tester. I chose what to fix from their reports. The best find was a guess and a new ball that could block each other for a second, just as an over starts.
- **Release:** I made every commit and every deploy myself.

**Claude's part:** writing most of the code, tests and docs, and running load tests and browser checks.

**Inside the app:** Cloudflare Workers AI and Google Gemini, both on free plans. The voices were made with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0).
