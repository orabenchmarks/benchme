/** Where the repository's files are read: the pages link a scenario's write-up, its public task list and a site's tool catalog there. */
export const SOURCE_URL = "https://github.com/orabenchmarks/benchme";

/** A file of the repository, as a page links it. */
export const blob = (path: string): string => `${SOURCE_URL}/blob/main/${path}`;
