import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compactCrosswalk } from '../scripts/compact-map.mjs';
import { createTeamResolver } from '../src/team-resolver.js';

const master = JSON.parse(readFileSync(new URL('../data/cbb-team-crosswalk.json', import.meta.url), 'utf8'));
const compact = compactCrosswalk(master);
const resolver = createTeamResolver(compact);

test('all master teams round-trip through every provider', () => {
  assert.equal(resolver.size, Object.keys(master.teams).length);
  for (const row of Object.values(master.teams)) {
    const canonical = resolver.find('rover', row.rover_code);
    assert.ok(canonical);
    for (const [provider, id] of [['espn',row.espn_id],['fox',row.fox_id],['kalshi',row.kalshi_id],['kalshiCode',row.kalshi_abbreviation]]) {
      assert.equal(resolver.find(provider,id), canonical);
    }
  }
});
test('known reversed Kalshi pairs and normal FOX pairs', () => {
  for (const [away,home] of [['222','2603'],['2325','2182']]) {
    const a=resolver.find('espn',away), b=resolver.find('espn',home);
    const reference={provider:'espn',away,home};
    assert.deepEqual(resolver.matchPair(reference,{provider:'kalshi',first:b.kalshi,second:a.kalshi}),{awayIndex:1,homeIndex:0});
    assert.deepEqual(resolver.matchPair(reference,{provider:'fox',first:a.fox,second:b.fox}),{awayIndex:0,homeIndex:1});
  }
});
test('unknown, duplicated or unrelated teams fail closed', () => {
  const reference={provider:'espn',away:'222',home:'2603'};
  const a=resolver.find('espn','222'), b=resolver.find('espn','2250');
  assert.equal(resolver.matchPair(reference,{provider:'kalshi',first:a.kalshi,second:b.kalshi}),null);
  assert.equal(resolver.matchPair(reference,{provider:'kalshi',first:a.kalshi,second:a.kalshi}),null);
  assert.equal(resolver.find('rover','__proto__'),null);
  assert.equal(resolver.find('kalshi','unknown'),null);
  assert.throws(()=>resolver.find('invalid','1'));
});
test('validation rejects incomplete and duplicate crosswalks', () => {
  const invalid=structuredClone(master);
  const [a,b]=Object.keys(invalid.teams);
  invalid.teams[b].kalshi_id=invalid.teams[a].kalshi_id;
  assert.throws(()=>compactCrosswalk(invalid),/Duplicate/);
  delete invalid.teams[b];
  assert.throws(()=>compactCrosswalk(invalid),/Incomplete/);
});
