const assert = require('node:assert/strict')
const { before, after, test, mock } = require('node:test')
const { startContractServer } = require('./support/contractServer.cjs')

const visitPath = '/api/v0/process/visits'
const day = 24 * 60 * 60 * 1000
const visitStart = new Date(Date.now() + 30 * day)
const visitEnd = new Date(Date.now() + 35 * day)
const period = new URLSearchParams({
    endDate__gte_or_null: visitStart.toISOString(),
    startDate__lte_or_null: visitEnd.toISOString(),
})
let api
let visitOperator
let personalVisitUser
let visitor
let roomA
let roomB
let openAssignment
let visitAssignment
let boundaryAssignment

before(async () => {
    mock.method(console, 'log', () => {})
    api = await startContractServer()
    const Person = require('../models/Person')
    const Room = require('../models/Room')
    const RoomAssignment = require('../models/RoomAssignment')
    const User = require('../models/User')

    visitOperator = { cookie: await api.loginAs('visit-room-operator', ['/process/visits']) }
    personalVisitUser = { cookie: await api.loginAs('visit-room-personal', ['/process/my/visits']) }
    const operator = await User.findOne({ username: 'visit-room-operator' })
    visitor = await Person.create({ firstName: 'Ada', lastName: 'Visitor', email: 'visitor@example.test' })
    const occupant = await Person.create({ firstName: 'Lee', lastName: 'Occupant' })
    roomA = await Room.create({ number: '101', building: 'A', floor: '1', nSeats: 2, createdBy: operator._id })
    roomB = await Room.create({ number: '102', building: 'B', floor: '1', nSeats: 1 })

    const assign = (person, room, startDate, endDate) => RoomAssignment.create({
        person: person._id, room: room._id, startDate, endDate,
    })
    openAssignment = await assign(occupant, roomA, null, null)
    visitAssignment = await assign(visitor, roomB, visitStart, new Date(+visitStart + 2 * day))
    boundaryAssignment = await assign(occupant, roomB, visitEnd, null)
    await assign(visitor, roomA, new Date(+visitStart - 4 * day), new Date(+visitStart - day))
    await assign(visitor, roomA, new Date(+visitEnd + day), null)
}, { timeout: 120_000 })

after(async () => {
    await api?.close()
    mock.restoreAll()
})

test('the room selector receives capacity, current occupants and list metadata', async () => {
    const response = await api.request('GET', visitPath + '/room', visitOperator)
    assert.equal(response.status, 200, response.text)
    assert.deepEqual(response.body.data.map(room => room._id), [roomA.id, roomB.id])
    assert.deepEqual({ ...response.body, data: undefined }, {
        data: undefined, limit: 0, sort: null, filter: {}, total: 2,
    })
    const [first, second] = response.body.data
    assert.equal(first.code, roomA.code)
    assert.equal(first.nSeats, 2)
    assert.deepEqual(first.roomAssignments.map(assignment => assignment._id), [openAssignment.id])
    assert.deepEqual(second.roomAssignments, [])

    const full = await api.request('GET', visitPath + '/room?_full=1&_sort=code&_direction=-1&_limit=1&building=A', visitOperator)
    assert.equal(full.status, 200, full.text)
    assert.deepEqual(full.body.data.map(room => room._id), [roomA.id])
    assert.equal(full.body.data[0].createdBy.username, 'visit-room-operator')
    assert.equal(full.body.sort, '-code')
    assert.equal(full.body.limit, 1)
    assert.deepEqual(full.body.filter, { building: 'A' })
})

test('assignment selection preserves overlap filters, null endpoints and ordering', async () => {
    const url = visitPath + '/roomAssignment?' + period.toString()
    const response = await api.request('GET', url, visitOperator)
    assert.equal(response.status, 200, response.text)
    assert.deepEqual(response.body.data.map(item => item._id), [openAssignment.id, visitAssignment.id, boundaryAssignment.id])
    assert.equal(response.body.total, 3)
    assert.deepEqual(response.body.filter, Object.fromEntries(period))
    assert.deepEqual(response.body.data[1].person, { _id: visitor.id, firstName: 'Ada', lastName: 'Visitor' })
    assert.deepEqual(response.body.data[1].room, { _id: roomB.id, code: roomB.code })

    const full = await api.request('GET', url + '&_full=1&_sort=startDate&_direction=-1&_limit=2', visitOperator)
    assert.equal(full.status, 200, full.text)
    assert.deepEqual(full.body.data.map(item => item._id), [boundaryAssignment.id, visitAssignment.id])
    assert.equal(full.body.data[1].person.email, visitor.email)
    assert.equal(full.body.data[1].room.building, roomB.building)
    assert.equal(full.body.sort, '-startDate')
    assert.equal(full.body.limit, 2)
    assert.equal(full.body.total, 3)
})

test('both read routes still require permission for the office-managed visits process', async () => {
    for (const resource of ['room', 'roomAssignment']) {
        const url = `${visitPath}/${resource}`
        assert.equal((await api.request('GET', url)).status, 401)
        assert.equal((await api.request('GET', url, personalVisitUser)).status, 401)
        assert.equal((await api.request('GET', url, { roles: ['/process/visits'] })).status, 200)
    }
})
