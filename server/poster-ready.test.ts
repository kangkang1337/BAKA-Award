import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPosterReady } from '../src/poster/ready.ts'
import type { Award, YearData } from '../src/types.ts'

const award = (id: string, extra: Partial<Award> = {}): Award => ({
  id, number: '01', title: 'title', english: 'ENGLISH', description: '', layout: 'split',
  winner: { name: 'X' }, reason: '理由', ...extra,
})

const year = (awards: Award[], specialAward: Award | null = null): YearData => ({
  year: 2026,
  edition: 'THE TEST CEREMONY',
  guest: { name: 'guest', displayName: 'Guest', theme: '', introduction: '' },
  theme: { background: '#000', foreground: '#fff', accent: '#fff', secondary: '#888', typography: 'sans-serif', grid: 'rgba(0,0,0,.1)' },
  awards,
  specialAward,
})

test('isPosterReady requires a GOTY and a winner + reason on every award', () => {
  const goty = award('goty')
  assert.equal(isPosterReady(year([goty, award('gameplay')])), true)
  assert.equal(isPosterReady(year([award('gameplay')])), false)
  assert.equal(isPosterReady(year([goty, award('gameplay', { reason: '  ' })])), false)
  assert.equal(isPosterReady(year([goty, award('gameplay', { winner: null })])), false)
  assert.equal(isPosterReady(year([goty, award('gameplay', { reason: undefined })])), false)
})

test('isPosterReady includes the special award and its reason', () => {
  const goty = award('goty')
  assert.equal(isPosterReady(year([goty], award('special'))), true)
  assert.equal(isPosterReady(year([goty], award('special', { reason: '' }))), false)
  assert.equal(isPosterReady(year([goty], award('special', { winner: null }))), false)
})
