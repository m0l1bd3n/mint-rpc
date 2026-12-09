import { endpoint } from './contract.js';

export interface WebViewPort {
    emit(event: string, value: string): void;
    on(event: string, listener: (value: unknown) => void): void;
    off(event: string, listener: (value: unknown) => void): void;
}

export type WebViewValue = null | boolean | number | string | WebViewValue[] | { [key: string]: WebViewValue };
type Direction = Record<string, {
    parseArgs(value: readonly unknown[]): WebViewValue[];
    parseResult(value: unknown): WebViewValue | undefined;
}>;

type Spec = Direction[string];
type Name<Routes> = Extract<keyof Routes, string>;
type Args<T extends Spec> = ReturnType<T['parseArgs']>;
type Result<T extends Spec> = ReturnType<T['parseResult']>;
type Awaitable<T> = T | Promise<T>;

type Frame =
    | { kind: 'request'; id: string; method: string; args: unknown[] }
    | { kind: 'success'; id: string; value?: unknown }
    | { kind: 'failure'; id: string };

export interface WebViewClock {
    setTimeout(callback: () => void, delay: number): number;
    clearTimeout(id: number): void;
}

type Pending = {
    resolve(value: unknown): void;
    reject(error: Error): void;
    timer: number;
};

function decode(raw: unknown): Frame | undefined {
    if (typeof raw !== 'string') return;
    try {
        const value = JSON.parse(raw);
        if (!value || typeof value.id !== 'string') return;
        if (value.kind === 'success' || value.kind === 'failure') return value;
        if (value.kind === 'request' && typeof value.method === 'string' && Array.isArray(value.args)) {
            return value;
        }
    } catch {
        // Ignore invalid frames.
    }
}

function connect<Out extends Direction, In extends Direction>(
    port: WebViewPort,
    namespace: string,
    side: 'client' | 'browser',
    outgoing: Out,
    incoming: In,
    timeoutMs: number, clock: WebViewClock,
) {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
        throw new RangeError('Invalid WebView RPC timeout');
    }
    const receive = endpoint(namespace, `webview:${side}`);
    const send = endpoint(namespace, `webview:${side === 'client' ? 'browser' : 'client'}`);
    const session = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const handlers = new Map<string, (args: unknown[]) => Promise<unknown>>();
    const pending = new Map<string, Pending>();
    let sequence = 0;
    let closed = false;

    function take(id: string) {
        const call = pending.get(id);
        if (call) {
            pending.delete(id);
            clock.clearTimeout(call.timer);
        }
        return call;
    }

    async function respond(frame: Extract<Frame, { kind: 'request' }>) {
        const handler = handlers.get(frame.method);
        let reply: string;
        try {
            if (!handler) throw new Error('Unknown WebView RPC procedure');
            const value = await handler(frame.args);
            reply = JSON.stringify({ kind: 'success', id: frame.id, value });
        } catch {
            reply = JSON.stringify({ kind: 'failure', id: frame.id });
        }
        if (!closed) port.emit(send, reply);
    }

    function listener(raw: unknown) {
        const frame = decode(raw);
        if (closed || !frame) return;
        if (frame.kind === 'request') {
            void respond(frame).catch(() => {
                // A destroyed view can fail to send. The caller has a deadline.
            });
            return;
        }
        const call = take(frame.id);
        if (frame.kind === 'success') call?.resolve(frame.value);
        else call?.reject(new Error('WebView RPC handler failed'));
    }

    port.on(receive, listener);

    return {
        async call<K extends Name<Out>>(method: K, ...args: Args<Out[K]>): Promise<Result<Out[K]>> {
            if (closed) throw new Error('WebView RPC closed');
            const spec = outgoing[method];
            const id = `${session}:${++sequence}`;
            const request = JSON.stringify({ kind: 'request', id, method, args: spec.parseArgs(args) });
            const result = await new Promise<unknown>((resolve, reject) => {
                const timer = clock.setTimeout(() => {
                    take(id)?.reject(new Error('WebView RPC timed out'));
                }, timeoutMs);
                pending.set(id, { resolve, reject, timer });
                try {
                    port.emit(send, request);
                } catch (error) {
                    take(id);
                    reject(error);
                }
            });
            return spec.parseResult(result) as Result<Out[K]>;
        },
        handle<K extends Name<In>>(method: K, handler: (...args: Args<In[K]>) => Awaitable<Result<In[K]>>) {
            if (closed) throw new Error('WebView RPC closed');
            if (handlers.has(method)) throw new Error(`WebView RPC already registered: ${method}`);
            const spec = incoming[method];
            const wrapped = async (args: unknown[]) =>
                spec.parseResult(await handler(...spec.parseArgs(args) as Args<In[K]>));
            handlers.set(method, wrapped);
            return () => {
                if (handlers.get(method) === wrapped) handlers.delete(method);
            };
        },
        dispose() {
            if (closed) return;
            closed = true;
            handlers.clear();
            for (const id of pending.keys()) take(id)?.reject(new Error('WebView RPC closed'));
            port.off(receive, listener);
        },
    };
}

type Contract<C extends Direction, B extends Direction> = { clientToBrowser: C; browserToClient: B };

export function createWebViewClient<C extends Direction, B extends Direction>(
    view: WebViewPort, namespace: string, contract: Contract<C, B>, clock: WebViewClock, timeoutMs = 5000,
) {
    return connect(view, namespace, 'client', contract.clientToBrowser, contract.browserToClient, timeoutMs, clock);
}

export function createWebViewBrowser<C extends Direction, B extends Direction>(
    bridge: WebViewPort, namespace: string, contract: Contract<C, B>, clock: WebViewClock, timeoutMs = 5000,
) {
    return connect(bridge, namespace, 'browser', contract.browserToClient, contract.clientToBrowser, timeoutMs, clock);
}
