# mint-rpc

Typed RPC for MiNT Multiplayer. Server and game client calls use native MiNT RPC.
The WebView adapter supports bidirectional, JSON-based calls scoped to one view.

## Install

Configure your npm scope in the consuming project:

```ini
@m0l1bd3n:registry=https://npm.pkg.github.com
```

Authenticate to GitHub Packages with a token that has package read access, then
install the version you want to use.

```sh
npm install --save-exact @m0l1bd3n/mint-rpc@0.1.0-beta.2
```

## API

- `@m0l1bd3n/mint-rpc` exports `defineContract` for native RPC.
- `@m0l1bd3n/mint-rpc/server` and `/client` export `createServer` and
  `createClient`. A shared contract describes each direction and validates
  arguments and results. `handle` returns an unsubscribe function.
- `@m0l1bd3n/mint-rpc/webview` exports `createWebViewClient` and
  `createWebViewBrowser`. Pass the view or browser bridge and the runtime clock.
  Wait for page readiness, use one endpoint per namespace and view, and dispose
  it when the page or view is closed. Establish readiness again after reload.

When bundling a MiNT resource, include this package in the resource bundle and
leave native modules such as `mint-client`, `mint-server` and `mint-shared`
external.

## Build

```sh
npm ci
npm run build
npm pack
```
