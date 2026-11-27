import { expect, test } from 'claude-code/testing'

import { EVENTS } from '../hooks/events'
import { DEFAULT_FOLDER, defaults, isMutedNow, parseDuration, parseSounds, showSounds, withEvent } from '../hooks/settings-file'

test('fills every event from empty', () => {
  const { sounds, isBad } = parseSounds('{}')
  expect(isBad).toBe(false)
  expect(Object.keys(sounds.events)).toEqual(EVENTS.map(e => e.key))
  expect(sounds.events.finished).toEqual({ on: false, clip: '' })
  expect(sounds.enabled).toBe(true)
  expect(sounds.mutedUntil).toBeNull()
  expect(sounds.folder).toBe(DEFAULT_FOLDER)
})

test('drops unknown events and keeps known ones', () => {
  const text = JSON.stringify({ events: { finished: { on: true, clip: 'a.mp3' }, bogus: { on: true, clip: 'b.mp3' } } })
  const { sounds } = parseSounds(text)
  expect(sounds.events.finished).toEqual({ on: true, clip: 'a.mp3' })
  expect('bogus' in sounds.events).toBe(false)
})

test('wrong types fall back to defaults', () => {
  const text = JSON.stringify({ enabled: 'yes', mutedUntil: 'later', folder: 7, events: { finished: { on: 'x', clip: 3 } } })
  const { sounds } = parseSounds(text)
  expect(sounds).toEqual(defaults())
})

test('falls back on unreadable text', () => {
  expect(parseSounds('{oops')).toEqual({ sounds: defaults(), isBad: true })
})

test('null text is not bad', () => {
  expect(parseSounds(null)).toEqual({ sounds: defaults(), isBad: false })
})

test('durations', () => {
  expect(parseDuration('30m')).toBe(1_800_000)
  expect(parseDuration('1h')).toBe(3_600_000)
  expect(parseDuration('2h30m')).toBe(9_000_000)
  expect(parseDuration('soon')).toBeNull()
  expect(parseDuration('0m')).toBeNull()
})

test('muted until passes', () => {
  const s = { ...defaults(), mutedUntil: 5000 }
  expect(isMutedNow(s, 4000)).toBe(true)
  expect(isMutedNow(s, 5000)).toBe(false)
})

test('master off is muted', () => {
  expect(isMutedNow({ ...defaults(), enabled: false }, 0)).toBe(true)
  expect(isMutedNow(defaults(), 0)).toBe(false)
})

test('changes one event and leaves the rest', () => {
  const s = withEvent(defaults(), 'finished', { on: true, clip: 'a.mp3' })
  expect(s.events.finished).toEqual({ on: true, clip: 'a.mp3' })
  expect(s.events.idle).toEqual({ on: false, clip: '' })
  expect(withEvent(s, 'finished', { on: false }).events.finished).toEqual({ on: false, clip: 'a.mp3' })
})

test('round trips', () => {
  const s = withEvent({ ...defaults(), mutedUntil: 99 }, 'idle', { on: true, clip: 'x.mp3' })
  expect(parseSounds(showSounds(s)).sounds).toEqual(s)
  expect(showSounds(s).endsWith('}\n')).toBe(true)
})
