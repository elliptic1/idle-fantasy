# Idle Fantasy

An original idle pixel-art questing RPG for Android and the web by TBS Enterprises (Todd Smith).

`design/` holds the first design pass (economy, procedural gear sprites, tech, listing research). The game is not affiliated with or based on any existing franchise; all names, art and music are original.

Versioning: until the production Play launch the version name is `0.0.x` (debug builds show `0.0.x-dev+<sha>`), and each bump raises the patch. `1.0.0` is reserved for the production launch. The base lives in `android/app/build.gradle` (`versionName`) and `package.json`; versionCode is separate and only ever goes up.

## Balance tools

Build [Balance Lab](tools/balance/README.md) with `node tools/balance/build.mjs` and open `dist-dev/balance.html` to compare simulated parties, progression, rewards and boss fights.
