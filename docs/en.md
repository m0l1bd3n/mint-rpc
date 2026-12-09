# MiNT RPC guide

[Русская версия](ru.md) · [README](../README.md)

MiNT RPC provides typed calls between the server, game client and CEF. Server and client calls use native MiNT RPC. The WebView adapter sends JSON through the view bridge.

## Installation and build

```sh
npm install @m0l1bd3n/mint-rpc@beta
```

Client/server, two WebViews and a full HUD round trip were tested on MiNT Multiplayer 1.1.1 with beta.2. Bundle the game entry points as ESM and keep `mint-server`, `mint-client`, `mint-shared` and `natives` external. Bundle the CEF entry with your browser build. Point the WebView URL at the HTML produced by that build and include its assets in `client_files`.

## Shared contract

This example loads the current player count from the server into a CEF page. Each procedure supplies a parser for its argument tuple and a parser for its return value. TypeScript infers the method name, argument types and return type from those parsers. The parsers also run at runtime.

```ts
// sources/shared/rpc.ts
export function parseCount(value: unknown): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
        throw new TypeError('Expected a non-negative integer');
    }
    return value;
}

export const getOnline = {
    parseArgs(args: readonly unknown[]): [] {
        if (args.length !== 0) throw new TypeError('Expected no arguments');
        return [];
    },
    parseResult: parseCount,
};

export const gameContract = {
    clientToServer: { getOnline },
    serverToClient: {},
};

export const hudContract = {
    clientToBrowser: {},
    browserToClient: { getOnline },
};
```

## Game client and server

```ts
// sources/server/index.ts
import * as mint from 'mint-server';
import { resourceName } from 'mint-shared';
import { createServer } from '@m0l1bd3n/mint-rpc/server';
import { gameContract } from '../shared/rpc.js';

const rpc = createServer(resourceName, gameContract);
const unregister = rpc.handle('getOnline', (player) => {
    if (!player.valid) throw new Error('Player disconnected');
    return mint.Player.count;
});
mint.on('resourceStop', unregister);
```

On the game client, `createClient(resourceName, gameContract).call('getOnline')` returns `Promise<number>`. For the opposite route, declare the procedure under `serverToClient`, register it with `client.handle`, and call `server.call(player, method, ...args)`. The server receives the originating player from MiNT when it handles a client request. Check that player's permissions before changing game state.

## CEF to server through the game client

Register the bridge on the game client for one concrete WebView. The handler forwards only the declared `getOnline` procedure to the server.

```ts
// sources/client/index.ts
import * as mint from 'mint-client';
import { resourceName } from 'mint-shared';
import { createClient } from '@m0l1bd3n/mint-rpc/client';
import { createWebViewClient } from '@m0l1bd3n/mint-rpc/webview';
import { gameContract, hudContract } from '../shared/rpc.js';

const server = createClient(resourceName, gameContract);
let closeHud: (() => void) | undefined;

mint.on('spawned', () => {
    if (closeHud) return;
    const view = new mint.WebView('http://resource/dist/browser/index.html', true);
    const clock = { setTimeout: mint.setTimeout, clearTimeout: mint.clearTimeout };
    const rpc = createWebViewClient(view, 'hud', hudContract, clock);

    rpc.handle('getOnline', () => server.call('getOnline'));
    closeHud = () => {
        try {
            rpc.dispose();
        } finally {
            if (view.valid) view.destroy();
            closeHud = undefined;
        }
    };
});

mint.on('resourceStop', (name) => {
    if (name === resourceName) closeHud?.();
});
```

Use the matching namespace and contract in the browser entry. In this direction the browser starts the call once its bridge is available.

```ts
// sources/browser/main.ts
import { createWebViewBrowser, type WebViewPort } from '@m0l1bd3n/mint-rpc/webview';
import { hudContract } from '../shared/rpc.js';

const host = window as Window & { mint?: WebViewPort; alt?: WebViewPort };
const bridge = host.mint ?? host.alt;

if (bridge) {
    const rpc = createWebViewBrowser(bridge, 'hud', hudContract, window);
    window.addEventListener('pagehide', () => rpc.dispose(), { once: true });
    void rpc.call('getOnline').then(
        (count) => { document.body.textContent = `Online: ${count}`; },
        (error: unknown) => { console.error('Unable to load online count', error); },
    );
}
```

## WebView lifecycle and errors

- Declare game-client-to-CEF procedures under `clientToBrowser`. Register them in the browser and call them on the endpoint attached to the target WebView. Have the page emit a ready event after registering its handlers, then start client calls. Repeat the handshake on reload.
- Create one endpoint per namespace and view. Two views can register the same method independently. Call `dispose()` on the game client before destroying a view and on the page when it unloads.
- `handle` returns a function that unregisters that handler. Namespaces must be nonempty and cannot contain colons. Use the same namespace on the two ends of each route.
- WebView calls time out after 5 seconds by default. Pass the timeout in milliseconds as the fifth argument of either WebView factory. Native calls use MiNT's timeout. A WebView timeout ends local waiting while the remote handler may continue running.
- Keep CEF payloads JSON-compatible. Handle rejected calls in the UI. A remote WebView handler failure appears to the caller as `WebView RPC handler failed`.

For MiNT platform details, see the scripting reference. [MiNT scripting reference](https://docs.mint-mp.com/en/reference/scripting.html)
