import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(__dirname) },
      // rpc-websockets require()s an ESM-only uuid, which Node < 22 can't load; tests never open a websocket.
      { find: /^rpc-websockets$/, replacement: path.resolve(__dirname, "tests/stubs/rpc-websockets.ts") },
      { find: /^@solana\/web3\.js$/, replacement: path.resolve(__dirname, "node_modules/@solana/web3.js/lib/index.esm.js") },
    ],
  },
  test: {
    include: ["tests/**/*.test.ts"],
    server: { deps: { inline: [/@solana/] } },
  },
});
