const { ObjectId } = require('mongoose').Types

const { escapeRegExp } = require('../Controller')
const Person = require('../../models/Person')
const Institution = require('../../models/Institution')
const { requireSomeRole } = require('../middleware')
const { selectPersonFields, createPerson, updatePerson } = require('../personWrites')

const processCreateFields = ['firstName', 'lastName', 'email', 'affiliations']
const processUpdateFields = ['email', 'affiliations']
const processResponseFields = ['_id', ...processCreateFields]
// Mounted under /process, behind requirePathPermissions. Writes are made by
// the signed-in user completing the process form.
const requireProcessUser = requireSomeRole('@any-logged-user')

function processPayload(req, res, fields) {
    const payload = selectPersonFields(req.body, fields)
    if (!payload || Object.keys(req.body).length === 0) {
        res.status(400).send({ error: 'Expected person fields' })
        return null
    }
    if (Object.keys(req.body).some(field => !fields.includes(field))) {
        res.status(403).send({ error: 'This process cannot write those person fields' })
        return null
    }
    return payload
}

/**
 * 
 * inject routes for the person select widget
 * 
 * @param {*} router 
 */

const PERSON_SEARCH_PIPELINE = [
    {$lookup: {
        from: 'institutions',
        localField: 'affiliations',
        foreignField: '_id',
        as: 'affiliations',
        pipeline: [
            {$project: {
                _id: 1,
                name: 1,
            }}
        ]
    }},
    {$lookup: {
        from: 'staffs',
        localField: '_id',
        foreignField: 'person',
        as: 'staffs',
        pipeline: [
            {$match: {
                $expr: {
                    $and: [
                        { $or: [
                            { $eq: ["$startDate", null] },
                            { $lte: ["$startDate", "$$NOW"] } ]},
                        { $or: [
                            { $eq: ["$endDate", null] },
                            { $gte: ["$endDate", "$$NOW"] } ]}
                    ]},
                },
            },
            {$project: {
                _id: 1,
                qualification: 1,
                SSD: 1,
            }}
        ]
    }},
    {$sort: { modifiedAt: -1 }},
    {$limit: 20},
    {$project: {
        _id: 1,
        firstName: 1,
        lastName: 1,
        email: 1,
        affiliations: 1,
        staffs: 1,
    }},
]

module.exports = (router) => {
    router.get('/person', async (req, res) => {        
        const { lastName, firstName, email, affiliation } = req.query
        const $and = []
        let affiliation_id = null
        
        if (affiliation) {
            try {
                affiliation_id = new ObjectId(affiliation)
            } catch(error) {
                return res.status(400).json({ error: `${error}` })
            }
        }

        if (lastName) {
            $and.push({ 
            lastName: { 
                $regex: new RegExp(escapeRegExp(lastName), 'i') 
            }})
        }
        if (firstName) $and.push({
            firstName: {
                $regex: new RegExp(escapeRegExp(firstName), 'i')
            }})
        if (email) $and.push({
            email: {
                $regex: new RegExp(escapeRegExp(email), 'i')
            }}) 
        if (affiliation_id) $and.push({affiliations: affiliation_id}) 

        if ($and.length===0) return res.json({ data: [] })

        const persons = await Person.aggregate([
            {$match: { $and }},
            ...PERSON_SEARCH_PIPELINE,
        ])

        return res.json({ data: persons })
    })

    router.get('/person/search', async (req, res) => {        
        const { q } = req.query
        const $or = []

        $or.push({ 
            lastName: { 
                $regex: new RegExp(escapeRegExp(q), 'i') 
            }})
        $or.push({
            firstName: {
                $regex: new RegExp(escapeRegExp(q), 'i')
            }})
        $or.push({
            email: {
                $regex: new RegExp(escapeRegExp(q), 'i')
            }}) 

        const persons = await Person.aggregate([
            {$match: { $or }},
            ...PERSON_SEARCH_PIPELINE,
        ])

        return res.json({ data: persons })
    })

    router.post('/person', requireProcessUser, async (req, res) => {
        const payload = processPayload(req, res, processCreateFields)
        if (!payload) return

        try {
            const person = await createPerson(req, payload)
            return res.send(selectPersonFields(person.toObject(), processResponseFields))
        } catch (error) {
            return res.status(400).send({ error: error.message })
        }
    })

    router.patch('/person/:_id', requireProcessUser, async (req, res) => {
        const payload = processPayload(req, res, processUpdateFields)
        if (!payload) return

        try {
            const person = await updatePerson(req, req.params._id, payload)
            if (!person) return res.status(404).send({ error: 'Person not found' })
            return res.send(selectPersonFields(person.toObject(), processResponseFields))
        } catch (error) {
            return res.status(400).send({ error: error.message })
        }
    })

    router.get('/institution/search', async (req, res) => {
        const $regex = new RegExp(escapeRegExp(req.query.q), 'i')
        const data = await Institution.aggregate([
            { $match: {$or: [
                {name: { $regex } },
                {alternativeNames: { $regex }},
                {code: { $regex }},
                {city: { $regex }},
                {country: { $regex }},
            ]}},
            { $project: {
                _id: 1,
                name: 1,
            }},
        ])
        res.json({ data })
    })

    router.put('/institution', async (req, res) => {
        let institution
        try {
            institution = new Institution({
                ...req.body,
                createdBy: req.user._id,
                updatedBy: req.user._id,
            })
            await institution.save()
        } catch(error) {
            res.status(400).json({ error: error.message })
        }
        res.json(institution)
    })
}

