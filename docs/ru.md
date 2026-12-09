# Руководство по MiNT RPC

[English version](en.md) · [README](../README.md)

MiNT RPC добавляет типизированные вызовы между сервером, игровым клиентом и CEF. Для сервера и клиента используется штатный RPC MiNT. Адаптер WebView передаёт JSON через мост окна.

## Установка и сборка

```sh
npm install @m0l1bd3n/mint-rpc@beta
```

Сервер, клиент, два WebView и полный маршрут HUD проверены на MiNT Multiplayer 1.1.1 со сборкой beta.2. Собирайте серверную и клиентскую точки входа в ESM. Оставьте `mint-server`, `mint-client`, `mint-shared` и `natives` внешними модулями. Включите точку входа CEF в браузерную сборку. В URL WebView укажите получившийся HTML, а его ресурсы добавьте в `client_files`.

## Общий контракт

В примере страница CEF запрашивает у сервера число игроков. Каждой процедуре соответствуют парсер кортежа аргументов и парсер результата. Из их сигнатур TypeScript выводит имя метода, типы аргументов и результата. Парсеры также выполняются во время работы игры.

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

## Игровой клиент и сервер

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

На игровом клиенте `createClient(resourceName, gameContract).call('getOnline')` возвращает `Promise<number>`. Для обратного направления объявите процедуру в `serverToClient`, зарегистрируйте её через `client.handle` и вызовите `server.call(player, method, ...args)`. В серверный обработчик входящего запроса MiNT передаёт игрока, который его отправил. Перед изменением игрового состояния проверяйте его права.

## Из CEF на сервер через игровой клиент

Зарегистрируйте мост на игровом клиенте для конкретного WebView. Обработчик передаёт на сервер объявленную процедуру `getOnline`.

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

В точке входа браузера используйте то же пространство имён и тот же контракт. В этом направлении браузер начинает вызов после получения доступа к мосту.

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

## Жизненный цикл WebView и ошибки

- Процедуры из клиента в CEF объявляйте в `clientToBrowser`. Регистрируйте их в браузере и вызывайте через RPC-объект нужного WebView. Пусть страница отправляет событие готовности после регистрации обработчиков. После него клиент может вызывать процедуры. При перезагрузке дождитесь нового сигнала.
- Создавайте один RPC-объект на каждую пару окна и пространства имён. Два окна могут независимо регистрировать одноимённые процедуры. Вызывайте `dispose()` на клиенте перед уничтожением окна, а на странице при выгрузке.
- `handle` возвращает функцию удаления обработчика. Пространство имён должно быть непустым и без двоеточий. На обоих концах каждого маршрута используйте одинаковое значение.
- Вызов WebView по умолчанию ждёт 5 секунд. Пятый аргумент обеих фабрик WebView задаёт таймаут в миллисекундах. Для штатных вызовов действует таймаут MiNT. Таймаут WebView завершает локальное ожидание, пока удалённый обработчик может продолжать работу.
- Передавайте между клиентом и CEF значения, совместимые с JSON. Обрабатывайте отклонённые вызовы в интерфейсе. При сбое удалённого обработчика вызывающая сторона получает ошибку `WebView RPC handler failed`.

Подробности API платформы см. в справочнике MiNT. [MiNT scripting reference](https://docs.mint-mp.com/en/reference/scripting.html)
