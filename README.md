# Emberfrost: Court of Beasts

An animated chess game for the browser. The Frost Court (white) and the Ember Court (black) are
two courts of beasts, and every capture is a short battle where the attacker fights the defender.

Emberfrost is an original game in the spirit of animated "battle chess" games. Its name, beasts,
art, animations and sounds were made for this project. All art is drawn in code on a canvas, and
all sound is made live with the Web Audio API, so there are no image or audio files.

## Play

Open `index.html` in a modern browser. Nothing needs to be installed or built.

For the best result, serve the folder over HTTP so the computer opponent can think in a
background worker:

```
npx serve .
# or
python3 -m http.server 8000
```

When the page is opened straight from disk, some browsers block the worker. The game then
thinks on the main thread instead, with a shorter time limit, so it still works.

To put it on GitHub Pages: in the repository's Settings, open Pages, choose "Deploy from a
branch", pick `main` and `/ (root)`, and save.

## The beasts

| Piece  | Beast            | How it moves and fights                                  |
|--------|------------------|----------------------------------------------------------|
| Pawn   | Hedgehog Squire  | Hops along; rolls into a spiky ball and jabs with a spear |
| Knight | Stag Runner      | Gallops or leaps in an arc; charges and tosses with antlers |
| Bishop | Owl Oracle       | Takes off and glides; casts a rune and a beam of light   |
| Rook   | Tower Tortoise   | Plods with a dust trail; lobs a boulder from its tower   |
| Queen  | Wyvern Matriarch | Flies; breathes frost (Frost Court) or fire (Ember Court) |
| King   | Bear Sovereign   | Strides; smashes with a scepter                          |

Each of the 6 attackers has its own attack, and each of the 5 defenders it can meet (a king is
never captured) has its own reaction and defeat, so all 30 pairings play out differently. Moves
without a capture are animated too: each beast travels in its own way, castling moves the king
and rook together, en passant and promotion have their own scenes, and check and checkmate get
a short scene with the king.

## How to play

- Click or tap a beast of the side to move, then click or tap a highlighted square. You can also
  drag a beast to its square.
- **New game** chooses between playing the computer (with your side and one of five levels:
  Hatchling, Squire, Knight, Warden, Sovereign) and two players on one device.
- **Undo** takes back your last move (against the computer it takes back both moves).
- **Flip** turns the board around.
- **Beasts** shows which beast is which piece.
- **Settings**: animation speed, capture battles (full, short or off), camera zoom for battles,
  move hints, sound and volume.
- While an animation plays, press **Skip**, Space, Enter or Esc to jump to the end.
- Keyboard: Ctrl+Z undoes, F flips the board.

The game in progress and your settings are kept in the browser's local storage, so reloading
the page picks up where you left off.

## Rules

Full chess rules: castling, en passant, promotion (to any piece), check, checkmate, stalemate,
and draws by the fifty-move rule, threefold repetition and insufficient material. The move
generator is checked with perft against known node counts.

## Tests

Tests use Node's built-in test runner (Node 18 or later), with no dependencies:

```
npm test
```

They cover the rules engine (perft, special moves, draws, SAN), the computer opponent (legal
moves at every level, simple tactics), the animation timeline (easing, skipping), and every
battle scene and move scene, run against a mock canvas that flags bad drawing calls.

## Project layout

```
index.html        page and dialogs
css/style.css     layout and look
js/chess.js       rules engine
js/ai.js          computer opponent (alpha-beta search)
js/ai-worker.js   runs the opponent in a Web Worker
js/anim.js        tweens, easing and timelines
js/view.js        pseudo-3D camera and board projection
js/beasts.js      the beasts, drawn and posed in code
js/fx.js          particles, decals and screen shake
js/scenes.js      move, battle, check and mate scenes
js/render.js      draws a frame
js/audio.js       synthesized sound effects
js/app.js         the game: input, panel, dialogs, saving
tests/            node:test suites
```
