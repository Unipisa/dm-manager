const assert = require('node:assert/strict')
const { before, after, test, mock } = require('node:test')
const { startContractServer } = require('./support/contractServer.cjs')

const eventPaths = ['/process/seminars', '/process/conferences']
const visitPaths = ['/process/visits', '/process/my/visits']
let api
let sessions
let institution
let grant
let pi

before(async () => {
    mock.method(console, 'log', () => {})
    api = await startContractServer()
    const Institution = require('../models/Institution')
    const Person = require('../models/Person')
    const Grant = require('../models/Grant')
    sessions = {}
    for (const [index, path] of [...eventPaths, ...visitPaths].entries()) {
        sessions[path] = { cookie: await api.loginAs('selector-' + index, [path]) }
    }

    institution = await Institution.create({
        name: 'Research Institute', alternativeNames: ['Institute of Geometry'], city: 'Pisa',
    })
    pi = await Person.create({
        firstName: 'Ada', lastName: 'Cavendish', email: 'ada@example.test', affiliations: [institution._id],
    })
    grant = await Grant.create({
        name: 'Applied Geometry (2026)', identifier: 'ID-SELECTOR-001', projectType: 'Special Tool',
        pi: pi._id, notes: 'Fixture note',
    })
}, { timeout: 120_000 })

after(async () => {
    await api?.close()
    mock.restoreAll()
})

function search(path, model, query) {
    return api.request('GET', `/api/v0${path}/${model}/search?q=${encodeURIComponent(query)}`, sessions[path])
}

test('event institution selectors use the existing search projection and creation route', async () => {
    for (const [index, path] of eventPaths.entries()) {
        const found = await search(path, 'institution', 'Institute of Geometry')
        assert.equal(found.status, 200, found.text)
        assert.deepEqual(found.body, { data: [{ _id: institution.id, name: institution.name }] })

        const name = `New institution ${index}`
        const created = await api.request('PUT', `/api/v0${path}/institution`, {
            ...sessions[path], body: { name, city: 'Pisa' },
        })
        assert.equal(created.status, 200, created.text)
        assert.equal(created.body.name, name)
        assert.equal(created.body.city, 'Pisa')
        assert.ok(created.body._id)
        assert.ok(created.body.createdBy)
        assert.equal(created.body.updatedBy, created.body.createdBy)
    }
})

test('event grant selectors preserve legacy search fields and full responses', async () => {
    for (const path of eventPaths) {
        for (const query of ['geometry (2026)', 'ID-SELECTOR-001', 'Special Tool', 'Cavendish', 'Ada']) {
            const result = await search(path, 'grant', query)
            assert.equal(result.status, 200, result.text)
            const reference = await api.request('GET', '/api/v0/grant/search?q=' + encodeURIComponent(query), {
                roles: ['supervisor'],
            })
            assert.equal(reference.status, 200, reference.text)
            assert.deepEqual(result.body, reference.body)
            assert.deepEqual(result.body.data.map(row => row._id), [grant.id], query)
            assert.equal(result.body.data[0].pi.email, pi.email)
        }
    }
})

test('both visit grant selectors keep their own search and compact response', async () => {
    for (const path of visitPaths) {
        for (const query of ['geometry (2026)', 'Cavendish']) {
            const response = await search(path, 'grant', query)
            assert.equal(response.status, 200, response.text)
            assert.deepEqual(response.body, {
                data: [{
                    _id: grant.id, name: grant.name, identifier: grant.identifier,
                    pi: [{ _id: pi.id, firstName: pi.firstName, lastName: pi.lastName }],
                }],
            })
        }
        const identifier = await search(path, 'grant', grant.identifier)
        assert.equal(identifier.status, 200, identifier.text)
        assert.deepEqual(identifier.body, { data: [] })
    }
})

test('selector routes require permission for their process', async () => {
    for (const path of [...eventPaths, ...visitPaths]) {
        const url = `/api/v0${path}/grant/search?q=Geometry`
        const otherProcess = path === eventPaths[0] ? eventPaths[1] : eventPaths[0]
        assert.equal((await api.request('GET', url)).status, 401)
        assert.equal((await api.request('GET', url, sessions[otherProcess])).status, 401)
    }
    for (const path of eventPaths) {
        assert.equal((await api.request('GET', `/api/v0${path}/institution/search?q=Pisa`)).status, 401)
        assert.equal((await api.request('PUT', `/api/v0${path}/institution`, { body: { name: 'Forbidden' } })).status, 401)
    }
})
