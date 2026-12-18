import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseModelJsonObject } from './anthropic.js'
import { shortSnippet } from './feedReader.js'
import { buildNewsPrompt, copiesLongRun, validateNewsJudgement } from './newsSync.js'

describe('validateNewsJudgement', () => {
  it('accepts a relevant item and drops past expiry dates', () => {
    const judgement = validateNewsJudgement(
      parseModelJsonObject(
        '```json\n{"relevant": true, "category": "road_closure", "title": "Bay St lane closed", "summary": "One lane is closed for repairs.", "expires_on": "2026-01-01"}\n```',
      ),
      '2026-12-18',
    )
    assert.deepEqual(judgement, {
      relevant: true,
      category: 'road_closure',
      title: 'Bay St lane closed',
      summary: 'One lane is closed for repairs.',
      expires_on: null,
    })
  })

  it('maps unknown categories to other and rejects malformed output', () => {
    const judgement = validateNewsJudgement(
      { relevant: true, category: 'crime', title: 'x', summary: 'y', expires_on: null },
      '2026-12-18',
    )
    assert.equal(judgement?.category, 'other')
    assert.equal(validateNewsJudgement({ relevant: 'yes' }, '2026-12-18'), null)
    assert.equal(validateNewsJudgement({ relevant: true, title: '', summary: '' }, '2026-12-18'), null)
    assert.equal(parseModelJsonObject('not json'), null)
  })
})

describe('copy protection', () => {
  it('flags summaries that repeat a long run of words from the snippet', () => {
    const snippet = 'The city council approved a new park along the river with trails and a boat launch next spring.'
    assert.equal(
      copiesLongRun('Officials say the city council approved a new park along the river with trails.', snippet),
      true,
    )
    assert.equal(copiesLongRun('A riverside park with trails and a boat ramp is coming next spring.', snippet), false)
  })

  it('keeps snippets short and the prompt limited to title, link and snippet', () => {
    const long = 'word '.repeat(300).trim()
    const snippet = shortSnippet(long)
    assert.ok(snippet.length <= 401)
    const prompt = buildNewsPrompt(
      { name: 'Savannah', state: 'GA', timezone: 'America/New_York' },
      { title: 'New cafe opens', link: 'https://news.example/a', snippet, publishedAt: new Date() },
      '2026-12-18',
    )
    assert.match(prompt, /Title: New cafe opens/)
    assert.match(prompt, /Link: https:\/\/news\.example\/a/)
  })
})
