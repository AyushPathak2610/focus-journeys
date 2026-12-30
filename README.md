<h1><img src="icon.svg" alt="" width="56" align="absmiddle">&nbsp; Focus journeys</h1>

A Pomodoro timer that turns each work session into a journey. Climb a mountain, ride a night train or fill a library with books while you focus, on your own or in sync with friends. It runs in the browser on laptops, tablets and phones.

**Try it: [focus-journeys.web.app](https://focus-journeys.web.app)** (free, no account needed)

![A shared session: three people climbing the same mountain on the same clock](docs/session.jpg)

## What it does

- **24 journeys.** The scene moves forward as you focus. Names, light and goals change every time, and you see every journey once before any comes back.
- **Your own rhythm.** Focus for 5 to 120 minutes, break for 1 to 45, with up to 12 blocks per journey and 6 journeys in a row.
- **Ultra focus.** One switch for when you mean it: no pausing and no skipping until the journey is over.
- **Sound for concentrating.** A deep drone and quiet brown noise, made in your browser, with separate volume controls. Or mute it and keep only a bell when a break starts and ends.
- **A collection.** Finish a whole journey without skipping and its picture goes into your collection. Repeats stack up behind one card, so you can open it and see each one. It's kept in your browser, or on all your devices if you sign in with Google.
- **Fits your screen.** Laptops, tablets and phones each get their own layout, upright or on their side.
- **A light mode** that is almost still, for older computers and saving battery.

![A collection of eleven finished journeys, with the repeats stacked behind one card](docs/collection.jpg)

## Focus with friends

1. Press **With friends**, add your name and open a room.
2. Send the invite link or the six-character code.
3. Press **Start focusing**. Everyone gets the same journey, clock and breaks.

The host can pause, skip, add time or end the session, or turn on ultra focus for everyone. If the host leaves, someone else in the room takes over. You can invite people after it has started, but whoever joins partway doesn't get that journey in their collection. Anyone with the code can see the names and tasks in the room. Those are removed when people leave, and a code works for 24 hours.

<p>
  <img src="docs/tablet.jpg" alt="A host setting up a room on a tablet, with two friends waiting" width="406">&nbsp;
  <img src="docs/phone.jpg" alt="A shared session on a phone, as a guest" width="250">
</p>

## Your data

Without an account, your collection never leaves your browser. If you choose **Continue with Google**, your name, email, profile picture link and collection are stored in the app's Firebase project, only so your devices can share the collection. Other users can't see them, and friends in a room only see the name you type. Whoever runs the project can. **Delete saved copy** in the collection window removes them. The [privacy page](https://focus-journeys.web.app/privacy.html) has the details.

## Run it on your computer

There is nothing to install or build. With Python:

```
python -m http.server 8000 --bind 127.0.0.1
```

Then open http://127.0.0.1:8000. Rooms and Google sign-in work from exactly that address, using the same service as the live site. They're blocked from any other, including `localhost:8000`.

## How it works

The app is plain HTML, CSS and JavaScript.

| File | What it holds |
|---|---|
| `index.html` | The scenes, sound, timer and screens |
| `room.js` | Shared rooms, loaded from Firebase only when someone opens one |
| `account.js` | Keeping a collection in a Google account, loaded only when someone opens their collection |
| `database.rules.json` | Who may read and change what in a room or a collection |
| `img/` | The painted scenes |

A room shares one small timer record, written only when the host changes something. Each device works out the blocks and breaks from that record using the server's clock, so a wrong computer clock or a short connection drop doesn't put anyone out of step.

## Tests

The timer tests need only Node:

```
node --test tests/timer.test.js
```

The others also need Java, Chrome and a local copy of Firebase. Start the web server above and the emulators:

```
npm install --no-save playwright-core
npx firebase-tools@14.25.0 emulators:start --only auth,database --project demo-focus
```

Then, in another terminal:

```
node --test tests/rules.test.js
node --test tests/rooms.test.js
node --test tests/account.test.js
```

## Host your own copy

Rooms and sign-in on this project's Firebase only work from its own site, so a copy needs a Firebase project of its own.

1. Create a Firebase project with a Realtime Database, and turn on anonymous and Google sign-in. Add your site under Authentication, Settings, Authorized domains.
2. Put your web app's settings in `CONFIG` at the top of `room.js`.
3. Change the project in `.firebaserc` and the site name in `firebase.json`.
4. In Google Cloud, under APIs & Services, Credentials, limit your API key to your own site's addresses and `your-project.firebaseapp.com`, so other copies can't use it.
5. Run `npx firebase-tools deploy`.

## Credits

### Inspired by

- **Sound:** [Hyper Focus](https://www.youtube.com/@LabHyperFocus) on YouTube. The drone, ear beat, brown noise and beeps are modelled on [ADHD Focus Music, Pomodoro 25/5 × 4](https://www.youtube.com/watch?v=5OIItr_6otA) and made from scratch in code.
- **Journeys:** [Faye Can Focus](https://www.youtube.com/@FayeCanFocus) on YouTube, for timers that take you somewhere, like [From Sea To Summit](https://www.youtube.com/watch?v=_pUQ7HwEMS4).
- **Rhythm:** the [Pomodoro Technique](https://www.pomodorotechnique.com/) by Francesco Cirillo.

None of them are involved in this project.

### Research

The science on focus sounds is mixed. The app offers a sound to work to, not a proven treatment.

<details>
<summary>Six studies on this kind of sound</summary>

| Study | What it found |
|---|---|
| Woods and others (2024). [Rapid modulation in music supports attention in listeners with attentional difficulties](https://doi.org/10.1038/s42003-024-07026-3). *Communications Biology* | Pulses in the beta range helped people with more ADHD symptoms most. It tested music from Brain.fm, where two of the authors worked, not a drone like this one. |
| Woods and others (2019). [Modulation in background music influences sustained attention](https://arxiv.org/abs/1907.06909). *arXiv preprint* | A pulse of 16 Hz worked best. Also from Brain.fm. |
| Nigg and others (2024). [Do White Noise or Pink Noise Help With Task Performance in Youth With ADHD or With Elevated Attention Problems?](https://doi.org/10.1016/j.jaac.2023.12.014) *Journal of the American Academy of Child & Adolescent Psychiatry* | A small benefit with ADHD and a small cost without. It found no studies of brown noise, which this app plays. |
| Garcia-Argibay, Santed and Reales (2019). [Efficacy of binaural auditory beats in cognition, anxiety, and pain perception](https://doi.org/10.1007/s00426-018-1066-8). *Psychological Research* | Across 22 studies, a medium benefit for memory, attention, anxiety and pain. |
| Robison and others (2022). [The effect of binaural beat stimulation on sustained attention](https://doi.org/10.1007/s00426-021-01524-3). *Psychological Research* | No consistent evidence that 16 Hz beats help sustained attention. |
| Ingendoh, Posny and Heine (2023). [Binaural beats to entrain the brain?](https://doi.org/10.1371/journal.pone.0286023) *PLOS ONE* | Results disagree on whether the beats change brain rhythms. |

</details>

<details>
<summary>Two studies on breaks</summary>

| Study | What it found |
|---|---|
| Biwer and others (2023). [Understanding effort regulation: Comparing 'Pomodoro' breaks and self-regulated breaks](https://doi.org/10.1111/bjep.12593). *British Journal of Educational Psychology* | Students with planned breaks felt less tired and got similar work done in less time. |
| Albulescu and others (2022). ["Give me a break!"](https://doi.org/10.1371/journal.pone.0272460) *PLOS ONE* | Short breaks helped a little with energy and tiredness. The overall effect on performance wasn't clear. |

</details>

### Made with

The pictures were made in Blender and with custom code, and the sound is made in the browser. There are no stock photos, downloaded 3D models or audio samples. The typeface is [Familjen Grotesk](https://fonts.google.com/specimen/Familjen+Grotesk), and shared rooms run on [Firebase](https://firebase.google.com/).

## License

[MIT](LICENSE)
