const assert = require('node:assert/strict')
const { test } = require('node:test')
const MonitorConfig = require('../models/MonitorConfig')
const monitorQuery = require('../controllers/public/monitor')
const migration = require('../migrations/monitor-config')

const errorsOf = config => {
    const error = new MonitorConfig(config).validateSync()
    return error ? Object.keys(error.errors).sort() : []
}

test('a minimal builtin configuration is valid', () => {
    assert.deepEqual(errorsOf({ page: 'natale', dateFrom: '12-24', dateTo: '01-06', weight: 10 }), [])
})

test('named page types require a name', () => {
    assert.deepEqual(errorsOf({ page: 'embed', url: 'https://example.org/' }), ['name'])
    assert.deepEqual(errorsOf({ page: 'generic' }), ['name'])
    assert.deepEqual(errorsOf({ page: 'generic', name: 'nuova' }), [])
})

test('dates, times and minute are checked', () => {
    assert.deepEqual(errorsOf({ page: 'eventi', dateFrom: '24-12-2026' }), ['dateFrom'])
    assert.deepEqual(errorsOf({ page: 'eventi', dateFrom: '12-24', dateTo: '2027-01-06' }), ['dateTo'])
    assert.deepEqual(errorsOf({ page: 'eventi', dateFrom: '2026-12-24', dateTo: '2026-12-01' }), ['dateTo'])
    assert.deepEqual(errorsOf({ page: 'eventi', timeFrom: '25:00', timeTo: '07:00' }), ['timeFrom'])
    assert.deepEqual(errorsOf({ page: 'eventi', timeFrom: '19:00' }), ['timeTo'])
    assert.deepEqual(errorsOf({ page: 'eventi', timeFrom: '19:00', timeTo: '07:00' }), [])
    assert.deepEqual(errorsOf({ page: 'eventi', minute: '60' }), ['minute'])
    assert.deepEqual(errorsOf({ page: 'eventi', weekdays: ['lun', 'xyz'] }), ['weekdays.1'])
})

test('generic options must be a JSON object', () => {
    assert.deepEqual(errorsOf({ page: 'generic', name: 'x', options: '{"a": 1}' }), [])
    assert.deepEqual(errorsOf({ page: 'generic', name: 'x', options: '[1]' }), ['options'])
    assert.deepEqual(errorsOf({ page: 'generic', name: 'x', options: '{a: 1}' }), ['options'])
})

test('public serialization keeps only the parameters of the page type', () => {
    const embed = monitorQuery.serialize(new MonitorConfig({
        page: 'embed', name: 'cortina', url: 'https://cortina.panomax.com/',
        title: 'ignored', delay: 10, minute: '19', weight: 3, duration: 60,
    }).toObject())
    assert.deepEqual(embed.params, { url: 'https://cortina.panomax.com/', style: '', delay: 10 })
    assert.equal(embed.name, 'cortina')
    assert.equal(embed.minute, '19')
    assert.equal(embed.timeFrom, null)

    const lauree = monitorQuery.serialize(new MonitorConfig({ page: 'lauree', weight: 0.5 }).toObject())
    assert.equal(lauree.name, 'lauree')
    assert.deepEqual(lauree.params, { activeWeight: 2, marginBefore: 60, marginAfter: 120 })

    const generic = monitorQuery.serialize(new MonitorConfig({
        page: 'generic', name: 'nuova', options: '{"colore": "blu"}',
    }).toObject())
    assert.deepEqual(generic.params, { options: { colore: 'blu' } })
})

test('the public query returns enabled configurations and a version', async t => {
    const docs = [
        { _id: 'a', page: 'natale', enabled: true, weight: 1, duration: 40, updatedAt: new Date(1) },
        { _id: 'b', page: 'eventi', enabled: false, weight: 1, duration: 20, updatedAt: new Date(2) },
    ]
    t.mock.method(MonitorConfig, 'find', () => ({ lean: async () => docs }))
    const result = await monitorQuery({ query: {} })
    assert.deepEqual(result.data.map(c => c._id), ['a'])
    const before = result.version

    docs[1].updatedAt = new Date(3)
    assert.notEqual((await monitorQuery({ query: {} })).version, before)
})

test('the migration inserts valid configurations once', async () => {
    let inserted = null
    const db = { collection: () => ({
        countDocuments: async () => (inserted ? inserted.length : 0),
        insertMany: async docs => { inserted = docs },
    }) }
    assert.equal(await migration(db), true)
    assert.ok(inserted.length > 0)
    for (const doc of inserted) {
        assert.deepEqual(errorsOf(doc), [], `${doc.page} ${doc.name}`)
    }
    const first = inserted
    assert.equal(await migration(db), true)
    assert.equal(inserted, first)
})
