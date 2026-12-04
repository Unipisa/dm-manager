const Token = require('../models/Token')
const { hasSomeRole, log, requireUser } = require('./middleware')

// createdBy can be an ObjectId or the populated User document.
function isOwner(token, user) {
    const creator = token.createdBy?._id ?? token.createdBy
    return Boolean(creator && user?._id && String(creator) === String(user._id))
}

// The creation response includes both user summaries. The list only populates
// the creator's username and keeps updatedBy as an ID.
const creationResponseUsers = ['createdBy', 'updatedBy'].flatMap(field => [
    { $lookup: {
        from: 'users', localField: field, foreignField: '_id', as: field,
        pipeline: [{ $project: { firstName: 1, lastName: 1, username: 1, email: 1, photoUrl: 1 } }],
    } },
    { $unwind: { path: '$' + field, preserveNullAndEmptyArrays: true } },
])

class TokenController {
    getSchema() {
        const { properties, title } = Token._schema_info
        return {
            fields: properties,
            related: [],
            modelName: title,
            path: 'token',
            managerRoles: ['admin'],
            supervisorRoles: ['admin', 'supervisor'],
        }
    }

    register(router) {
        router.put('/token', requireUser, this.create)
        router.get('/token', requireUser, this.list)
        router.delete('/token/:id', requireUser, this.delete)
        return [
            { method: 'PUT', path: '/token' },
            { method: 'GET', path: '/token' },
            { method: 'DELETE', path: '/token/:id' },
        ]
    }

    async create(req, res) {
        const { name, roles = [] } = req.body ?? {}
        if (!Array.isArray(roles) || !roles.every(role => typeof role === 'string')) {
            return res.status(400).send({ error: 'roles must be an array of strings' })
        }

        const forbidden = roles.filter(role => !hasSomeRole(req, 'admin', role))
        if (forbidden.length) {
            return res.status(403).send({ error: `cannot create Token with roles ${forbidden.map(role => `"${role}"`).join(', ')} which you don't have` })
        }

        let token
        try {
            const userId = req.user._id
            token = await Token.create({ name, roles, createdBy: userId, updatedBy: userId })
            await log(req, {}, token)
        } catch (error) {
            console.error(error)
            return res.status(400).send({ error: error.message })
        }

        try {
            const [created] = await Token.aggregate([{ $match: { _id: token._id } }, ...creationResponseUsers])
            if (!created) return res.status(404).send({ error: `not found ${token._id}` })
            return res.send(created)
        } catch (error) {
            console.warn(error)
            return res.status(404).send({ error: `invalid id ${token._id}` })
        }
    }

    async list(req, res) {
        const filter = hasSomeRole(req, 'admin', 'supervisor') ? {} : { createdBy: req.user._id }
        const data = await Token.find(filter).populate({ path: 'createdBy', select: 'username' })
        if (!hasSomeRole(req, 'admin')) {
            for (const token of data) {
                if (!isOwner(token, req.user)) token.token = '*HIDDEN*'
            }
        }
        return res.send({ data })
    }

    async delete(req, res) {
        const token = await Token.findById(req.params.id)
        if (!token || !(hasSomeRole(req, 'admin') || isOwner(token, req.user))) {
            return res.status(404).send({ error: 'token not found' })
        }

        try {
            await log(req, token.toObject(), {})
            await Token.findByIdAndDelete(token._id)
            return res.send({})
        } catch (error) {
            console.error(error)
            return res.status(400).send({ error: error.message })
        }
    }
}

module.exports = TokenController
