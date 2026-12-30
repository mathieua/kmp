// Needs Node 22.18+ (reads TypeScript directly): node --test scripts/library-search.test.js
const test = require('node:test')
const assert = require('node:assert')
const { groupTracks, searchGroups, searchTracks } = require('../src/lib/media.ts')

const song = (title, artist, album) => ({ id: title, filename: title, filepath: title, title, artist, album })
const songs = [
  song('Halo', 'Beyoncé', 'I Am'), song('Listen', 'Beyoncé'), song('Libérée', 'Anaïs', 'La Reine des neiges'),
  song('Reine', 'Dadju'), song('Mystery'), song('Yellow', 'The Beatles'),
]
const artists = groupTracks(songs, s => s.artist ?? '')
const names = groups => groups.map(g => g.name)

test('songs match on title, artist or album, without accents and in any word order', () => {
  assert.deepEqual(searchTracks(songs, 'beyonce').map(s => s.title), ['Halo', 'Listen'])
  assert.deepEqual(searchTracks(songs, 'halo bey').map(s => s.title), ['Halo'])
  assert.deepEqual(searchTracks(songs, 'reine').map(s => s.title), ['Libérée', 'Reine'])
})

test('artists match on their own name, names starting with the query first', () => {
  assert.deepEqual(names(searchGroups(artists, 'be', 4)), ['Beyoncé', 'The Beatles'])
  assert.deepEqual(names(searchGroups(artists, 'the b', 4)), ['The Beatles'])
  assert.deepEqual(names(searchGroups(artists, 'be', 1)), ['Beyoncé'])
  assert.deepEqual(names(searchGroups(artists, 'halo', 4)), [])
})

test('an empty query finds nothing, and untagged songs are never an artist', () => {
  assert.deepEqual(searchGroups(artists, '  ', 4), [])
  assert.deepEqual(searchTracks(songs, ' '), [])
  assert.ok(names(searchGroups(artists, 'e', 9)).every(Boolean))
})
