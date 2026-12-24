// Needs Node 22.18+ (reads TypeScript directly): node --test scripts/greetings.test.js
const test = require('node:test')
const assert = require('node:assert')
const { greetingAt, dayPart } = require('../src/themes/greetings.ts')
const themes = ['stade', 'eclair'].map(id => require(`../themes/${id}/theme.json`))

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const usual = { dayAt: '07:00', eveningAt: '19:00', alarms: [] }
const at = (time, date = '2026-12-16') => new Date(`${date}T${time}:00`)
const NIGHT = /bonne nuit|rêves|dors bien|au lit|à demain/i

test('the day is split into sensible parts', () => {
  const parts = { '03:00': 'night', '06:59': 'night', '07:00': 'morning', '12:00': 'noon', '15:00': 'afternoon',
    '17:00': 'afternoon', '18:00': 'evening', '20:59': 'evening', '21:00': 'bedtime', '23:59': 'bedtime' }
  for (const [time, part] of Object.entries(parts)) assert.equal(dayPart(at(time), usual), part, time)
})

test('an alarm before the day colours starts the morning, if it rings today', () => {
  const alarm = { time: '06:30', enabled: true, days: EVERY_DAY }
  assert.equal(dayPart(at('06:30'), { ...usual, alarms: [alarm] }), 'morning')
  assert.equal(dayPart(at('06:30'), { ...usual, alarms: [{ ...alarm, enabled: false }] }), 'night')
  assert.equal(dayPart(at('06:30'), { ...usual, alarms: [{ ...alarm, days: [0] }] }), 'night')
})

test('bedtime follows the evening setting, but never comes before 21:00', () => {
  assert.equal(dayPart(at('17:45'), { ...usual, eveningAt: '16:00' }), 'evening')
  assert.equal(dayPart(at('21:30'), { ...usual, eveningAt: '22:00' }), 'evening')
})

test('no good night during the day, all year, in every theme', () => {
  for (const theme of themes) for (let d = 1; d <= 365; d++) for (let m = 7 * 60; m < 21 * 60; m += 20) {
    const now = new Date(2026, 0, d, 0, m)
    assert.doesNotMatch(greetingAt(now, 'fr', usual, theme.copy.greetings), NIGHT, String(now))
  }
})

test('lines vary within a bedtime and from day to day', () => {
  const bedtime = ['21:00', '21:20', '21:40', '22:00'].map(t => greetingAt(at(t), 'fr', usual))
  assert.equal(new Set(bedtime).size, 4)
  assert.notEqual(greetingAt(at('08:00'), 'fr', usual), greetingAt(at('08:00', '2026-12-17'), 'fr', usual))
})

test('special days show up, but not at bedtime', () => {
  const lines = (from, to) => Array.from({ length: (to - from) * 3 }, (_, i) => greetingAt(new Date(2026, 11, 25, from, i * 20), 'fr', usual))
  assert.ok(lines(8, 11).includes('Joyeux Noël, {name} !'))
  assert.ok(!lines(21, 24).includes('Joyeux Noël, {name} !'))
})
