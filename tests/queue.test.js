'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readOrdinal, readLists } = require('../src/queue.js');

test('queue places read the way the game writes them', () => {
  assert.deepEqual([1, 2, 3, 4, 10].map(readOrdinal), ['1st', '2nd', '3rd', '4th', '10th']);
  assert.deepEqual([11, 12, 13, 21, 22, 23, 111].map(readOrdinal), ['11th', '12th', '13th', '21st', '22nd', '23rd', '111th']);
});

test('a game state splits into playing, the queue in the order they joined it, and spectators', () => {
  const lists = readLists({
    playerStates: [
      { playerId: '1', queued: false },
      { playerId: '2', queued: true, enqueueTime: 300 },
      { playerId: '3', queued: true, enqueueTime: 100 },
      { playerId: '4', queued: false }
    ],
    spectatorIds: [5, '6'],
    maxActivePlayerCount: 2
  });
  assert.deepEqual(lists.playing.map(player => player.playerId), ['1', '4']);
  assert.deepEqual(lists.queued.map(player => player.playerId), ['3', '2']);
  assert.deepEqual(lists.watching, ['5', '6']);
  assert.equal(lists.max, 2);
});

test('a missing or odd game state gives empty lists, not an error', () => {
  for (const state of [null, undefined, {}, { playerStates: 'x', spectatorIds: null }]) {
    const lists = readLists(state);
    assert.deepEqual([lists.playing, lists.queued, lists.watching, lists.max], [[], [], [], 0]);
  }
});
