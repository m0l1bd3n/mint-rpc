import * as mint from 'mint-client';
import type { NetworkRpcValue, NetworkValue } from 'mint-shared';
import { endpoint, type Args, type Awaitable, type Direction, type Name, type Result } from './contract.js';

export function createClient<C extends Direction, S extends Direction>(
    namespace: string,
    contract: { clientToServer: C; serverToClient: S },
) {
    return {
        async call<K extends Name<C>>(method: K, ...args: Args<C[K]>): Promise<Result<C[K]>> {
            const spec = contract.clientToServer[method];
            const response = await mint.emitRpc(endpoint(namespace, method), ...spec.parseArgs(args));
            return spec.parseResult(response) as Result<C[K]>;
        },
        handle<K extends Name<S>>(method: K, handler: (...args: Args<S[K]>) => Awaitable<Result<S[K]>>) {
            const name = endpoint(namespace, method);
            const spec = contract.serverToClient[method];
            const listener = async (...args: NetworkValue[]): Promise<NetworkRpcValue> =>
                spec.parseResult(await handler(...spec.parseArgs(args) as Args<S[K]>));
            mint.onRpc(name, listener);
            return () => mint.offRpc(name, listener);
        },
    };
}
