import type { RpcOptions } from './supabase-client.js';
export function createCatalogDatabase(options?: RpcOptions): { load(): Promise<unknown>; revision(): Promise<unknown>; save(document: unknown, revision: number): Promise<unknown>; maintain(operation: string, confirmation: string): Promise<unknown> };
