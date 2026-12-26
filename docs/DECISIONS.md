# Decisions

The choices I made, and why. The other options I compared, with pros and cons, are in [OPTIONS.md](OPTIONS.md).

## 1. The match: three seeded scripts that take turns
**Decision:** the `demo` match plays three scripts one after another, forever. Each script is made from a fixed seed, and I picked the three from 3,000 because they are fun to watch: a last-ball win, a high-scoring game and a 1-run win. The current seed is saved with the score, so a restart carries on with the same match.
**Why:** a seed gives the same match every time. I know the correct score at every point, so I can test against it and reproduce bugs. Commentary can be written once per ball and reused on every loop, which keeps AI use inside free limits.
**Trade-off:** the same match comes back after about 35 minutes. A new match every time would avoid that, but then commentary would have to be written all day and could run out of free AI use. Outcomes are weighted (dots and singles common, fives rare) so it still feels real.

## 2. One ball counter for the whole match
**Decision:** every delivery gets a `seq` number: 1, 2, 3 … It never resets, not per over, not when the match loops, not after a restart.
**Why:** a reconnecting fan sends their last `seq` and gets everything after it, in order. A gap in the numbers shows a ball is missing.

## 3. Cricket scoring
- Wides and no-balls add an extra run to the team, not the batter, and are bowled again. An over can have more than 6 deliveries.
- Overs show legal balls only: 14.3 means 14 overs and 3 balls, so run rate uses 14.5 overs.

## 4. AI never writes numbers or SQL
**Decision:** for "Ask the match", the AI only picks a question type from a fixed list (for example `top_scorer`) and, where needed, a player or over. My code works out the answer from the saved balls and builds the sentence. Questions the data can't answer, like who will win, get a polite refusal.
**Why:** no invented numbers, no AI-written SQL that could be wrong or harmful, and a fixed set of queries I can test.

## 5. Free AI only
**Decision:** two services, Cloudflare Workers AI and Gemini Flash-Lite, each the backup for the other, then a plain fallback. No paid plans.
**Why:** the design needs few AI calls, so free tiers should be enough. A service that reaches its limit gets a rest, and the other one takes over.

## 6. Hosting
**Decision:** my own VPS, deployed with Dokploy, at a subdomain of my existing domain. The app gets a memory cap so it can't affect anything else on the server.
**Why:** the simulator and WebSockets need a server that's always on. Free platforms either sleep when idle or don't keep live connections.

## 7. Auth
**Decision:** passwords hashed with Argon2id, which is slow and salted. Login returns a signed token that lasts 24 hours; no refresh token. The token only holds the user id, and admin actions check the role in the database. The admin account comes from server settings, never from sign up.
**Why:** secure enough for this project and simple to explain.

## 8. Scaling later
**Decision:** start with one server. For two or more (G1), share each new ball through Redis pub/sub.
**Why:** saving a ball is cheap (one every few seconds); sending it to every fan is the expensive part. Redis pub/sub doesn't keep messages, but the database does, so a server that sees a gap can fetch the missing balls. Kafka would only make sense at a much bigger scale.

## 9. Stack
**Decision:** TypeScript everywhere. Node with Express for the API, the `ws` library for WebSockets, Postgres on Supabase with plain SQL, React with Vite for the website. 20 overs per side.
**Why:** plain SQL keeps the locking visible, and `ws` is small enough that I can explain every step of the live feed.

## 10. Sending balls live
**Decision:** each ball is saved in one transaction first, and only then sent to fans. The server keeps the last 1,000 balls in memory. When a fan connects with their last `seq`, they get the missed balls and join the live list in one step with nothing in between.
**Why:** fans never see a ball that wasn't saved, and no ball can slip in between the replay and the live feed.

## 11. Only one server bowls
**Decision:** the server that bowls holds a Postgres advisory lock. A second server follows by reading new balls from the database, and takes over if the first one stops.
**Why:** during a deploy the old and new versions can run together for a moment, and the match must not run twice as fast or stop.

