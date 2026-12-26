# Options I compared

For each big choice: what else I could have done, the pros and cons, and why I picked one. **Bold** is what the app uses. [DECISIONS.md](DECISIONS.md) explains how each choice works.

## Voice

### How to speak the commentary

| Option | Pros | Cons |
|---|---|---|
| The browser's own voice only | Free, no files, reads any line | Sounds robotic, and is different on every device |
| A person records every line | Most natural | Over 700 lines to record, and again whenever one changes |
| A paid online voice service | Natural, can read new lines live | Costs money, and I kept this project free |
| A voice model on our server, live | Natural, can read new lines | Too heavy for a small server that also runs other apps |
| A voice model on each phone | Natural, no server work | A big download, and slow on cheaper phones |
| **Sounds made in advance with a free model (Kokoro)** | Natural, free, no server work, same on every device | About 28 MB of files. New lines have no sound at first |

**Why:** the demo plays the same three matches, so nearly every line is known in advance. The browser's voice is still there as the backup for new lines, and as a choice in the menu.

**In a real match** every line is new, so I would make the speech on a stronger server, once per ball, and send the same sound to every fan.

### How to keep up with the match

The brief wants a ball at least every 3 seconds. An ordinary line takes about 3 seconds to say, and one with the score about 7.

| Option | Pros | Cons |
|---|---|---|
| Real gaps: breaks between overs, and timeouts | Every line can be spoken, feels like real cricket | Breaks the 3 second rule |
| A second, slower match beside the demo | Keeps the rule and gives the voice time | Two matches to run and explain, for one bonus feature |
| Say every line, however late | Nothing is skipped | The voice falls further and further behind the score |
| **A ball every 2.8 seconds, voice at 1.2x, skip ordinary balls when behind** | Keeps the rule and stays near the live ball | About 2 in 10 balls are not spoken. Their text is always shown |

**Why:** the rule comes first. By my calculation with the real sound lengths, this raised the spoken balls from about 6 in 10 to more than 8 in 10, with nearly every wicket, six and four. A real match has longer gaps, so the voice could go at normal speed and say every ball.

### How to ask by voice

| Option | Pros | Cons |
|---|---|---|
| A paid speech service | Accurate, same on every device | Costs money, and the sound passes through our server |
| A speech model on our server | Free, works in every browser | Too heavy for a small server that also runs other apps |
| **The browser's own speech recognition** | Free, fast, no sound on our server | Not in every browser, and names can be heard wrongly |

**Why:** typing always works, so voice can be an extra for the browsers that support it.

## AI

### Commentary text

| Option | Pros | Cons |
|---|---|---|
| Ask the AI at every ball | Always new | Thousands of calls a day, more than free plans allow, and a slow answer would arrive after the ball |
| Ready-made sentences only, no AI | Instant, never wrong | Repeats itself, and the brief asks for AI |
| **AI writes each line ahead of time, code checks it, the database keeps it** | Instant during the match, few AI calls, checked | The same match has the same lines when it comes back |

**Why:** the match never waits for AI, and a line that says something untrue can be thrown away before a fan sees it.

### Ask AI

| Option | Pros | Cons |
|---|---|---|
| Give the AI the score and let it answer | Can talk about anything | Can invent numbers |
| Let the AI write database queries | Very flexible | A query can be wrong or harmful |
| **AI only picks the question type, code works out the answer** | Numbers come only from saved balls, easy to test | Only knows the question types I built |

**Why:** a wrong number is worse than "I can't answer that".

### Where Ask AI lives

| Option | Pros | Cons |
|---|---|---|
| A pop-up button | Can be opened from any tab | Can cover the score or the chat box on a small phone |
| **Its own tab** | The score stays above it, and there is room to type | You leave the chat or commentary to ask |

### Chat checks

| Option | Pros | Cons |
|---|---|---|
| Word list only | Instant, always works | Misses insults without bad words, and many languages |
| AI only | Understands meaning | Slower, and nothing is checked when it is down |
| **Word list first, then AI** | Quick for clear cases, smarter for the rest | If the AI is down, a hidden insult can get through |

### Which AI service

| Option | Pros | Cons |
|---|---|---|
| A paid service | Higher limits | Costs money |
| One free service | Simple | Everything stops when its limit is reached |
| **Two free services, each the backup for the other** | Free, and one can fail | A little more code, kept in one place |

## The live match

### Sending balls to fans

| Option | Pros | Cons |
|---|---|---|
| Each phone asks for news every second | Simple | Most requests find nothing new, and it gets heavy with many fans |
| **WebSocket: the server sends each ball** | Arrives at once, one message per ball | Must handle lost connections. The ball number (`seq`) solves this |

### Which match to play

| Option | Pros | Cons |
|---|---|---|
| A new random match every time | Never repeats | Commentary would have to be written all day, and results are hard to test |
| One fixed match | Easiest to test | Gets boring quickly |
| **Three fixed matches that take turns** | Known results to test against, commentary can be reused | The first one comes back after about 35 minutes |

### Closing predictions

| Option | Pros | Cons |
|---|---|---|
| Check in normal code if the over has started | Less code | Two things at the same moment can let a late guess in |
| **Lock the over in the database** | No gap for a late or second guess | A little harder to write |

## Hosting and scale

### Where the app runs

| Option | Pros | Cons |
|---|---|---|
| A free host that sleeps | Easy to set up | The match stops when nobody visits, and the first visitor waits |
| A host made for websites and short requests | Good for the web pages | Not made for a match that runs all day with live connections |
| **My own server, with Dokploy** | Always on, full control | I look after it, and it is shared with my other apps, so this one has a memory limit |

### One server or many

| Option | Pros | Cons |
|---|---|---|
| Two servers with Redis between them | More fans, and one server can fail | More parts to run and test |
| **One server** | Simple, and passed the test with 50 fans | Fans must reconnect if it restarts |

**Why:** one server is enough for this demo. Saving a ball is cheap, and sending it to every fan is the heavy part, so the next step would be more servers with Redis passing each ball between them.
