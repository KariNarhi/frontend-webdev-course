# Currency Converter

A single-page web app that converts a sum in euros or US dollars into about 200 currencies and crypto assets, built with TypeScript and no framework.

## Features

- Converts from **EUR** or **USD**, using rates from the [Frankfurter API](https://frankfurter.dev/)
- Shows each result as a card with the currency code, full name and value
- Filters results by code or name (for example `sek` or `krona`)
- Keeps numbers readable: small values keep up to 4 significant digits, and values from one billion up are shortened (`1.01B`, `3.3T`)
- Accepts sums up to 1 trillion
- Shows a message for network errors, API errors, bad responses and requests taking over 10 seconds
- Responsive, GTA VI-inspired "Vice City" theme for desktop and mobile

## Technologies

| Area    | Used                                                                 |
| ------- | -------------------------------------------------------------------- |
| App     | TypeScript (ES modules), HTML, CSS, no framework                     |
| Styling | Bootstrap 5.3 (CSS only), Bebas Neue and Poppins fonts, custom theme |
| Data    | Frankfurter API v2 (free, open source, no API key)                   |
| Build   | webpack 5, Babel 8, webpack-dev-server, TypeScript 7 type checking   |
| Testing | Vitest with jsdom, Playwright                                        |

## Getting started

You need [Node.js](https://nodejs.org/) `^22.22.2`, `^24.15.0` or `26` and newer.

```sh
npm install
npm start
```

`npm start` opens the app at <http://localhost:8080> and reloads it when you edit files in `src/`. The server is reachable only from your own computer.

To make a production build:

```sh
npm run build
```

The build checks types first and stops on errors. `npm run typecheck` runs only the check; `npm start` and the tests do not check types.

The result is in `dist/`. Serve it from the root of a web server: the page loads its script from `/bundle.js`, so opening `index.html` directly from disk does not work.

## Testing

| Command                 | What it does                                                                      |
| ----------------------- | --------------------------------------------------------------------------------- |
| `npm test`              | Unit and DOM tests (Vitest)                                                       |
| `npm run test:watch`    | The same, rerun on changes                                                        |
| `npm run test:e2e`      | End-to-end tests in Chromium, Firefox, WebKit and an emulated iPhone (Playwright) |
| `npm run test:e2e:live` | Smoke test against the real Frankfurter API                                       |
| `npm run report:unit`   | Opens the Vitest HTML report (uses the macOS `open` command)                      |
| `npm run report:e2e`    | Opens the Playwright HTML report                                                  |

Before the first end-to-end run, download the test browsers:

```sh
npx playwright install
```

The end-to-end tests fake the exchange rate API, except for the live smoke test. They still need a network connection to load Bootstrap and the fonts.

## Project structure

```
src/
  index.html          Page markup
  main.ts             Entry point: DOM handling and API requests
  api.ts              Validates API responses
  format.ts           Formats converted amounts
  filter.ts           Matches the filter text
  gta-vi-theme.css    Portable theme
  style.css           App layout and overrides
test/                 Vitest tests
e2e/                  Playwright tests and fixtures
webpack.config.mts    Build and dev server settings
tsconfig*.json        Type checking: app, and tests with configs
```

On submit, `main.ts` requests the rates for the selected base, `api.ts` checks the response, and each rate is multiplied by the sum, formatted by `format.ts` and shown as a card. Currency names are loaded separately, so conversion works even without them.

## Good to know

- The rates are daily reference rates from a third-party service, provided without warranty. Do not rely on them for trading or payments.
- Using the app makes your browser contact Frankfurter (rates and names), jsDelivr (Bootstrap) and Google Fonts.
- Supported browsers follow the `defaults` [Browserslist](https://browsersl.ist/) query. Internet Explorer is not supported.
