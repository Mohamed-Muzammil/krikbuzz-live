# How AI is used

AI does three jobs here: it writes commentary, understands questions, and checks chat. It is never trusted with the score, and the match keeps going without it.

| Job | What the AI does | What our code does |
|---|---|---|
| Commentary | Writes one line per ball | Checks the line, saves it, and uses a plain line if the AI's isn't ready |
| Ask AI | Picks what the fan is asking from a fixed list | Works out the answer from the saved balls |
| Chat | Says if a message is abusive | Checks a word list first, then blocks or posts the message |

Two free services are used, Cloudflare Workers AI and Gemini. Each is the backup for the other.

## Commentary text

1. The demo plays three fixed matches in turn, about 750 balls in all, so every ball is known in advance.
2. A background job sends the AI one over at a time: who bowled, who batted, and what happened. The score is never sent.
3. Code checks each line. A line with digits, the wrong player, or something that didn't happen is thrown away and tried again, up to three times.
4. Good lines are saved in the `commentary` table in Postgres, one per ball of each match, and reused every time that match plays.
5. If a ball has no saved line, our own code writes a plain one, so every ball has commentary.

## Commentary voice

**How the sounds are made.** Every sentence was turned into speech once, on a laptop, with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open voice model (Apache 2.0). There are two voices, Man and Woman, with over 700 sounds each. Fans can also pick **Browser voice**: the device reads every line itself, which needs no downloads from us but sounds more robotic.

**Where they are kept.** The text is in the database. The sounds are small MP3 files in `apps/web/public/voice`, about 28 MB in total, and are served with the website. A phone only downloads the lines it plays.

**How a line finds its sound.** The file name is made from the exact text. The app makes the same name from the words on the screen and looks it up in `list.json`.

**What happens to a new line.** If the text is new or has changed, no file has that name. The device's own voice then reads the new words, so fans never hear an old sound for a new line. To give new lines the natural voice, run the three steps in `tools/voice` again. The first step also says how many balls have no sound yet, and only the missing sounds are made.

**Why the voice is a little fast.** The brief asks for a ball at least every 3 seconds, without a stop. We bowl every 2.8 seconds, so a small delay can't break that rule. But a line takes about 3 seconds to say, and one with the score takes about 7. So the sounds play at 1.2x speed, and an ordinary ball is skipped if the voice is behind. By calculation, more than 8 in 10 balls are spoken, and nearly every wicket, six and four.

**In a real match.** Real cricket has a much longer gap between balls, plus breaks between overs. The voice could then play at normal speed and say every line. The lines would also be new each time, so the speech would be made on a server once per ball and sent to every fan. That part is not built.

**Pros and cons of making the sounds in advance**

| Pros | Cons |
|---|---|
| Sounds natural, and costs nothing to run | New lines use the device's voice until their sounds are made |
| Works the same on every device that can play MP3 | Adds about 28 MB to the project |
| No extra work for our small server | About 2 in 10 balls are not spoken in this demo, because balls come every 2.8 seconds. Their text is always on the screen |
| Can never say something different from the text | Only suits matches that repeat. A real match needs speech made live |

## Asking by voice

**How it works.** The fan taps **Ask by voice** and speaks. The browser turns the speech into text, and that text goes through the same Ask AI as a typed question. So the same rule holds: every number comes from the saved balls. The device then reads the answer aloud. The commentary goes quiet while the fan speaks, so the microphone doesn't pick it up.

**Privacy.** Our server never gets the sound, only the text. Some browsers, such as Chrome, send the sound to their own service to turn it into text. The microphone is only used after a tap.

**Limits.** Browsers without speech recognition, such as Firefox, don't show the button, and typing works everywhere. Player names can be heard wrongly, so the question is shown above the answer.

## When something fails

| Problem | What the fan gets |
|---|---|
| Both AI services are down | Saved commentary still plays, chat uses the word list, and Ask AI still understands common questions |
| The microphone is blocked, or no speech is heard | A message says what to do, and typing still works |
| A sound is missing or doesn't load | The device's own voice reads the line |
| The internet is slow | Lines more than 3 seconds late are skipped, so the voice stays near the live ball |
| The device can't play any voice | A message says so, and the text is still there |

## Known limits

- The check on commentary can't catch every wrong idea, for example a line that praises the wrong player.
- The AI can miss a hidden insult in chat.
- The device's own voice sounds more robotic than the recorded ones.

The other ways I could have done this, and why I didn't, are in [OPTIONS.md](OPTIONS.md).
