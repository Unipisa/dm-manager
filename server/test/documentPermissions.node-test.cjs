const assert = require('node:assert/strict')
const { before, after, test, mock } = require('node:test')
const { startContractServer } = require('./support/contractServer.cjs')

const accessCode = 'consiglio-dipartimento'
const content = 'Private attachment for the document permission test'
let api
let uploader
let member
let outsider
let publicDocument
let restrictedDocument
let restrictedUpload
let publicUpload

before(async () => {
    mock.method(console, 'log', () => {})
    api = await startContractServer()
    const Document = require('../models/Document')
    const Group = require('../models/Group')
    const Person = require('../models/Person')
    const User = require('../models/User')

    uploader = await api.loginAs('document-fixture-uploader')
    member = await api.loginAs('document-fixture-member')
    outsider = await api.loginAs('document-fixture-outsider')
    const person = await Person.create({ firstName: 'Group', lastName: 'Member' })
    await User.updateOne({ username: 'document-fixture-member' }, { person: person._id })
    await Group.create({ name: 'Group access fixture', code: accessCode, members: [person._id] })

    async function upload(filename) {
        const response = await api.request('POST', '/api/v0/upload', {
            cookie: uploader,
            body: { filename, mimetype: 'text/plain', private: true, data: Buffer.from(content).toString('base64') },
        })
        assert.equal(response.status, 200, response.text)
        return response.body.upload._id
    }

    restrictedUpload = await upload('restricted.txt')
    publicUpload = await upload('public-document.txt')
    restrictedDocument = await Document.create({
        name: 'Restricted fixture', access_codes: [accessCode], attachments: [restrictedUpload],
    })
    publicDocument = await Document.create({
        name: 'Public fixture', access_codes: ['pubblico'], attachments: [publicUpload],
    })
}, { timeout: 120_000 })

after(async () => {
    await api?.close()
    mock.restoreAll()
})

test('document details allow public readers, administrators and group members', async () => {
    const cases = [
        [publicDocument, {}, true],
        [restrictedDocument, {}, false],
        [restrictedDocument, { cookie: outsider }, false],
        [restrictedDocument, { cookie: member }, true],
        [restrictedDocument, { roles: ['admin'] }, true],
    ]
    for (const [document, options, allowed] of cases) {
        const response = await api.request('GET', `/api/v0/document/${document.id}/details`, options)
        assert.equal(response.status, 200, response.text)
        assert.equal(response.body.document._id, document.id)
        assert.equal(response.body.allowed, allowed)
    }
})

test('document download checks permission before looking for the attachment', async () => {
    const Document = require('../models/Document')
    const document = await Document.create({ name: 'No attachment fixture', access_codes: [accessCode] })
    const url = `/api/v0/document/${document.id}/download`
    const denied = await api.request('GET', url, { cookie: outsider })
    assert.equal(denied.status, 403, denied.text)
    assert.match(denied.body.error, /permission/)

    const allowed = await api.request('GET', url, { cookie: member })
    assert.equal(allowed.status, 404, allowed.text)
    assert.deepEqual(allowed.body, { error: 'Document has no attachment' })
})

test('private uploads retain uploader access and follow permissions of linked documents', async () => {
    for (const options of [{}, { cookie: outsider }]) {
        const response = await api.request('GET', `/api/v0/upload/${restrictedUpload}`, options)
        assert.equal(response.status, 403, response.text)
    }

    const cases = [
        [restrictedUpload, { cookie: uploader }],
        [restrictedUpload, { cookie: member }],
        [restrictedUpload, { roles: ['admin'] }],
        [publicUpload, {}],
    ]
    for (const [id, options] of cases) {
        const response = await api.request('GET', `/api/v0/upload/${id}`, options)
        assert.equal(response.status, 200, response.text)
        assert.equal(response.text, content)
    }
})

test('document owner access preserves the existing ID comparison', async () => {
    const { ObjectId } = require('mongoose').Types
    const { checkDocumentPermission } = require('../controllers/documentPermissions')
    const ownerId = new ObjectId()
    const document = { access_codes: [], owners: [ownerId] }
    assert.equal(await checkDocumentPermission({ roles: [], user: { _id: new ObjectId(ownerId) } }, document), true)
    assert.equal(await checkDocumentPermission({ roles: [], user: { _id: new ObjectId() } }, document), false)
})
