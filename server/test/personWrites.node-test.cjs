const assert = require('node:assert/strict')
const { before, after, test } = require('node:test')
const { once } = require('node:events')
const express = require('express')
const api = require('../api')
const Person = require('../models/Person')
const Log = require('../models/Log')

const requestUserId = new Person()._id
const processPaths = [
    '/process/changeRoom', '/process/conferences', '/process/seminars',
    '/process/courses', '/process/my/courses', '/process/visits', '/process/my/visits',
]
let server
let url

before(async () => {
    const app = express()
    app.use(express.json(), (req, res, next) => {
        req.roles = req.get('test-roles')?.split(',') ?? []
        if (req.get('test-session')) {
            req.user = { _id: requestUserId, username: 'test-user', roles: req.roles }
        }
        next()
    })
    app.use('/api/v0', api)
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    url = `http://127.0.0.1:${server.address().port}/api/v0`
})

after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve))
})

async function request(method, path, body, roles = [], session = true) {
    const headers = { 'content-type': 'application/json' }
    if (roles.length) headers['test-roles'] = roles.join(',')
    if (session) headers['test-session'] = 'true'
    const response = await fetch(url + path, { method, headers, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json() }
}

test('the administrative editor and reference picker can create people with their respective fields', async t => {
    const created = []
    t.mock.method(Person, 'create', async payload => {
        const person = new Person(payload)
        created.push(person)
        return person
    })
    t.mock.method(Person, 'aggregate', async () => [created.at(-1).toObject()])
    const audit = t.mock.method(Log, 'create', async () => {})
    const institutionId = new Person()._id
    const reference = await request('PUT', '/person', {
        firstName: 'Ada', lastName: 'Example', affiliation: '',
        affiliations: [{ _id: institutionId, name: 'University' }],
        email: 'ada@example.test', alternativeEmails: ['other@example.test'], notes: 'Private',
    }, ['supervisor'])
    assert.equal(reference.status, 200)
    assert.equal(reference.body.lastName, 'Example')
    assert.deepEqual(reference.body.affiliations, [String(institutionId)])
    assert.equal(reference.body.email, undefined)
    assert.deepEqual(reference.body.alternativeEmails, [])
    assert.equal(reference.body.notes, undefined)

    const res = await request('PUT', '/person', {
        lastName: 'Example', email: 'ada@example.test', notes: 'Private',
    }, ['admin'])
    assert.equal(res.status, 200)
    assert.equal(res.body.email, 'ada@example.test')
    assert.equal(res.body.notes, 'Private')
    assert.ok(created.every(person => person.createdBy.equals(requestUserId)))
    assert.equal(audit.mock.callCount(), created.length)
})

test('only admins can edit or delete through the administrative routes', async t => {
    const person = new Person({ lastName: 'Example' })
    const find = t.mock.method(Person, 'findById', async () => person)
    t.mock.method(Person, 'findByIdAndDelete', async () => person)
    t.mock.method(person, 'save', async () => person)
    const audit = t.mock.method(Log, 'create', async () => {})
    t.mock.method(console, 'log', () => {})
    const path = `/person/${person.id}`

    for (const roles of [[], ['supervisor'], ['person-manager'], ['/process/planimetrie']]) {
        assert.equal((await request('PATCH', path, { notes: 'Private' }, roles)).status, 403)
        assert.equal((await request('DELETE', path, undefined, roles)).status, 403)
    }
    assert.equal((await request('PUT', '/person', { lastName: 'Example' }, [], false)).status, 403)
    assert.equal((await request('PUT', '/person', { lastName: 'Example' }, ['person-supervisor'])).status, 403)
    assert.equal(find.mock.callCount(), 0)
    assert.equal(audit.mock.callCount(), 0)

    assert.equal((await request('PATCH', path, { lastName: 'Corrected', notes: 'Private' }, ['admin'])).status, 200)
    assert.equal(person.lastName, 'Corrected')
    assert.equal(person.notes, 'Private')
    assert.equal((await request('DELETE', path, undefined, ['admin'])).status, 200)
})

test('each process picker can create a person and edit contact fields using its process permission', async t => {
    let person
    t.mock.method(Person, 'create', async payload => {
        person = new Person(payload)
        t.mock.method(person, 'save', async () => person)
        return person
    })
    t.mock.method(Person, 'findById', async () => person)
    const audit = t.mock.method(Log, 'create', async () => {})
    const affiliationId = String(new Person()._id)

    for (const path of processPaths) {
        const created = await request('POST', path + '/person', {
            firstName: 'Ada', lastName: 'Example', email: 'ada@example.test',
            affiliations: [affiliationId],
        }, [path])
        assert.equal(created.status, 200, path)
        assert.equal(created.body._id, person.id)
        assert.ok(person.createdBy.equals(requestUserId))

        const updated = await request('PATCH', path + '/person/' + person.id, {
            email: 'ada.new@example.test', affiliations: [],
        }, [path])
        assert.equal(updated.status, 200, path)
        assert.equal(person.email, 'ada.new@example.test')
        assert.deepEqual([...person.affiliations], [])
        assert.ok(person.updatedBy.equals(requestUserId))
    }
    assert.equal(audit.mock.callCount(), processPaths.length * 2)
})

test('process writes enforce access and reject fields outside the picker before persistence or audit', async t => {
    const create = t.mock.method(Person, 'create', async () => assert.fail('Unexpected person creation'))
    const find = t.mock.method(Person, 'findById', async () => assert.fail('Unexpected person lookup'))
    const audit = t.mock.method(Log, 'create', async () => assert.fail('Unexpected audit write'))
    t.mock.method(console, 'log', () => {})
    const role = '/process/my/visits'
    const path = role + '/person'
    const existing = path + '/' + new Person().id
    assert.equal((await request('POST', path, { lastName: 'Example' }, ['/process/my/courses'])).status, 401)
    assert.equal((await request('POST', path, { lastName: 'Example' }, [role], false)).status, 403)
    assert.equal((await request('POST', path, { lastName: 'Example', notes: 'Private' }, [role])).status, 403)
    for (const field of ['firstName', 'lastName', 'alternativeEmails', 'notes', 'createdBy']) {
        const res = await request('PATCH', existing, { email: 'ada@example.test', [field]: 'Unexpected' }, [role])
        assert.equal(res.status, 403, field)
    }
    assert.equal(create.mock.callCount(), 0)
    assert.equal(find.mock.callCount(), 0)
    assert.equal(audit.mock.callCount(), 0)
})
