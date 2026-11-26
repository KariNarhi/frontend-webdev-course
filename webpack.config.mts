/**
 * @file webpack configuration. Node runs this TypeScript file directly; .mts marks
 * it as an ES module, so it uses import.meta.dirname instead of __dirname.
 */

import path from "node:path";
import CopyWebpackPlugin from "copy-webpack-plugin";
import type { Configuration } from "webpack";
// Adds the devServer field to the Configuration type
import type {} from "webpack-dev-server";

/**
 * Build and dev server settings. TypeScript goes through Babel into bundle.js
 * (types are stripped, not checked; "npm run typecheck" does that). HTML and CSS
 * are copied as they are.
 */
const config: Configuration = {
  // main.ts pulls in the other modules through its imports
  entry: {
    app: ["./src/main.ts"],
  },
  // index.html loads /bundle.js with a hand-written script tag
  output: {
    path: path.resolve(import.meta.dirname, "dist"),
    publicPath: "/",
    filename: "bundle.js",
  },
  // Lets imports such as "./api" find the .ts files
  resolve: {
    extensions: [".ts", "..."],
  },
  // Transpile for the browsers in package.json "browserslist"
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
        },
      },
    ],
  },
  // Used by "npm start" and by the Playwright tests
  devServer: {
    // Not reachable from the local network
    host: "localhost",
    // Everything is served from memory, never from an old dist/
    static: false,
    // Copied files don't change the build hash, so they need their own reload.
    // The delay lets the rebuild finish before the page is loaded again.
    watchFiles: {
      paths: ["src/**/*.html", "src/**/*.css"],
      options: { awaitWriteFinish: { stabilityThreshold: 500 } },
    },
  },
  // Copies src/**/*.css and *.html to the output root, without "src/"
  plugins: [
    new CopyWebpackPlugin({
      patterns: [
        { from: "**/*.css", context: "src" },
        { from: "**/*.html", context: "src" },
      ],
    }),
  ],
};

export default config;