## 12. Predictions that can't be cheated
**Decision:** each over has a row in the database that says if it's open. The first ball of the over locks that row in the same transaction that saves the ball, and a guess is only saved while the row is open. The primary key allows one guess per fan per over. Points are given in the same transaction as the over's last ball. If an innings ends early, overs that were never bowled give no points.
**Why:** checking the time or the score in normal code leaves a tiny gap where a late guess could slip in. The database closes that gap.
**Known limit:** the three demo matches repeat about every 35 minutes, so someone who watched them all could remember the overs. A real match wouldn't have this problem.

## 13. AI goes through one gateway, and is always optional
**Decision:** all AI calls go through one small gateway. It tries Cloudflare Workers AI (Gemma 4) first and Gemini Flash-Lite second, both on free plans. Each call has a short time limit. A service that is busy, out of free use or has a wrong key gets a rest, so we don't wait for it again and again. When the server starts, it tries each service once and logs whether it works.
**Why:** free services have limits and bad days. A match must go on without them, so every feature has an answer for "no AI right now".

## 14. Chat moderation: word list first, then AI
**Decision:** a message first goes through a short word list, which is instant and also catches "f u c k" and "b1tch". If that finds nothing, AI looks at it, because abuse doesn't always use bad words and fans write in many languages. Blocked messages get a 422 and are never saved. The limit of 5 messages per 10 seconds is counted before the AI check, so many messages sent at once can't slip past it.
**If no AI answers within 2.5 seconds:** the word list alone decides and the message is saved as `words_only`. I chose this over closing the chat. The cost is that hidden insults can get through for that time.
**Known limit:** the message limit is kept in memory, so with two servers it would have to move to Redis.

## 15. Commentary is written before it's needed
**Decision:** a background job sends the AI one over at a time and saves one line per ball. The three matches repeat, so each line is written once and reused. The match never waits: a ball uses the line that is ready, or a plain line from our own code.
**No made-up facts:** the AI only sees who bowled, who batted and what happened. Before a line is saved, code checks it. Digits, players who weren't involved, invented details such as shot names, or "six" when it wasn't a six all mean the line is thrown away and tried again, up to three times.
**Kept apart from fans:** commentary uses Gemini first, while chat and questions use Cloudflare first, so background work doesn't slow down a waiting fan. Each service is still the backup for the other.
**Known limit:** the check can't catch every wrong idea, for example a line that praises the wrong player.

## 16. Ask the match: AI understands, code answers
**Decision:** the AI only turns a question into one item from a fixed list, for example "top scorer" or "over 5 of the first innings". Our code then works out the answer from the saved balls and writes the sentence. Common questions skip the AI completely.
**Why:** the AI never sees the score and never writes the answer, so it can't invent a number, and "ignore your rules" can't make it say something else. If the data can't answer, the reply says so.
**Trade-off:** it can't chat freely, and a new kind of question needs a new item in the list.

**By voice:** the browser turns speech into text, and the text takes the same path as a typed question, so voice adds no new way to get a wrong number.

## 17. Voice commentary plays sounds made in advance
**Decision:** the demo matches repeat, so every line is turned into speech once, on a laptop, with Kokoro (a free voice model, Apache 2.0). The app plays the small MP3 files. It is off until the fan taps the button, and fans can choose Man, Woman, or the browser's own voice.
**Why:** the voice already in phones sounded robotic. Running a voice model on our small server or on every phone would be too slow, and voice services cost money.
**The voice always matches the screen:** a file's name is made from the exact text. If a line changes, no file matches, and the device's own voice reads the new words. An old sound is never played.
**Why it speaks a little fast:** the brief wants a ball at least every 3 seconds, so we bowl every 2.8, but a line takes about 3 seconds to say and one with the score about 7. The sounds play at 1.2x speed, an ordinary ball is skipped when the voice is behind, and a wicket can cut into an ordinary line. By calculation, more than 8 in 10 balls are spoken. A real match has longer gaps, so the voice could go at normal speed and say everything.
**Trade-off:** the files add about 28 MB to the project. A real match also has new lines all the time, so there the speech would be made on a server as each ball comes in. More in [AI.md](AI.md).
