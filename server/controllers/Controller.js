const { ObjectId } = require('mongoose').Types

const User = require('../models/User')
const {log, requireSomeRole, requireUser, allowAnonymous} = require('./middleware') 

const { performQuery, escapeRegExp } = require('./collectionQuery')

/**
 * @class Controller
 * @classdesc Base class for all controllers
 * @param {Model} Model - the mongoose Model of the managed objects
 * 
 * extend this class to create a new controller
 * then register it in server/api.js
 * 
 */

class Controller {
    constructor(Model = null, { queryPipeline } = {}) {
        // every controller must define a unique path
        this.path = null

        // roles which have write access
        this.managerRoles = ['admin']

        // roles which have read access
        this.supervisorRoles = ['admin', 'supervisor']

        // Existing selectors can create references while editing another model.
        this.createRoles = ['admin', 'supervisor']

        // the mongoose Model of the managed objects
        this.Model = Model

        // the pipeline used in aggregate query of this.index
        this.queryPipeline = queryPipeline ?? []

        // the pipeline used in index and search endpoints; if not specified, 
        // this defaults to this.queryPipeline
        this.indexPipeline = []

        // Fields used in the search endpoint
        this.searchFields = []
        this.abc = []

        /***
         * information of fields which can be used
         * as filter and as sort keys. 
         * maps: field_name => options
         * options includes:
         *  can_sort: true/false
         *  can_filter: true/false
         *  match_regex: use this regexp to match values
         *  match_integer: integer expected
         *  match_ids: comma separated list of mongo ids
         *  match_date: true/false, enable special date comparisons
         ***/
        this.fields = {}

        if (this.Model) {
            this.fields = Model._schema_info.properties
            if (!queryPipeline) this.add_fields_aggregations_from_model()
        }
    }

    getSchema() {
        const schema = this.Model._schema_info
        const related = this.Model.relatedModels || []
        const fields = schema.properties
        return {
            fields,
            related: related.map(related => ({
                multiple: false,
                ...related,
            })),
            modelName: schema.title,
            path: this.path,
            managerRoles: this.managerRoles,
            supervisorRoles: this.supervisorRoles,
        }
    }

