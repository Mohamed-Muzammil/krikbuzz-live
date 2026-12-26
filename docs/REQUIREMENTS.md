# Requirements

My summary of the Round 2 brief, written before any code so I know exactly what "done" means.

## The problem
When a match is on, many fans open the same screen at the same moment. The score must reach all of them in under a second, a fan who loses network must catch up without missing a ball, and the app should feel alive with commentary, predictions and chat.

## The parts
| Part | What it does |
|---|---|
| Web client (mobile-first) | Scoreboard, ball-by-ball feed, predictions, leaderboard, chat, "Ask the match" |
| API | Auth, matches, predictions, chat, ask |
| WebSocket hub | Pushes every ball to every connected fan |
| Ball simulator | Keeps a match with id `demo` always live: at least one ball every 3 seconds, looping forever |
| Database | Users, balls, predictions, chat |
| LLM | Commentary, answering questions, chat moderation |

## Must have
- [x] **M1 Auth and roles:** sign up and log in. Roles `fan` and `admin`, checked on the server.
- [x] **M2 Live feed:** every delivery saved with a sequence number (`seq`). Scoreboard shows runs, wickets, overs (legal balls only) and run rate, correct after every ball.
- [x] **M3 Realtime:** every fan gets each ball within 1 second. A reconnecting fan sends their last `seq` and gets every missed ball, in order, before any live ones.
- [x] **M4 Predictions:** before each over, fans predict its runs: `0-5`, `6-10` or `11+`. Locked when the over starts, one prediction per fan per over. Scored after the over: 10 points for the right bucket, 3 for the next one. Live leaderboard.
- [x] **M5 Fan chat:** live chat per match, limited to 5 messages per 10 seconds per fan. AI moderation blocks abuse with HTTP 422.
- [x] **M6 AI:** one commentary line for every ball, made from that ball's data only and never delaying the feed. "Ask the match" answers from stored data, never invents a number, and says so when the data can't answer.
- [x] **M7 Product quality:** works well on phones; loading, empty and error states; keyboard and screen-reader basics.

## Good to have
- [ ] **G1:** run the WebSocket hub on 2 instances with Redis pub/sub.
- [ ] **G2:** AI innings summary with 3 highlights when an innings ends.

## Bonus
- [ ] Push notifications for wickets
- [ ] Offline scorecard (PWA)
- [x] Voice "Ask the match"

## API contract (their tests use these exact names)
| Method and path | Body | Returns |
|---|---|---|
| `GET /api/health` | | `{ "status": "ok" }` |
| `POST /api/auth/signup` | `{email, password, name}` | `{ "token": "...", "user": {...} }` |
| `POST /api/auth/login` | `{email, password}` | `{ "token": "...", "user": {...} }` |
| `GET /api/matches` | | list of matches |
| `GET /api/matches/:id/balls?since=<seq>` | | `{ "balls": [...] }`, every ball after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | | each ball is JSON with `"type": "ball"` and an increasing integer `"seq"` |
| `POST /api/matches/:id/predictions` | `{innings, over, bucket}` | |
| `GET /api/matches/:id/leaderboard` | | |
| `POST /api/matches/:id/chat` | `{text}` | 422 if abusive |
| `POST /api/matches/:id/ask` | `{question}` | `{ "answer": "..." }` |
| `POST /api/matches/:id/simulate` | | admin only |

Auth uses a Bearer token.

## How it will be tested
- 50 clients on the live link, every ball to every client within 1 second, plus reconnect replay.
- Every requirement is scored on its own, and only if it works on the live link.

## Questions I must be able to answer
1. How does a reconnecting fan get the balls they missed?
2. How do I stop the AI from inventing stats?
3. What breaks first at 100,000 fans?
