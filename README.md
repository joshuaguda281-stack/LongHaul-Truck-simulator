# Long Haul Truck Simulator

Long Haul is a truck-driving and fleet-management simulator. This repository
contains the browser-based prototype and the native Godot 4.4.1 edition
(version 3.0).

## Get started

### Browser prototype

Requires Node.js and npm.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. To create a production build, run
`npm run build`; the output is written to `dist/`.

### Native edition

Install Godot 4.4.1, then open `native/project.godot` in the Godot editor and
run the project (F6/F5). Native export, Android setup, multiplayer testing,
and model-generation instructions are in [DEVELOPMENT.md](DEVELOPMENT.md).

Prebuilt Windows, Linux, and Android packages are in [`packages/`](packages/).
See [QuickStart.txt](packages/QuickStart.txt) for player controls and gameplay
guidance. Dedicated convoy server setup and security notes are in
[Server.txt](packages/Server.txt).

## Project layout

- `main.js`, `style.css`, and related root JavaScript files: browser prototype.
- `native/`: Godot project and native game implementation.
- `packages/`: prebuilt packages and player/server guides.
- `public/`: browser-game images and other static assets.
- `tools/models.py`: optional native model-generation script.

## Notes

The native edition's road corridors and scenery are illustrative and compressed;
they are not surveyed routes or an open road network. Multiplayer hosting is
self-hosted; no public matchmaking service is included.
