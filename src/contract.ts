import type { NetworkRpcValue, NetworkValue } from 'mint-shared';

export interface Procedure<Args extends NetworkValue[], Result extends NetworkRpcValue> {
    parseArgs(value: readonly unknown[]): Args;
    parseResult(value: unknown): Result;
}

export type Direction = Record<string, Procedure<NetworkValue[], NetworkRpcValue>>;
export type Name<Routes> = Extract<keyof Routes, string>;
export type Args<Spec extends Direction[string]> = ReturnType<Spec['parseArgs']>;
export type Result<Spec extends Direction[string]> = ReturnType<Spec['parseResult']>;
export type Awaitable<T> = T | Promise<T>;

export function defineContract<ClientToServer extends Direction, ServerToClient extends Direction>(
    contract: { clientToServer: ClientToServer; serverToClient: ServerToClient },
) {
    return contract;
}

export function endpoint(namespace: string, method: string): string {
    if (!namespace || namespace.includes(':') || !method) {
        throw new TypeError('Expected a non-empty namespace without colons and a method name');
    }
    return `mint-rpc:${namespace}:${method}`;
}
