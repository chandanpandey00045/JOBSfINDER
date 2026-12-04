import { adzuna, jooble, remotive } from "./aggregators";
import { ashby, greenhouse, lever } from "./boards";
import { careers } from "./careers";
import type { Fetcher } from "./types";

/** Sources that can be synced automatically. Everything else is user-assisted. */
export const FETCHERS: Record<string, Fetcher> = { greenhouse, lever, ashby, adzuna, jooble, remotive, careers };
