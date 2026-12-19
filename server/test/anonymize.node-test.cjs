const assert = require('node:assert/strict')
const { describe, test, before, after } = require('node:test')
const { MongoMemoryServer } = require('mongodb-memory-server')
const mongoose = require('mongoose')
const { anonymize, checkTarget, EMAIL_DOMAIN } = require('../anonymize')

const REAL = {
    firstName: 'Mario', lastName: 'Rossi', email: 'mario.rossi@unipi.it',
    phone: '050 2212345', fiscalCode: 'RSSMRA80A01G702X', matricola: '123456',
}

describe('anonymize', () => {
    let mongod, connection, db

    before(async () => {
        mongod = await MongoMemoryServer.create()
        connection = await mongoose.createConnection(mongod.getUri('dm-manager-anonymize')).asPromise()
        db = connection.db
    })

    after(async () => {
        await connection.close()
        await mongod.stop()
    })

    test('replaces personal data and keeps the relations', async () => {
        const personId = new mongoose.Types.ObjectId()
        const userId = new mongoose.Types.ObjectId()
        await db.collection('people').insertOne({
            _id: personId, firstName: REAL.firstName, lastName: REAL.lastName, gender: 'Uomo',
            email: REAL.email, alternativeEmails: ['mr@example.com'], phone: REAL.phone,
            orcid: '0000-0001', about_it: 'Mi chiamo Mario', about_en: '', notes: 'riservato',
        })
        await db.collection('users').insertOne({
            _id: userId, username: REAL.email, email: REAL.email, firstName: 'Mario',
            lastName: 'Rossi', person: personId, roles: ['admin'], hash: 'h', salt: 's',
        })
        await db.collection('staffs').insertOne({ person: personId, matricola: REAL.matricola, notes: 'x', qualification: 'PA' })
        await db.collection('visits').insertOne({ person: personId, notes: 'x', requireHotel: 'Hotel Bristol' })
        await db.collection('timesheets').insertOne({
            employee: personId, fiscalCode: REAL.fiscalCode,
            months: [{ year: 2026, month: 1, activityDescription: 'lavoro', signedPdf: new mongoose.Types.ObjectId(), days: [{ day: 1, roleHours: 8 }] }],
        })
        await db.collection('formdatas').insertOne({ firstName: 'Mario', lastName: 'Rossi', email: REAL.email, data: { tel: REAL.phone } })
        await db.collection('roomlabels').insertOne({ names: ['Mario Rossi', 'Anna Bianchi'], number: '101' })
        await db.collection('uploads').insertOne({ filename: 'CV Mario Rossi.pdf' })
        await db.collection('grants').insertOne({ name: 'PRIN', pi: personId, notes: 'x' })
        for (const name of ['logs', 'sessions', 'tokens', 'notifications']) {
            await db.collection(name).insertOne({ what: REAL.email })
        }

        await anonymize(db, { log: () => {} })

        const dump = JSON.stringify(await Promise.all(
            ['people', 'users', 'staffs', 'visits', 'timesheets', 'formdatas', 'roomlabels', 'uploads', 'grants']
                .map(name => db.collection(name).find().toArray())))
        for (const value of [...Object.values(REAL), 'Mario', 'Rossi', 'Hotel Bristol', 'riservato', 'lavoro']) {
            assert.ok(!dump.includes(value), `${value} is still present`)
        }

        const person = await db.collection('people').findOne({ _id: personId })
        assert.ok(person.email.endsWith(`@${EMAIL_DOMAIN}`))
        assert.deepEqual(person.alternativeEmails, [])
        assert.equal(person.gender, 'Uomo')

        const user = await db.collection('users').findOne({ _id: userId })
        assert.equal(user.firstName, person.firstName)
        assert.equal(user.lastName, person.lastName)
        assert.deepEqual(user.roles, ['admin'])
        assert.equal(user.hash, undefined)
        assert.equal(user.salt, undefined)

        const timesheet = await db.collection('timesheets').findOne()
        assert.equal(timesheet.months[0].signedPdf, null)
        assert.equal(timesheet.months[0].days[0].roleHours, 8)
        assert.ok(timesheet.employee.equals(personId))

        assert.ok((await db.collection('grants').findOne()).pi.equals(personId))
        assert.equal((await db.collection('roomlabels').findOne()).names.length, 2)
        assert.match((await db.collection('uploads').findOne()).filename, /^allegato-[0-9a-f]+\.pdf$/)
        for (const name of ['logs', 'sessions', 'tokens', 'notifications']) {
            assert.equal(await db.collection(name).countDocuments(), 0, name)
        }
    })
})

describe('checkTarget', () => {
    const staging = { BASE_URL: 'https://develop.manage.dm.unipi.it', SERVER_URL: 'http://localhost:8000', MONGO_DB: 'dm-manager' }

    test('requires the database name as confirmation', () => {
        assert.throws(() => checkTarget(staging, ''), /--confirm=dm-manager/)
        assert.throws(() => checkTarget(staging, 'other'), /--confirm=dm-manager/)
        assert.doesNotThrow(() => checkTarget(staging, 'dm-manager'))
    })

    test('refuses a production configuration', () => {
        assert.throws(() => checkTarget({ ...staging, BASE_URL: 'https://manage.dm.unipi.it' }, 'dm-manager'), /produzione/)
        assert.throws(() => checkTarget({ ...staging, SERVER_URL: 'https://manage.dm.unipi.it/' }, 'dm-manager'), /produzione/)
    })
})
