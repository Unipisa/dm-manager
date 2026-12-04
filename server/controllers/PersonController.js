const Person = require('../models/Person')
const Staff = require('../models/Staff')
const Controller = require('./Controller')
const { hasSomeRole } = require('./middleware')
const { selectPersonFields, createPerson, updatePerson } = require('./personWrites')

const manageRoles = ['admin']
const readRoles = ['admin', 'supervisor']
const referenceFields = ['firstName', 'lastName', 'affiliations']
const managedFields = [
    ...referenceFields, 'gender', 'email', 'alternativeEmails', 'phone', 'personalPage', 'orcid',
    'arxiv_orcid', 'google_scholar', 'mathscinet', 'photoUrl', 'cv', 'genealogyId',
    'about_it', 'about_en', 'notes',
]

class PersonController extends Controller {
    constructor() {
        super(Person)
        this.path = 'person'
        this.managerRoles = [...manageRoles]
        this.supervisorRoles = [...readRoles]
        this.searchFields = [ 'lastName', 'firstName', 'email', 'affiliations.name', 'notes' ]
        this.queryPipeline.push(...Staff.personStaffPipeline())
        this.indexPipeline = [{
            $lookup: {
                from: "institutions",
                localField: "affiliations",
                foreignField: "_id",
                as: "affiliations",
                pipeline:[{$project:{name : 1}}]
            }
        }]
    }

    register(router) {
        return [
            this.register_path(router, 'get', '/person/Model', readRoles, (req, res) => this.getModel(req, res)),
            this.register_path(router, 'get', '/person/search/', readRoles, (req, res) => this.search(req, res)),
            this.register_path(router, 'get', '/person/:id', readRoles, (req, res) => this.get(req, res, req.params.id)),
            this.register_path(router, 'get', '/person', readRoles, (req, res) => this.index(req, res)),
            // Supervisors can create a reference from ObjectInput.
            this.register_path(router, 'put', '/person', ['admin', 'supervisor'],
                (req, res) => this.put(req, res)),
            this.register_path(router, 'patch', '/person/:id', manageRoles,
                (req, res) => this.patch(req, res, req.params.id)),
            this.register_path(router, 'delete', '/person/:id', manageRoles,
                (req, res) => this.delete(req, res, req.params.id)),
        ]
    }

    async put(req, res) {
        const fields = hasSomeRole(req, ...manageRoles) ? managedFields : referenceFields
        const payload = selectPersonFields(req.body, fields)
        if (!payload || Object.keys(payload).length === 0) {
            return res.status(400).send({ error: 'Expected person fields' })
        }

        try {
            const person = await createPerson(req, payload)
            return await this.get(req, res, person._id)
        } catch (error) {
            return res.status(400).send({ error: error.message })
        }
    }

    async patch(req, res, id) {
        const payload = selectPersonFields(req.body, managedFields)
        if (!payload) return res.status(400).send({ error: 'Expected a person object' })

        try {
            const person = await updatePerson(req, id, payload)
            if (!person) return res.status(404).send({ error: 'Person not found' })
            return res.send(person)
        } catch (error) {
            return res.status(400).send({ error: error.message })
        }
    }
}

module.exports = PersonController
