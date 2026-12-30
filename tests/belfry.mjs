import assert from 'node:assert/strict';
import { generate } from '../game/world.js';

for (let seed = 0; seed < 1000; seed++) {
  const {rooms, F, id, start, exit, open} = generate(seed, 1, true);
  const bell = rooms.find(o => o.belfry);
  assert(bell && F.o[id(bell.cx,bell.cz)] === 'C', 'Missing bell on seed ' + seed);
  const reached = new Set([id(start.cx,start.cz)]);
  const queue = [[start.cx,start.cz]];
  for(const [x,z] of queue) {
    for(const [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]) {
      if(!open(a,b) || reached.has(id(a,b)) || !F.pass(x,z,a,b,true)) continue;
      reached.add(id(a,b));
      queue.push([a,b]);
    }
  }
  for(const o of [bell,exit]) assert(reached.has(id(o.cx,o.cz)), 'Unreachable on seed ' + seed);
}
console.log('1,000 first floors with reachable bell and exit');
