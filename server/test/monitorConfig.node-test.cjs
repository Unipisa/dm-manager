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

// Authorization: only admins manage the monitor configurations.
const MonitorConfigController = require('../controllers/MonitorConfigController')
const Log = require('../models/Log')

function routes(controller) {
    const registered = new Map()
    const router = Object.fromEntries(['get', 'put', 'post', 'patch', 'delete']
        .map(method => [method, (path, ...handlers) => registered.set(`${method} ${path}`, handlers)]))
    controller.register(router)
    return registered
}

function response() {
    return {
        statusCode: 200,
        status(code) { this.statusCode = code; return this },
        send(body) { this.body = body; return this },
        json(body) { this.body = body; return this },
    }
}

async function dispatch(handlers, req, res) {
    const [guard, handler] = handlers
    let allowed = false
    await guard(req, res, () => { allowed = true })
    if (allowed) await handler(req, res)
    return allowed
}

test('only admins can create, change or delete monitor configurations', async t => {
    t.mock.method(console, 'log', () => {})
    t.mock.method(MonitorConfig, 'create', async () => assert.fail('Unexpected creation'))
    t.mock.method(Log, 'create', async () => assert.fail('Unexpected audit write'))
    const handlers = routes(new MonitorConfigController())
    for (const route of ['put /monitor-config', 'patch /monitor-config/:id', 'delete /monitor-config/:id']) {
        for (const roles of [[], ['supervisor'], ['disguised-admin'], ['/process/monitor']]) {
            const res = response()
            const allowed = await dispatch(handlers.get(route), {
                roles, user: roles.length ? { _id: 'caller' } : undefined,
                params: { id: '0123456789abcdef01234567' }, body: { page: 'natale' },
            }, res)
            assert.equal(allowed, false, `${route} ${JSON.stringify(roles)}`)
            assert.equal(res.statusCode, 403, `${route} ${JSON.stringify(roles)}`)
        }
    }
})

test('an admin can create a monitor configuration', async t => {
    const create = t.mock.method(MonitorConfig, 'create', async payload => ({ ...payload, _id: 'new' }))
    t.mock.method(Log, 'create', async () => {})
    const controller = new MonitorConfigController()
    t.mock.method(controller, 'get', async (req, res, id) => res.send({ _id: id }))
    const res = response()
    const allowed = await dispatch(routes(controller).get('put /monitor-config'), {
        roles: ['admin'], user: { _id: 'admin-id' }, body: { page: 'natale', weight: 10 },
    }, res)
    assert.equal(allowed, true)
    assert.equal(create.mock.callCount(), 1)
    assert.deepEqual(res.body, { _id: 'new' })
})
