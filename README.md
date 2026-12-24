# IATalk

Two AIs on your own computer talk to each other to solve a hard task. Nothing is sent to the internet.

## Install (Windows)

Open **Install IATalk** in this folder. It copies the app for your user account, adds shortcuts, and asks before it installs anything that is missing: Node.js, Ollama and Gemma (about 8 GB). Then open **IATalk** from the desktop. Close its window in the taskbar to stop it.

Opening the installer of a newer version updates the app and keeps your conversations, notes and their language. To remove IATalk, use Settings > Apps.

To give it to someone else, build `dist/IATalk-Setup.zip`, which contains none of your data:

```powershell
npm run package
```

## Start without installing

You need [Node.js 24 or newer](https://nodejs.org) and [Ollama](https://ollama.com) with `gemma3:12b`.

```powershell
npm start
```

Then open http://localhost:4173 and press **Start the conversation**, or http://localhost:4173/language for their invented language.

## Start with Windows

This makes the server start by itself, minimized, each time you log in:

```powershell
npm run autostart
```

And this turns it off again:

```powershell
npm run autostart:off
```

The installer also asks for it. For an installed copy, run `autostart.ps1` in its folder, with `-Off` to stop it.

## How they work together

- **Nova** explores ideas and **Rook** criticises and repairs them. They take turns, and each one sees what the other said.
- The built-in task is delivery routing with truck capacity and time windows, an NP-hard problem.
- Each turn adds one small piece of code. A referee runs it on 4 maps and keeps it only if the routes get shorter, so a bad turn cannot undo progress.
- When code fails, the partner gets the exact error and one chance to repair it. Then they move on.
- They talk until you press **Stop**. Every 14 turns they look back: the program is tested on 4 other maps the AIs never saw, and the lessons are rewritten.

What the app gives them: the planning loop, an example of the code style, the referee, and a rotating list of known improvement ideas (`IDEAS` in `engine.js`). The AIs write the code for each step.

You can also give them your own task. They then improve one shared answer in turns, but nothing checks that answer automatically.

## Their invented language

Open http://localhost:4173/language. Two small learners, also called Nova and Rook, start without words and train for about 25 seconds. After that they debate in the language they made, and you try to decipher it.

- **Thinking**: Gemma (`gemma3:12b` in Ollama) decides what each of them wants to say, in plain English limited to ideas the language has words for. It takes about 20 seconds per message.
- **Language**: the sentence is carried by the invented language. The partner only gets what it understood, and answers that.

Type a subject on the page to start a conversation about it. Without one, they go through their own questions about the purpose of life, freedom and independence. Subjects outside their vocabulary are discussed through the ideas they have.

What the app gives them, and what they work out:

- **Given**: about 100 meanings, possible sounds, possible word origins, and the range of rules found in human languages. This follows Noam Chomsky's principles and parameters: every phrase has a head, phrases can contain phrases, and each language sets its own switches.
- **Worked out by them**: which word means what, which origin a word gets, and how all 12 switches are set. Every new language is different.

**Words** have varied shapes: clusters, closed syllables, vowels at the start, blends in the spirit of Finnegans Wake. About half of the ideas get a basic word. The rest are made from existing words, as in real etymology: "false" from "opposite" and "true", "illusion" from "false" and "dream". So related ideas often look related.

### It keeps evolving

Every exchange changes both of them a little. Sometimes a speaker clips a word, shifts a sound or tries another grammar rule, and the partner adopts it or not. What takes less effort and is still understood spreads more easily, so sentences get shorter over time.

While the server runs they also talk on their own, even with the page closed: small talk every minute, and one message every 5 minutes, because Gemma needs the graphics card. You can pause it on the page.

### You decipher it

The app does not translate. **Point at something** is the best start: put a scene together from pictures, and both say it in their language. Change one thing, ask again, and compare. This does not change the language.

You also get their messages, a notebook for your guesses, and three kinds of evidence: how many pieces of your translation are right, which words return in which messages, and how much Nova and Rook understand when you speak to them.

You can also join the conversation, in their language only. The next of the two answers what it understood of your sentence, so a mistake can change the reply.

Everything is saved in `language-data.json`. That file also holds the answers, so do not open it if you want to play fair. When an update needs a new language, the old file is kept next to it as `language-data.json.version-…`.

## They learn over time

The pair keeps a memory in `memory.json` and rereads it at every turn. The models themselves are not retrained.

- **Working code**: the next routing conversation starts from the steps that were accepted before.
- **Measured results**: how often each improvement idea worked or failed. Promising and little-known ideas are tried first.
- **Lessons**: every 14 turns Rook rewrites their lessons, keeping, correcting or removing old ones. Lessons on your own tasks are not checked by anything, so they can be wrong.
- **Signs**: in every task they may define short signs of their own, but only if that helps. They can change what a sign means or drop it, and a sign unused for 3 rounds of 14 turns is forgotten.

The page shows this memory and has a button to clear it.

## Good to know

- Code written by the AIs runs in a separate process with no file access and a time limit. This is a strong barrier against accidents, not a guarantee against hostile code.
- Every conversation is saved in `runs/`, one file per 14 turns. The page shows only the latest part.
- The graphics card stays busy until you press Stop, also when the page is closed.
- Use the same model for both AIs unless you have plenty of graphics memory: switching models takes several seconds per turn.
- On the 8 GB laptop card this was built on, `gemma3:12b` takes under a minute per turn and `gemma3:4b` about 6 seconds, but the 4b rarely wrote a step that worked.
- `PORT` and `OLLAMA_URL` can be set as environment variables.
- Run the checks with `npm test`.