    add_fields_aggregations_from_model() {
        Object.entries(this.Model.schema.obj)
            .forEach(([field, info]) => {
                let single = true
                if (Array.isArray(info) && info.length === 1) {
                    single = false
                    info = info[0]
                }
                const unwind = field => this.queryPipeline.push(
                    {$unwind: {
                        "path": '$'+field,
                        "preserveNullAndEmptyArrays": true,
                    }})
                if (info.ref === 'Person') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "people",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [{ $project: {
                                firstName: 1,
                                lastName: 1,
                                affiliations: 1,
                                email: 1,
                                phone: 1,
                                personalPage: 1,
                                affiliation: 1,
                            }},{
                                $sort: { 'lastName': 1 }
                            },
                            {$lookup: {
                                from: "institutions",
                                localField: "affiliations",
                                foreignField: "_id",
                                as: "affiliations",
                                pipeline: [{ $project: {
                                    name: 1,
                                }}]
                            }},
                            {$lookup: {
                                from: "staffs",
                                localField: "_id",  
                                foreignField: "person",
                                as: "staffs",
                                pipeline: [ 
                                    { $match: 
                                        { $expr: 
                                            { $and: [ 
                                                { $or: [ 
                                                    { $eq: [ "$endDate", null ] },
                                                    { $gte: [ "$endDate", "$$NOW" ] }
                                                ]}, 
                                                { $or: [
                                                    { $eq: [ "$startDate", null ] },
                                                    { $lte: [ "$startDate", "$$NOW" ] }
                                                ]
                                                }]}}
                                    }, 
                                    { $project: {
                                        qualification: 1,
                                        isInternal: 1
                                    }
                                }]
                            }},
                            ],
                        }},
                    )
                    if (single) unwind(field)
                } else if (info.ref === 'Grant') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "grants",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [
                                { $project: {
                                    identifier: 1,
                                    name: 1,
                                    startDate: 1,
                                    endDate: 1,
                                    localCoordinator: 1,
                                    CUP: 1,
                                }},
                                { $lookup: {
                                    from: "people",
                                    localField: "localCoordinator",
                                    foreignField: "_id",
                                    as: "localCoordinator",
                                    pipeline: [
                                        { $project: {
                                            firstName: 1,
                                            lastName: 1,
                                            email: 1,
                                            affiliations: 1,
                                        }},
                                        { $sort: { lastName: 1 } }
                                    ]
                                }},
                                { $unwind: {
                                    path: "$localCoordinator",
                                    preserveNullAndEmptyArrays: true
                                }}
                            ],
                        }},
                    )
                    if (single) unwind(field)
                } else if (info.ref === 'Institution') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "institutions",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [{ $project: {
                                name: 1,
                            }}]
                        }},
                    )
                    if (single) unwind(field)
                } else if (info.ref === 'User') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "users",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [{ $project: {
                                firstName: 1,
                                lastName: 1,
                                username: 1,
                                email: 1,
                                photoUrl: 1,
                            }}]
                        }},
                    )
                    if (single) unwind(field)
                } else if (info.ref === 'Room') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "rooms",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [{ $project: {
                                code: 1,
                                number: 1,
                                floor: 1,
                                building: 1,
                            }}]
                        }})
                    if (single) unwind(field)
                } else if (info.ref === 'ConferenceRoom') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "conferencerooms",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [{ $project: {
                                name: 1,
                                room: 1,
                                mrbsRoomID: 1,
                            }}]
                        }})
                    if (single) unwind(field)
                } else if (info.ref === 'SeminarCategory') {
                    this.queryPipeline.push(
                        {$lookup: {
                            from: "seminarcategories",
                            localField: field,
                            foreignField: "_id",
                            as: field,
                            pipeline: [{ $project: {
                                name: 1,
                                label: 1,
                            }}]
                        }})
                    if (single) unwind(field)
                }
            else if (info.ref === 'Upload') {
                this.queryPipeline.push(
                    {$lookup: {
                        from: "uploads",
                        localField: field,
                        foreignField: "_id",
                        as: field,
                        pipeline: [{ $project: {
                            filename: 1,
                            mimetype: 1,
                            data: 1,
                            private: 1,
                        }}]
                    }})
                if (single) unwind(field)
            }
        })
    }

    async getModel(req, res) {
        res.send(this.getSchema())
    }

    async aggregatePostProcess(results) {
        return results
    }

    async performQuery(query, res, { fields, searchFields, queryPipeline } = {}) {
        return performQuery(query, res, {
            fields: fields || this.fields,
            searchFields: searchFields || this.searchFields,
            queryPipeline: queryPipeline || this.queryPipeline,
            Model: this.Model,
            postProcess: results => this.aggregatePostProcess(results),
        })
    }

    async get(req, res, id) {
        if (id === '__new__') {
            const obj = (new this.Model()).toObject()
            obj._id = undefined
            return res.send(obj)
        }
        try {
            const pipeline = [
                {$match: {_id: new ObjectId(id)}},
                ...this.queryPipeline
            ]
            // console.log(`executing GET pipeline on ${this.path}: ${JSON.stringify(pipeline)}`)
            
            let obj = await this.Model.aggregate(pipeline)
            obj = await this.aggregatePostProcess(obj)

            if (obj.length === 0) {
                return res.status(404).send({error: `not found ${id}`})
            }
            if (obj.length > 1) {
                console.log(`INTERNAL ERROR: found more than one object ${this.path} with id ${id}`)
                return res.status(404).send({error: `not found ${id}`})
            }
            res.send(obj[0])
        } catch(error) {
            console.warn(error)

            // console.log(`invalid _id: ${id}`)
            res.status(404).send({error: `invalid id ${id}`})
        }
    }

    async search(req, res) {
        //console.log(`*** SEARCH ${req.path} ${JSON.stringify(req.query.q)}`)
        return this.performQuery({_search: req.query.q || ''}, res,
            {queryPipeline: this.indexPipeline.length ? this.indexPipeline : this.queryPipeline})
    }

    async index (req, res) {
        //console.log(`*** INDEX ${req.path} ${JSON.stringify(req.query)}`)
        const full = req.query._full === '1'
        const query = { ...req.query }
        delete query._full
        return this.performQuery(query, res,
            {queryPipeline: this.indexPipeline.length && !full ? this.indexPipeline : this.queryPipeline})
    }

    async put(req, res) {
        //console.log(`*** PUT ${req.path} ${JSON.stringify(req.body)}`)
        let payload = {
            ...req.body,
            createdBy: req.user?._id,
            updatedBy: req.user?._id,
        }
        delete payload.createdAt
        delete payload.updatedAt

        try {
            const obj = await this.Model.create(payload)
            await log(req, {}, obj)
            this.get(req, res, obj._id)
        } catch(err) {
            console.error(err)
            res.status(400).send({ error: err.message })
        }
    }

    async patch(req, res, id) {    
        //console.log(`*** PATCH ${id} ${JSON.stringify(req.body)}`)
        try {
            const was = await this.Model.findById(id)
            
            const will = {...req.body,
                updatedBy: req.user._id}
            delete will.createdAt
            delete will.createdBy
            delete will.updatedAt

            await log(req, was, will)
            was.set({...was, ...will})
            await was.save()
            res.send(was)
        } catch(error) {
            // console.log(`error: ${error.message}}`)
            console.error(error)
            res.status(400).send({error: error.message})
        }
    }

    async delete(req, res, id) {
        //console.log(`*** DELETE ${req.path} id=${id}`)
        try {
            const obj = await this.Model.findById(id)
            await log(req, obj.toObject(), {})
            await this.Model.findByIdAndDelete(id)
            res.send({})
        } catch(err) {
            console.error(err)
            res.status(400).send({ error: err.message })
        }
    }

    register_path(router, method, path, roles, callback) {
        const middleware = 
            roles === true ? requireUser 
            : roles === false ? allowAnonymous 
            : typeof(roles) === 'function' ? roles
            : requireSomeRole(...roles)
        router[method](path, middleware, callback)
 
        // brief JSON description of path
        return {
            method: method.toUpperCase(),
            path,
            roles,
            approximative_object_keys: Object.keys(this.Model.schema.obj)
        }
    }
    
    register(router) {
        return [
            this.register_path(router, 'get', `/${this.path}/Model`, 
                ['admin', 'supervisor'],
                (req, res) => this.getModel(req, res)),
    
            this.register_path(router, 'get', `/${this.path}/search/`,
                ['admin', 'supervisor'],
                (req, res) => this.search(req, res)),

            this.register_path(router, 'get', `/${this.path}/:id`, 
                this.supervisorRoles, 
                (req, res) => this.get(req, res, req.params.id)),

            this.register_path(router, 'get', `/${this.path}`, 
                this.supervisorRoles, 
                (req, res) => this.index(req, res)),

            this.register_path(router, 'put', `/${this.path}`, 
                this.createRoles,
                (req, res) => this.put(req, res)),

            this.register_path(router, 'patch', `/${this.path}/:id`, 
                this.managerRoles, 
                (req, res) => {
                    this.patch(req, res, req.params.id)
                }),

            this.register_path(router, 'delete', `/${this.path}/:id`, 
                this.managerRoles, 
                (req, res) => this.delete(req, res, req.params.id)),

        ]
    }
}

Controller.escapeRegExp = escapeRegExp

module.exports = Controller
