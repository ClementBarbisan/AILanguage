# AILanguage

Two AIs on your own computer debate in a language they invented, and you try to decipher it. Nothing is sent to the internet.

## Install (Windows)

Open **Install AILanguage** in this folder. It copies the app for your user account, adds shortcuts, and asks before it installs anything that is missing: Node.js, Ollama and Gemma (about 3.3 GB). It first looks for the models that are already on the computer, and downloads nothing twice. Then open **AILanguage** from the desktop. Close its window in the taskbar to stop it.

Opening the installer of a newer version closes AILanguage if it is open, updates it, and keeps your notes and their language. The app was called IATalk before: an installed IATalk is replaced, and its language and notes move along. To remove AILanguage, use Settings > Apps.

To give it to someone else, build `dist/AILanguage-Setup.zip`, which contains none of your data:

```powershell
npm run package
```

## Start without installing

You need [Node.js 24 or newer](https://nodejs.org) and [Ollama](https://ollama.com) with `gemma3:4b`.

```powershell
npm start
```

Then open http://localhost:4173.

## Use the graphics card

When the graphics card is small or busy, Ollama can leave part of `gemma3:4b` on the processor, which is slow. The installer measures this. If the whole model runs faster on your graphics card, AILanguage puts it there from then on. When the card is too full, it goes back to Ollama's own choice.

To check the models and the card again, for example after a new driver or card:

```powershell
npm run models
```

For an installed copy, run `models.ps1` in its folder. The result is in `gpu.json`; delete that file to leave the choice to Ollama.

## Start with Windows

This makes the server start by itself, without a window, each time you log in:

```powershell
npm run autostart
```

And this turns it off again, and stops the copy without a window:

```powershell
npm run autostart:off
```

The installer also asks for it. For an installed copy, run `autostart.ps1` in its folder, with `-Off` to stop it.

## Their invented language

Two small learners, called Nova and Rook, start without words and train for about 25 seconds. After that they debate in the language they made, and you try to decipher it.

- **Thinking**: Gemma (`gemma3:4b` in Ollama) decides what each of them wants to say, in plain English limited to ideas the language has words for. It takes about 2 to 5 seconds per message, and sometimes it finds no usable sentence.
- **Language**: the sentence is carried by the invented language. The partner only gets what it understood, and answers that.

They talk to each other all the time while the page is open, and you decipher what they say. **Pause them** when you want silence. Type a subject on the page to start a conversation about it. Without one, they go through their own questions about the purpose of life, freedom and independence. Subjects outside their vocabulary are discussed through the ideas they have.

What the app gives them, and what they work out:

- **Given**: about 120 meanings, possible sounds, possible word origins, and the range of rules found in human languages. This follows Noam Chomsky's principles and parameters: every phrase has a head, phrases can contain phrases, and each language sets its own switches.
- **Worked out by them**: which word means what, which origin a word gets, and how all 12 switches are set. Every new language is different.

**Words** have varied shapes: clusters, closed syllables, vowels at the start, blends in the spirit of Finnegans Wake. About half of the ideas get a basic word. The rest are made from existing words, as in real etymology: "false" from "opposite" and "true", "illusion" from "false" and "dream". So related ideas often look related.

### It begins simple, and grows with you

At first they say tiny sentences of two to four words, about 25 ideas that you can also draw, and their language does not change. After you have solved 10 messages, they use one longer sentence and more ideas. After 10 more, the full debate begins, and the language starts to evolve. Longer messages from before wait until then.

### Then it keeps evolving

Every exchange changes both of them a little. Sometimes a speaker clips a word, shifts a sound or tries another grammar rule, and the partner adopts it or not. What takes less effort and is still understood spreads more easily, so sentences get shorter over time.

With the page closed they go on more slowly while the server runs: one message every 5 minutes, and once the language evolves also small talk every minute, because Gemma needs the graphics card. Pausing them on the page stops this too.

### You decipher it

The app does not translate. **Talk with pictures** is the best start: put a scene together and say it to them. One of them answers in their language. Say something similar again, and compare which words come back. The pictures work like the icons of the alien translator in the game *Captain Blood*: people, planets, friends, enemies, war, danger, gifts and dreams, actions such as greet, help, want and destroy, and signs for qualities such as good, old or strange. There are also philosophical ideas, such as truth, freedom, fate, justice and nothing.

**Guess the scene** is the quickest way in: one of them says a sentence, and you pick the picture it describes out of four. It begins with a few ideas and adds more as you get better. With a streak, the pictures look more and more alike. The scenes you have seen stay on the page with their sentences.

**Give them orders** turns it around: you write in their language, and Nova and Rook act out what they understood. Put the words in the wrong order and they guess, which often shows you what a word does. They do not act out their own unsolved messages, because that would give the answer away. Neither game changes the language.

When an update brings new ideas, Nova and Rook coin words for them from the words they have. The rest of the language stays, and a copy from before is kept as `language-data.json.before-…-ideas`.

You also get their messages, a notebook for your guesses, and three kinds of evidence: whether your translation is right, which words return in which messages, and whether Nova and Rook understand you when you speak to them.

You can also join the conversation. In pictures you have "me", "you" and a question mark, or you can write a sentence in their language. Your pictures are not translated for you, and they always answer in their own language. The next of the two answers what it understood of your sentence, so a mistake can change the reply.

Everything is saved in `language-data.json`. That file also holds the answers, so do not open it if you want to play fair. When an update needs a new language, the old file is kept next to it as `language-data.json.version-…`.

## Good to know

- `PORT` and `OLLAMA_URL` can be set as environment variables.
- Run the checks with `npm test`.
