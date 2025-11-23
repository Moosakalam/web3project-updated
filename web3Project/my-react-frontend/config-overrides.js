// my-react-frontend/config-overrides.js
console.log("--- config-overrides.js is being read by Node.js ---"); // For debugging if the file is picked up
const webpack = require('webpack');

module.exports = function override(config, env) {
    console.log("--- Webpack override function is being EXECUTED ---"); // For debugging if this function runs

    // Fallbacks for Node.js core modules
    config.resolve.fallback = {
        ...(config.resolve.fallback || {}), // Preserve existing fallbacks, if any
        "crypto": require.resolve("crypto-browserify"),
        "stream": require.resolve("stream-browserify"),
        "assert": require.resolve("assert/"), // Note the trailing slash for 'assert'
        "http": require.resolve("stream-http"),
        "httpses": require.resolve("https-browserify"),
        "os": require.resolve("os-browserify/browser"),
        "url": require.resolve("url/"),     // Note the trailing slash for 'url'
        "zlib": require.resolve("browserify-zlib"),
        "buffer": require.resolve("buffer/"), // Note the trailing slash for 'buffer'
        "process": require.resolve("process/browser"),
        "vm": require.resolve("vm-browserify")      // Polyfill for 'vm'
    };

    // Provide 'process' and 'Buffer' globally if modules expect them implicitly
    config.plugins = (config.plugins || []).concat([
        new webpack.ProvidePlugin({
            process: 'process/browser.js', // Point directly to the file
            Buffer: ['buffer', 'Buffer'],  // Buffer: Buffer from 'buffer' package
        }),
    ]);

    // Optional: Suppress "Failed to parse source map" warnings
    // These are often from third-party packages and don't usually affect functionality.
    config.ignoreWarnings = [
        ...(config.ignoreWarnings || []), // Preserve existing ignored warnings, if any
        /Failed to parse source map/  // Regex to match the warning message
    ];

    console.log("--- Webpack config has been overridden with all polyfills ---"); // For debugging
    return config;
};