<p align="center">
  <img src="public/icons/icon-192.png" alt="Makkarakoira app icon" width="120">
</p>

# Makkarakoira (Sausage Dog Game)

A flying browser game with 100 levels and an endless mode. You are a dachshund
with a rotor backpack: fly over the town, eat sausages (they make the dog
longer), and dodge cats, pigeons, seagulls and big dogs.

**[Play it here](https://anssiha.github.io/sausage-dog-game/)** — works on desktop and phones, and can be installed as an app.

The game text is in Finnish.

<p align="center">
  <img src="docs/menu.png" alt="Title screen" width="49%">
  <img src="docs/night.png" alt="Gameplay at night" width="49%">
</p>

## How to play

| Input | Action |
| --- | --- |
| Arrow keys or WASD | Fly in any direction |
| Touch: press and drag | A joystick appears under your thumb and the dog flies in the direction you push, so your finger never covers the dog. Prefer flying straight to the finger? Switch **Ohjaus** on the title or game over screen. |
| Mouse: press and drag | The dog flies towards the pointer |
| `P` or `Esc` | Pause (also tap the pause button) |
| `M` | Sound on/off |
| Space or Enter | Open the level list from the title screen, and continue after a level or game over (on screen there are buttons for this too) |

**Collect**

- Sausage: +10 points and the dog grows one segment. A longer dog scores more but is a bigger target.
- Bone: +25 points.
- Golden sausage (rare): +50 points and two segments.
- Heart: an extra life (up to five).

**Avoid**

- Cats jump from the ground. They crouch first, which is your warning.
- Big dogs bark ("WOOF!"), crouch, then leap high. Fly near the top of the screen.
- Pigeons fly in waves.
- Seagulls hover and flash red, then dive at where you were.

After a game, and on the title screen next to your record, the **Jaa** button shares your score: on phones it opens the system share sheet, elsewhere it copies the message and a link to the clipboard.

A hit costs a life and 40% of the dog's segments (at least two), so a long
dog shrinks enough to dodge again. You get three lives to start with.

## Levels and endless mode

**Kentät** has 100 levels, each 35 to 60 seconds long: fly through the
finish line at the end to clear it. Level 1 is quick but easy; from there the world scrolls
faster, enemies come more often and in new kinds (pigeons from level 5,
seagulls from 12, big dogs from 20), and from level 15 two enemies sometimes
arrive together. Hearts get rarer and are gone by the last levels, and level
100 is close to impossible. Each level gives up to three stars: one for
clearing it, one for at most one hit, and one for collecting at least 70% of
the level's sausages. Clearing a level unlocks the next, and progress is
saved in the browser.

The numbers for every level come from one function, `levelParams` in
`src/levels/levelParams.ts`. The difficulty curve was tuned by letting a
simple look-ahead bot play the levels, so a human will find the middle levels
harder than the bot does; change `EASING` there to make the whole game easier
or harder.

**Loputon peli** is the endless game: it gets faster and busier over about
three minutes, with new enemies appearing one at a time, and the scenery
changes from day to sunset to night as you play. Your record is saved.

## Coins and the shop

Everything you collect also earns coins: 1 for a sausage, 2 for a bone and 5
for a golden sausage. The coins of a run are added to your total when the run
ends, whether you cleared the level or not, in both modes. In **Kauppa** you
spend them on things for the dog: hats (cap, party hat, top hat, crown),
glasses and backpack colours. Tap an item to try it on, then buy it; tap an
owned item to wear it or take it off. The items are only for looks, so the
levels stay the same for everyone. Coins and purchases are saved in the
browser.

## Running it locally

You need Node.js 22 (the version used by the deploy workflow).

```sh
npm install
npm run dev       # development server with hot reload (http://localhost:5173)
npm run build     # type-check and build to dist/
npm run preview   # serve the production build
```

In the dev server the Phaser game is available as `window.__game` in the
browser console, which is handy for experiments (for example
`__game.scene.getScene('Game').elapsed = 100` jumps ahead in time).

## Deploying to GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds and publishes the site
on every push to `main`. In the repository settings, set **Pages → Source**
to **GitHub Actions**. The workflow sets `BASE_PATH` to the repository name,
so the site works at `https://<user>.github.io/<repo>/`. To build for a
sub-path by hand: `BASE_PATH=/my-repo/ npm run build`.

## Installing and updating (PWA)

The game is a Progressive Web App: open it in Chrome, Brave or Safari and
choose "Add to home screen" / "Install". The installed app runs fullscreen
and works offline. When a new version has been published, a banner offers an
update button; the page never reloads in the middle of a game.

## Project structure

```
src/
  main.ts                 game setup, scaling to the window
  config.ts               game size and ground level
  pwa.ts                  service worker registration and update banner
  storage.ts              high score in localStorage
  audio/AudioEngine.ts    music and sound effects, all generated with Web Audio
  entities/FlyingDog.ts   the dog: a chain of segments with a rotor
  entities/Scenery.ts     scrolling town, day/night cycle
  scenes/                 Boot (textures), Menu, Game
public/icons/             app icons
scripts/make-icons.py     redraws the icons (no dependencies except macOS `sips`)
archive/platformer/       an earlier platformer prototype, kept for reference
```

## Notes

- Built with [Phaser](https://phaser.io/), TypeScript and Vite.
- There are no image or audio files: sprites are drawn with Phaser graphics at
  start-up, and music and sounds are synthesised in the browser.
- `archive/platformer/` is not part of the build.
