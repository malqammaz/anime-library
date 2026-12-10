export const projectUrl: string;
export const publishableKey: string;
export interface RpcOptions { apiKey?: string; token?: string; fetchImpl?: typeof fetch; timeout?: number; keepalive?: boolean }
export function callRpc(name: string, body?: Record<string, unknown>, options?: RpcOptions): Promise<unknown>;
