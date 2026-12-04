const Person = require('../models/Person')
const { log } = require('./middleware')

function selectPersonFields(body, fields) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null
    return Object.fromEntries(fields
        .filter(field => Object.hasOwn(body, field))
        .map(field => [field, body[field]]))
}

async function createPerson(req, fields) {
    const userId = req.user?._id
    const person = await Person.create({ ...fields, createdBy: userId, updatedBy: userId })
    await log(req, {}, person)
    return person
}

async function updatePerson(req, id, fields) {
    const person = await Person.findById(id)
    if (!person) return null

    const changes = { ...fields, updatedBy: req.user?._id }
    await log(req, person, changes)
    person.set(changes)
    return person.save()
}

module.exports = { selectPersonFields, createPerson, updatePerson }
