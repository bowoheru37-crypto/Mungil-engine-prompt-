# Mungil Engine — prompt to playable game

A mobile-first game forge. One sentence goes in; a deterministic canvas game comes out,
tuned to run on entry-level Android hardware (itel A70 class and up).

This repository holds the engine core that the Mungil Studio web app runs.

## What is inside

- src/blueprint.js — the prompt reader. Turns words (English and Indonesian) into a blueprint:
  genre, art style, projection, difficulty, threat mix, world size, audio key, palette and seed.
  Also encodes and decodes a build into a share link.
- src/engine.js — the simulation: fixed 60 Hz step, player, waves, hazards, pickups, particles,
  scoring, win and loss.
- src/render.js — one canvas draw path, layered: backdrop, field grid, shadows, pickups, enemies,
  bullets, player, particles, vignette.
- src/audio.js — procedural audio from oscillators. No asset files.
- demo/index.html — a standalone page: type a prompt, forge, play.

## Run the demo

Serve the folder over http (ES modules need it):

    npx serve .
    # open http://localhost:3000/demo/

## Two rules the generator follows

1. A prompt is read, not templated. Every hint table maps words onto knobs the engine actually
   simulates: speed, hp, threat density, enemy mix, fire range, dash cooldown, hazard count,
   world size, time limit, waves or shards.
2. A build is reproducible from its seed, and every forge rolls a new seed. The same sentence
   therefore never builds the same game twice, while a shared link always replays exactly.

## Controls

Move: drag anywhere, or WASD / arrow keys.
Dash: tap the screen, or space.
Tuning: the studio exposes waves, hp, move speed and threat density; the play screen also
refines a build with an AI pass.

## Budget

One canvas, one draw path, no image or audio assets, particle cap 170, fixed 1/60 s simulation
step with a five-step catch-up limit. Target: 24 ms per frame on a 390-pixel phone.
