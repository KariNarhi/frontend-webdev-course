/** @file webpack configuration (CommonJS). */

let path = require("path");
let CopyWebpackPlugin = require("copy-webpack-plugin");

/**
 * Build and dev server settings. JavaScript goes through Babel into bundle.js;
 * HTML and CSS are copied as they are.
 *
 * @type {import("webpack").Configuration}
 */
module.exports = {
  // main.js pulls in the other modules through its imports
  entry: {
    app: ["./src/main.js"],
  },
  // index.html loads /bundle.js with a hand-written script tag
  output: {
    path: path.resolve(__dirname, "dist"),
    publicPath: "/",
    filename: "bundle.js",
  },
  // Transpile for the browsers in package.json "browserslist"
  module: {
    rules: [
      {
        test: /\.js$/,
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
