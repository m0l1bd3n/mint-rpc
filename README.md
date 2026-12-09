# mint-rpc

Typed RPC for MiNT Multiplayer. Call procedures between server and game client using native MiNT RPC, or between the game client and a specific CEF WebView.

[English guide](docs/en.md) · [Руководство на русском](docs/ru.md) · [npm package](https://www.npmjs.com/package/@m0l1bd3n/mint-rpc)

## Install

```sh
npm install @m0l1bd3n/mint-rpc@beta
```

## Quick start

Define a shared contract, register a server handler and call it from the game client. The [English guide](docs/en.md#shared-contract) includes the complete contract and a working CEF-to-server HUD example.

```ts
// Server
const rpc = createServer(resourceName, gameContract);
rpc.handle('getOnline', () => mint.Player.count);

// Game client
const rpc = createClient(resourceName, gameContract);
const count = await rpc.call('getOnline'); // number
```

| Route | Register | Call |
| --- | --- | --- |
| Game client → server | `server.handle(method, handler)` | `client.call(method, ...args)` |
| Server → game client | `client.handle(method, handler)` | `server.call(player, method, ...args)` |
| Game client ↔ CEF | `endpoint.handle(method, handler)` | `endpoint.call(method, ...args)` |

Contracts describe each direction, parse incoming arguments and validate results. WebView endpoints are scoped to one window. See the guides for bundling and cleanup.

## Build from source

```sh
npm ci
npm run build
npm pack
```
