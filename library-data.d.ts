import type { Library, LibraryRoute } from './frontend/src/types/library.ts';
export function normalizeLibrary(data: unknown): Library;
export function parseLibraryRoute(hash: string, library: Library): LibraryRoute;
