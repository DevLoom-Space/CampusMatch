# CampusMatch Mobile

## Local setup

1. Install dependencies.

```bash
npm install
```

2. Create a local environment file from `.env.example` and set your API host.

```bash
copy .env.example .env
```

3. Start the app.

```bash
npx expo start
```

## Android dev build stability

If Metro crashes on Windows with errors like `Unable to deserialize cloned data`,
`Data cannot be cloned, out of memory`, or a random black screen after the dev
build reloads, use the supported Node LTS line for this project and start Metro
with a larger heap and fewer workers.

Recommended local setup:

```bash
nvm use
npm run start:dev-client:stable
```

Then, in a second terminal if needed:

```bash
npm run android:install
```

Notes:

- This project targets `Node 20.19.x` via `.nvmrc` and `package.json#engines`.
- `start:dev-client:stable` clears Metro cache, raises Node heap to `6144MB`,
  and limits Metro worker count to reduce Windows OOM crashes.
- `android:install` installs/launches the dev build without starting a second
  bundler process.

## Performance checks

Use both of these modes when comparing responsiveness:

```bash
npm run start
npm run start:perf
```

- `npm run start` keeps the normal development experience and dev client workflow.
- `npm run start:perf` runs Expo with `--no-dev --minify`, which is much closer to real JS runtime performance and is the right way to sanity-check tab switching, refresh speed, and chat smoothness before blaming app architecture.

Suggested comparison flow:

1. Run the app normally and note slow tab switches, pull-to-refresh, or chat jank.
2. Run `npm run start:perf` against the same dev build/dev client.
3. If the issue mostly disappears in `start:perf`, dev-mode overhead is a major factor.
4. If the issue still reproduces strongly in `start:perf`, treat it as a real runtime bottleneck.

## API configuration

The app reads `EXPO_PUBLIC_API_BASE_URL` and automatically normalizes it to include `/api` when needed.

Examples:

```bash
EXPO_PUBLIC_API_BASE_URL=http://192.168.100.20:8000
EXPO_PUBLIC_API_BASE_URL=https://api.your-domain.com/api
```

If the variable is not set, the app falls back to the current local development URL defined in `src/api/client.ts`.

## Release builds

This project includes `eas.json` profiles for `development`, `preview`, and `production` builds.

Typical commands:

```bash
npx eas build --platform android --profile preview
npx eas build --platform android --profile production
npx eas build --platform ios --profile production
```

Before store submission, make sure you:

- Set `EXPO_PUBLIC_API_BASE_URL` to your production backend.
- Replace the in-app Privacy Policy and Terms text with final legal copy.
- Verify app identifiers, icons, splash assets, and store listing details.
- Smoke test login, discovery, follow, home feed, posts, stories, and chat media on a release build.
