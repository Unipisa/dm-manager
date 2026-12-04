const assert = require('node:assert/strict')
const { before, after, test, mock } = require('node:test')
const { startContractServer } = require('./support/contractServer.cjs')

let api
let sheet
let employee
let chair
let grant
let owner
let other
let detailUrl
let monthUrl
const pathRole = '/process/timesheets'
const admin = { roles: ['admin'] }

before(async () => {
    mock.method(console, 'log', () => {})
    api = await startContractServer()
    const Grant = require('../models/Grant')
    const Person = require('../models/Person')
    const Timesheet = require('../models/Timesheet')
    const User = require('../models/User')

    employee = await Person.create({ firstName: 'Ada', lastName: 'Employee' })
    chair = await Person.create({ firstName: 'Lee', lastName: 'Chair' })
    const colleague = await Person.create({ firstName: 'Pat', lastName: 'Colleague' })
    owner = { cookie: await api.loginAs('timesheet-owner', [pathRole]) }
    other = { cookie: await api.loginAs('timesheet-colleague', [pathRole]) }
    await User.updateOne({ username: 'timesheet-owner' }, { person: employee._id })
    await User.updateOne({ username: 'timesheet-colleague' }, { person: colleague._id })

    grant = await Grant.create({
        name: 'Research project', identifier: 'TEST-001', localCoordinator: chair._id,
        startDate: new Date('2026-01-01'), endDate: new Date('2026-12-31'),
    })
    sheet = await Timesheet.create({
        employee: employee._id, headOfDepartment: chair._id, grants: [grant._id],
        startDate: new Date('2026-03-01'), endDate: new Date('2026-03-31'),
        months: [{
            year: 2026, month: 3, activityDescription: 'Research activity',
            days: [{ day: 2, date: new Date('2026-03-02'), grantHours: [{ grant: grant._id, hours: 2 }] }],
        }],
    })
    detailUrl = '/api/v0/process/timesheets/' + sheet.id
    monthUrl = detailUrl + '/2026/3'
}, { timeout: 120_000 })

after(async () => {
    await api?.close()
    mock.restoreAll()
})

test('employee and administrative timesheet reads return the same populated detail', async () => {
    const detail = await api.request('GET', detailUrl, owner)
    assert.equal(detail.status, 200, detail.text)
    assert.equal(detail.body.data._id, sheet.id)
    assert.equal(detail.body.data.employee._id, employee.id)
    assert.equal(detail.body.data.headOfDepartment._id, chair.id)
    assert.equal(detail.body.data.grants[0]._id, grant.id)
    assert.equal(detail.body.data.grants[0].localCoordinator._id, chair.id)

    const personal = await api.request('GET', '/api/v0/process/timesheets', owner)
    assert.equal(personal.status, 200, personal.text)
    assert.deepEqual(personal.body, detail.body)
    const adminDetail = await api.request('GET', '/api/v0/timesheet/' + sheet.id, admin)
    assert.equal(adminDetail.status, 200, adminDetail.text)
    assert.deepEqual(adminDetail.body, detail.body.data)
})

test('month details keep the month data and populated summary', async () => {
    const response = await api.request('GET', monthUrl, owner)
    assert.equal(response.status, 200, response.text)
    assert.deepEqual(Object.keys(response.body).sort(), ['month', 'timesheet'])
    assert.equal(response.body.timesheet.employee._id, employee.id)
    assert.equal(response.body.timesheet.grants[0].localCoordinator._id, chair.id)
    assert.equal(response.body.month.month, 3)
    assert.equal(response.body.month.activityDescription, 'Research activity')
    assert.equal(response.body.month.days[0].grantHours[0].hours, 2)

    const missing = await api.request('GET', detailUrl + '/2026/4', owner)
    assert.equal(missing.status, 404, missing.text)
    assert.deepEqual(missing.body, { error: 'Month not found' })
})

test('the monthly PDF route serves a complete PDF with the existing download name', async () => {
    for (const options of [owner, admin]) {
        const response = await api.request('GET', monthUrl + '/pdf', options)
        assert.equal(response.status, 200)
        assert.equal(response.headers.get('content-type'), 'application/pdf')
        assert.equal(response.headers.get('content-disposition'), 'attachment; filename="timesheet_Employee_3_2026.pdf"')
        assert.match(response.text, /^%PDF-\d/)
        assert.match(response.text, /%%EOF\s*$/)
    }
})

test('detail, month and PDF keep the owner and administrator access checks', async () => {
    for (const url of [detailUrl, monthUrl, monthUrl + '/pdf']) {
        const anonymous = await api.request('GET', url)
        assert.equal(anonymous.status, 401, anonymous.text)
        const denied = await api.request('GET', url, other)
        assert.equal(denied.status, 403, denied.text)
        assert.deepEqual(denied.body, { error: 'Access denied' })
    }
    for (const url of [detailUrl, monthUrl]) {
        const response = await api.request('GET', url, admin)
        assert.equal(response.status, 200, response.text)
    }
})
