const assert = require('node:assert/strict')
const { before, after, test, mock } = require('node:test')
const { startContractServer } = require('./support/contractServer.cjs')

const roles = ['supervisor']
let api
let first
let second
let affiliation
let creator
let editor
let currentStaff

before(async () => {
    mock.method(console, 'log', () => {})
    api = await startContractServer()
    const Institution = require('../models/Institution')
    const Person = require('../models/Person')
    const Staff = require('../models/Staff')
    const User = require('../models/User')

    affiliation = await Institution.create({ name: 'Research (Example)', city: 'Pisa' })
    creator = await User.create({ username: 'test-creator', firstName: 'Ada', roles: ['admin'] })
    editor = await User.create({ username: 'test-editor', email: 'editor@example.test' })
    first = await Person.create({
        firstName: 'Ada', lastName: 'Zulu', affiliations: [affiliation._id],
        notes: 'Internal note', createdBy: creator._id, updatedBy: editor._id,
    })
    second = await Person.create({ firstName: 'Lee', lastName: 'Alpha', affiliations: [affiliation._id] })
    await Staff.create({
        person: first._id, qualification: 'PA', startDate: new Date('2000-01-01'), endDate: new Date('2005-01-01'),
    })
    currentStaff = await Staff.create({
        person: first._id, qualification: 'PO', isInternal: true, startDate: new Date('2020-01-01'), endDate: null,
    })
}, { timeout: 120_000 })

after(async () => {
    await api?.close()
    mock.restoreAll()
})

test('person details return the affiliation, audit users and current staff', async () => {
    const response = await api.request('GET', `/api/v0/person/${first.id}`, { roles })
    assert.equal(response.status, 200, response.text)
    const person = response.body
    assert.equal(person._id, first.id)
    assert.equal(person.notes, first.notes)
    assert.deepEqual(person.affiliations, [{ _id: affiliation.id, name: affiliation.name }])
    assert.deepEqual(person.createdBy, { _id: creator.id, firstName: 'Ada', username: creator.username })
    assert.deepEqual(person.updatedBy, { _id: editor.id, username: editor.username, email: editor.email })
    assert.deepEqual(person.staffs.map(staff => staff._id), [currentStaff.id])
    assert.deepEqual(person.staff, person.staffs[0])

    const unassigned = await api.request('GET', `/api/v0/person/${second.id}`, { roles })
    assert.equal(unassigned.status, 200, unassigned.text)
    assert.deepEqual(unassigned.body.staffs, [])
    assert.equal(unassigned.body.staff, null)
    assert.equal(unassigned.body.updatedBy, undefined)
})

test('person list preserves sort, limit and the compact and full variants', async () => {
    const list = await api.request('GET', '/api/v0/person?_sort=lastName&_limit=1', { roles })
    assert.equal(list.status, 200, list.text)
    assert.deepEqual(list.body.data.map(person => person._id), [second.id])
    assert.equal(list.body.sort, 'lastName')
    assert.equal(list.body.total, 2)

    const url = '/api/v0/person?_sort=lastName&_direction=-1&_limit=1'
    const compact = await api.request('GET', url, { roles })
    assert.equal(compact.status, 200, compact.text)
    assert.deepEqual(compact.body.data.map(person => person._id), [first.id])
    assert.equal(compact.body.data[0].createdBy, creator.id)
    assert.equal(compact.body.data[0].staffs, undefined)

    const full = await api.request('GET', url + '&_full=1', { roles })
    assert.equal(full.status, 200, full.text)
    assert.equal(full.body.sort, '-lastName')
    assert.equal(full.body.limit, 1)
    assert.equal(full.body.total, 2)
    assert.equal(full.body.data[0].createdBy.username, creator.username)
    assert.equal(full.body.data[0].staff._id, currentStaff.id)
})

test('person picker searches joined affiliation names and keeps the compact response and order', async () => {
    const path = '/api/v0/person/search/?q=' + encodeURIComponent('research (example)')
    const response = await api.request('GET', path, { roles })
    assert.equal(response.status, 200, response.text)
    assert.deepEqual(response.body.data.map(person => person._id), [first.id, second.id])
    assert.deepEqual(response.body.data[0].affiliations, [{ _id: affiliation.id, name: affiliation.name }])
    assert.equal(response.body.data[0].createdBy, creator.id)
    assert.equal(response.body.data[0].staffs, undefined)
    assert.equal(response.body.total, 2)
})
