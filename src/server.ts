import * as mint from 'mint-server';
import type { NetworkRpcValue, NetworkValue } from 'mint-shared';
import { endpoint, type Args, type Awaitable, type Direction, type Name, type Result } from './contract.js';

export function createServer<C extends Direction, S extends Direction>(
    namespace: string,
    contract: { clientToServer: C; serverToClient: S },
) {
    return {
        async call<K extends Name<S>>(player: mint.Player, method: K, ...args: Args<S[K]>): Promise<Result<S[K]>> {
            const spec = contract.serverToClient[method];
            const response = await player.emitRpc(endpoint(namespace, method), ...spec.parseArgs(args));
            return spec.parseResult(response) as Result<S[K]>;
        },
        handle<K extends Name<C>>(method: K, handler: (player: mint.Player, ...args: Args<C[K]>) => Awaitable<Result<C[K]>>) {
            const name = endpoint(namespace, method);
            const spec = contract.clientToServer[method];
            const listener = async (player: mint.Player, ...args: NetworkValue[]): Promise<NetworkRpcValue> =>
                spec.parseResult(await handler(player, ...spec.parseArgs(args) as Args<C[K]>));
            mint.onRpc(name, listener);
            return () => mint.offRpc(name, listener);
        },
    };
}
