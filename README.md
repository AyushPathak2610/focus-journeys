# Focus journeys

A Pomodoro timer that turns each work session into a journey. Climb a mountain, ride a night train or fill a library with books while you focus, on your own or in sync with friends.

**Try it: [focus-journeys.web.app](https://focus-journeys.web.app)** (free, no account)

![A shared session: three people climbing the same mountain on the same clock](docs/session.jpg)

## What it does

- **24 journeys.** The scene moves forward as you focus. Names, light and goals change every time, and you see every journey once before any comes back.
- **Your own rhythm.** Focus for 5 to 120 minutes, break for 1 to 45, with up to 12 blocks per journey and 6 journeys in a row.
- **Sound for concentrating.** A deep drone and quiet brown noise, made in your browser, with separate volume controls.
- **A collection.** Finished journeys are kept in your browser.
- **A light mode** that is almost still, for older computers and saving battery.

## Focus with friends

1. Press **With friends**, add your name and open a room.
2. Send the invite link or the six-character code.
3. Press **Start focusing**. Everyone gets the same journey, clock and breaks.

The host can pause, skip, add time or end the session. If the host leaves, someone else in the room takes over. Anyone with the code can see the names and tasks in the room. Those are removed when people leave, and a code works for 24 hours.

<img src="docs/phone.jpg" alt="The same session on a phone, as a guest" width="260">

## Run it on your computer

There is nothing to install or build. With Python:

```
python -m http.server 8000 --bind 127.0.0.1
```

Then open http://127.0.0.1:8000. Rooms opened there use the same service as the live site.

## How it works

The app is plain HTML, CSS and JavaScript.

| File | What it holds |
|---|---|
| `index.html` | The scenes, sound, timer and screens |
| `room.js` | Shared rooms, loaded from Firebase only when someone opens one |
| `database.rules.json` | Who may read and change what in a room |
| `img/` | The painted scenes |

A room shares one small timer record, written only when the host changes something. Each device works out the blocks and breaks from that record using the server's clock, so a wrong computer clock or a short connection drop doesn't put anyone out of step.

## Tests

The timer tests need only Node:

```
node --test tests/timer.test.js
```

The other two also need Java, Chrome and a local copy of Firebase. Start the web server above and the emulators:

```
npm install --no-save playwright-core
npx firebase-tools@14.25.0 emulators:start --only auth,database --project demo-focus
```

Then, in another terminal:

```
node --test tests/rules.test.js
node --test tests/rooms.test.js
```

## Credits

**Method:** the [Pomodoro Technique](https://www.pomodorotechnique.com/) by Francesco Cirillo.

**Research on focus, breaks and sound:**

- Biwer, F., Wiradhany, W., oude Egbrink, M. and de Bruin, A. (2023). [Understanding effort regulation: Comparing 'Pomodoro' breaks and self-regulated breaks](https://doi.org/10.1111/bjep.12593). *British Journal of Educational Psychology.* Students with planned breaks felt less tired and got similar work done in less time.
- Albulescu, P. and others (2022). ["Give me a break!" A systematic review and meta-analysis on the efficacy of micro-breaks for increasing well-being and performance](https://doi.org/10.1371/journal.pone.0272460). *PLOS ONE.* Short breaks helped a little with energy and tiredness. The overall effect on performance wasn't clear.
- Garcia-Argibay, M., Santed, M. and Reales, J. (2019). [Efficacy of binaural auditory beats in cognition, anxiety, and pain perception: a meta-analysis](https://doi.org/10.1007/s00426-018-1066-8). *Psychological Research.* Found a medium benefit overall.
- Ingendoh, R., Posny, E. and Heine, A. (2023). [Binaural beats to entrain the brain?](https://doi.org/10.1371/journal.pone.0286023) *PLOS ONE.* Found mixed evidence that the beats change brain rhythms.
- Nigg, J. and others (2024). [Do White Noise or Pink Noise Help With Task Performance in Youth With ADHD or With Elevated Attention Problems?](https://doi.org/10.1016/j.jaac.2023.12.014) *Journal of the American Academy of Child & Adolescent Psychiatry.* A small benefit with ADHD and a small cost without. It found no studies of brown noise, which this app plays.

**Made with:** [Familjen Grotesk](https://fonts.google.com/specimen/Familjen+Grotesk) and [Firebase](https://firebase.google.com/).

## Host your own copy

1. Create a Firebase project with a Realtime Database and anonymous sign-in.
2. Put your web app's settings in `CONFIG` at the top of `room.js`.
3. Change the project in `.firebaserc` and the site name in `firebase.json`.
4. Run `npx firebase-tools deploy`.
