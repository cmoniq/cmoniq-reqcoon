import { useTestCache } from "./cache-env.js"

/**
 * The cache of every test process.
 *
 * `node --test` runs every test file in a process of its own, and it passes the flags of
 * the run to every one of them: this file is loaded before the first test of each
 * process, so that each of them gets a cache of its own and reads no record of another
 * test.
 */
useTestCache()
