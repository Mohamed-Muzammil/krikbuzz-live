# Architecture

One Node.js server does everything: it runs the match, saves each ball, sends it to fans, and serves the API and the website. The code is split into parts, so they can become separate servers later.

## The parts

```mermaid
flowchart LR
  subgraph Server["One Node.js server"]
    Sim["Match simulator<br/>a ball every 2.8 s"] --> Rules["Cricket rules"]
    Rules --> Save["Save the ball"]
    Save --> Hub["WebSocket hub"]
    API["API: login, predictions,<br/>chat, ask"]
    Writer["Commentary writer<br/>in the background"]
  end
  Save <--> DB[("Postgres<br/>Supabase")]
  API <--> DB
  Writer --> DB
  API --> AI["Cloudflare AI<br/>and Gemini"]
  Writer --> AI
  API -- "chat" --> Hub
  Hub -- "live balls, chat,<br/>leaderboard" --> Fan["Fan's phone"]
  Fan -- "requests" --> API
```

| Part | Folder | Its job |
|---|---|---|
| Cricket rules | `engine` | Works out the score. No database or network, so it is easy to test |
| Simulator | `simulator` | Asks for the next ball every 2.8 seconds |
| Matches | `matches` | Saves the ball, the score and the predictions together |
| Hub | `realtime` | Sends each ball to every fan, and replays missed ones |
| AI | `ai`, `commentary`, `ask`, `chat` | One gateway for all AI calls, with time limits and a backup |

## What happens on every ball

1. The simulator asks for the next ball. A database lock makes sure only one server can bowl.
2. The cricket rules work out the new score.
3. **One database transaction** saves the ball with the next `seq` number, the new score, and any prediction changes. Either all of it is saved or none of it.
4. Only then does the hub send the ball to every fan.

A guess for a later over can be saved while a ball is being saved. A guess for the over that is just starting waits for that ball, and is then refused. The match also has its own database connections, so busy visitors can't delay a ball.

The commentary line was written earlier and is already in memory, so no ball ever waits for AI.

## How a fan gets missed balls

Every ball has a number, `seq`, that goes up by one and never starts again.

```mermaid
sequenceDiagram
  participant F as Fan's phone
  participant H as Hub
  H->>F: ball 41
  H->>F: ball 42
  Note over F: network lost
  Note over H: balls 43 to 45 are bowled
  F->>H: connect again, since=42
  H->>F: balls 43, 44, 45
  Note over H: joins the live list in the same step
  H->>F: ball 46, live
```

- Sending the missed balls and joining the live list happen in one step, so no ball can slip in between.
- The phone checks the numbers too. If one is missing, it asks again from the last good ball.
- The server keeps the last 1,000 balls in memory. A fan who was away longer gets a fresh start.
- If nothing arrives for 8 seconds, the phone treats the connection as dead and tries again. Waiting times grow and are partly random, so fans don't all return at the same moment.

## The data

```mermaid
erDiagram
  matches ||--o{ balls : has
  matches ||--o{ over_windows : has
  matches ||--o{ chat_messages : has
  users ||--o{ predictions : makes
  users ||--o{ chat_messages : writes
  matches ||--o{ predictions : has
```

| Table | What it holds | Important rule |
|---|---|---|
| `matches` | Current score, which script is playing, last `seq` | Locked while a ball is saved |
| `balls` | Every ball, with the score after it | `(match_id, seq)` is unique, and also the index for replay |
| `users` | Email, name, password hash, role | Email is unique. The role comes from here, not from the token |
| `over_windows` | If an over is open, locked or finished | The first ball of the over locks it |
| `predictions` | One guess and its points | Primary key allows one guess per fan per over |
| `chat_messages` | Messages that passed the check | Blocked messages are never saved |
| `commentary` | One line for each ball of the three matches | Written once, reused every time |

Only the balls of the last 3 matches are kept, so the free database doesn't fill up. Predictions and points stay.

## How the AI is kept honest

- **Commentary:** the AI only sees who bowled, who batted and what happened. Code checks each line and throws away numbers, wrong names and things that didn't happen.
- **Ask AI:** the AI only picks the type of question. Code works out the answer from the saved balls, so the AI can't invent a number. If the data can't answer, the app says so.
- **Chat:** a word list first, then AI. Abuse gets a 422 and is not saved.
- Every feature still works in a simpler way when no AI answers.

More in [docs/AI.md](docs/AI.md).

## Security

- Passwords are hashed with Argon2id. The login token lasts 24 hours.
- The admin role is checked in the database on every admin request.
- Limits on login, chat and questions, and small request sizes.
- Every input is checked before use, and database queries never mix in user text.
- Secret keys live only in the server's settings, never in the code. The test logins in the README are public on purpose.

## What breaks first at 100,000 fans?

**Sending, not saving.** Saving one ball every few seconds is easy for the database. Sending that ball to every fan is the heavy part.

- One ball is about 450 bytes. For 100,000 fans, that is about 45 MB for every ball, plus 100,000 open connections. One Node.js process can't do that well.
- This server accepts at most 2,000 connections and then says it is full, instead of slowing down for everyone. I tested 50 fans, not 2,000.

What I would do, in this order:

1. **More hub servers** behind a load balancer. One server bowls and shares each ball through Redis, and each hub sends it to its own fans.
2. **Reading balls from memory or a cache** when many fans reconnect, as the hub already does now.
3. **Shared limits in Redis**, because chat limits are kept in one server's memory today.
4. **Grouped chat messages**, because at that size chat would send far more than the balls do.

The database already allows this: a lock lets only one server bowl, and a hub that sees a gap in the `seq` numbers can load the missing balls.

## Trade-offs

| Choice | What I gain | What I give up |
|---|---|---|
| One server | Simple to run and explain | Fans must reconnect during a deploy |
| Three fixed matches | Known results to test, few AI calls | Matches repeat after about 35 minutes |
| No pause between overs | Follows the 3 second rule | The voice skips up to 2 in 10 balls, by my calculation |
| Free AI only | No cost | Slower or simpler answers when limits are reached |
| My own server | Always on | I look after it |

All the options I compared are in [docs/OPTIONS.md](docs/OPTIONS.md).
