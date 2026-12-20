import { main as fetchUpstream } from './fetch-upstream.mjs';
import { main as parse } from './parse-upstream.mjs';
import { main as transform } from './transform-content.mjs';
import { main as build } from './build-page.mjs';

await fetchUpstream();
await parse();
await transform();
await build();
