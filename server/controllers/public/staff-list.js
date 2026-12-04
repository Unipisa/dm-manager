const { personProfilePipeline } = require('./person-profile')
const { performQuery } = require('../collectionQuery')
const Staff = require('../../models/Staff')
const { personRoomAssignmentPipeline } = require('../../models/RoomAssignment')

const fields = Object.fromEntries([
    'person', 'qualification', 'isInternal', 'startDate', 'endDate', 'SSD',
].map(field => [field, Staff._schema_info.properties[field]]))
const searchFields = ['qualification', 'person.lastName', 'person.firstName', 'person.affiliations.name']
const queryPipeline = [
    { $lookup: {
        from: 'people', localField: 'person', foreignField: '_id', as: 'person',
        pipeline: [...personProfilePipeline(), { $project: {
            firstName: 1, lastName: 1, email: 1, phone: 1, affiliations: 1, hasPersonProfile: 1,
        } }],
    } },
    { $unwind: { path: '$person', preserveNullAndEmptyArrays: true } },
    ...personRoomAssignmentPipeline(),
    { $lookup: {
        from: 'institutions', localField: 'person.affiliations', foreignField: '_id', as: 'person.affiliations',
        pipeline: [{ $project: { name: 1 } }],
    } },
    { $project: {
        person: 1, qualification: 1, isInternal: 1, startDate: 1, endDate: 1,
        SSD: 1, 'roomAssignment.room': 1,
    } },
]

async function staffListQuery(req, res) {
    return performQuery({ _sort: 'person', ...req.query }, res, {
        Model: Staff, fields, searchFields, queryPipeline,
    })
}

module.exports = staffListQuery
