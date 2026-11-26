# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```sh
npm install
npm start        # webpack-dev-server in development mode, opens the browser
npm run build    # typecheck, then production build into dist/
npm run typecheck                     # tsc for the app, then for tests and configs
npm test                              # all Vitest tests once
npm run test:watch                    # watch mode
npx vitest run test/format.test.ts    # one file
npx vitest run -t "restored"          # tests whose name matches
npm run report:unit                   # open vitest-report/index.html

npx playwright install                # once: download the browsers
npm run test:e2e                      # Playwright, four browser projects
npm run test:e2e -- e2e/ui.spec.ts --project=firefox -g "fits"
npm run test:e2e -- --ui              # interactive runner
npm run test:e2e:live                 # opt-in smoke test against the real API
npm run report:e2e                    # open the last Playwright report
```

Everything is TypeScript under `strict`. Babel only strips types (`preset-typescript`), so `npm start` and the tests run even with type errors; `npm run build` and `npm run typecheck` catch them. `tsconfig.json` covers `src/` (DOM types, no Node types) and `tsconfig.tools.json` covers tests and configs. `ts-loader` is not used because TypeScript 7 has no JavaScript compiler API. Config files are run directly by their tools; `.mts` marks ES modules because `package.json` has no `type`.

There is no linter. Tests live in `test/` (not `src/`, which is copied to `dist/`), run in jsdom and need Node `^22.22.2 || ^24.15.0 || >=26`. `package-lock.json` is gitignored.

The toolchain is webpack 5, webpack-cli 7, webpack-dev-server 6 and Babel 8, which together need Node `^22.18.0 || >=24.11.0`.

Browser support is set by `browserslist` in `package.json` (read by both Babel and webpack); no polyfills are added.

The dev server listens on `localhost` only and serves everything from memory (`static: false`). Changes to copied HTML/CSS do not change the build hash, so `devServer.watchFiles` triggers their reload, delayed so the rebuild finishes first.

## End-to-end tests

Playwright specs are in `e2e/` (projects: chromium, firefox, webkit, iphone). It starts its own server on port 8090 with the production bundle. Specs import `test` from `e2e/fixtures.ts`, which fakes both Frankfurter endpoints (override `api.rates` / `api.names`) and fails a test on any uncaught page error; Bootstrap and fonts still come from the real CDNs. `e2e/live.spec.ts` runs only with `LIVE=1`. WebKit does not run XHR timeouts for requests held by `page.route`, so the timeout test uses a real server that never answers.

Reporters: Vitest uses `default` plus a single-file HTML report; Playwright uses `list` plus HTML. Report folders are gitignored.

## Architecture

Pure logic is in `src/format.ts` (number formatting), `src/filter.ts` (matching) and `src/api.ts` (response parsing and validation); `src/main.ts` holds the DOM and XHR code. `test/app.test.ts` loads the real `index.html` body, fakes `XMLHttpRequest` and re-imports `main.ts` for each test, so renaming IDs or changing how requests are made affects it.

A single-page currency converter in TypeScript, with no framework. `main.ts` gets elements through `getElement(id, Class)`, which throws at startup if `index.html` disagrees. API responses enter as `unknown` and are narrowed in `api.ts`; `RatesResult` is a success/failure union.

Assets reach `dist/` by two separate routes:

- TypeScript: `src/main.ts` is the only entry point; it and its imports are transpiled by Babel (`preset-env`) into `bundle.js`. `index.html` loads it with a hand-written `<script src="/bundle.js">` tag.
- CSS and HTML: `CopyWebpackPlugin` copies `**/*.css` and `**/*.html` from `src/` unprocessed (`patterns` with `context: 'src'`). CSS is linked from the HTML, not imported from the scripts. Order matters: Google Fonts and Bootstrap 5 (CSS only, from CDNs, pinned with an integrity hash), then `gta-vi-theme.css`, then `style.css`. The theme file is portable and kept unmodified; app layout and anything it does not cover go in `style.css`. Other file types (images, fonts) are not copied without a new pattern in `webpack.config.mts` (and in `watchFiles` for reload).

`main.ts` and `index.html` are coupled through element IDs (`base`, `sum`, `currency-indicator`, `currency-converter-form`, `isLoading`, `currency-list`, `filter-field`, `currency-filter`, `no-matches`, `error-message`). Adding a base currency means changing both the `<option>` list in the HTML and the symbol choice in `syncCurrencyIndicator`.

On submit, one shared `XMLHttpRequest` fetches `https://api.frankfurter.dev/v2/rates?base=...` (Frankfurter: free, open source, no key). The response is an array of `{date, base, quote, rate}`; the `load` handler multiplies each `rate` by the sum and rebuilds the list. Currency names come from one `/v2/currencies` request made at page load, separate from the rates; if it fails there is no error, cards just lack names, and the next submit retries. Cards are built as `.card-code`, `.card-name`, `.card-value`; the filter matches the code (`data-code`) or the name. `isLoading` is shown and hidden through `style.display`, so don't give it Bootstrap `d-*` classes (they use `!important`). `formatAmount` shows amounts between 0 and 1 with up to 4 significant digits, amounts of 1e9 or more in compact form (full number in the card's `title`), and others with two decimals and thousands separators. The sum is capped by the input's `max`. Each card sets `--chars` so CSS can shrink long values to one line. Network errors, a 10 s timeout, non-2xx statuses and malformed or empty responses all go through `showError`, which also clears old results.
