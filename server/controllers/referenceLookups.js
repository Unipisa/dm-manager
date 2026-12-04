function unwindField(field) {
    return { $unwind: { path: '$' + field, preserveNullAndEmptyArrays: true } }
}

function personLookup(field) {
    return { $lookup: {
        from: 'people', localField: field, foreignField: '_id', as: field,
        pipeline: [
            { $project: {
                firstName: 1, lastName: 1, affiliations: 1, email: 1, phone: 1,
                personalPage: 1, affiliation: 1,
            } },
            { $sort: { lastName: 1 } },
            { $lookup: {
                from: 'institutions', localField: 'affiliations', foreignField: '_id', as: 'affiliations',
                pipeline: [{ $project: { name: 1 } }],
            } },
            { $lookup: {
                from: 'staffs', localField: '_id', foreignField: 'person', as: 'staffs',
                pipeline: [
                    { $match: { $expr: { $and: [
                        { $or: [{ $eq: ['$endDate', null] }, { $gte: ['$endDate', '$$NOW'] }] },
                        { $or: [{ $eq: ['$startDate', null] }, { $lte: ['$startDate', '$$NOW'] }] },
                    ] } } },
                    { $project: { qualification: 1, isInternal: 1 } },
                ],
            } },
        ],
    } }
}

function grantLookup(field) {
    return { $lookup: {
        from: 'grants', localField: field, foreignField: '_id', as: field,
        pipeline: [
            { $project: { identifier: 1, name: 1, startDate: 1, endDate: 1, localCoordinator: 1, CUP: 1 } },
            { $lookup: {
                from: 'people', localField: 'localCoordinator', foreignField: '_id', as: 'localCoordinator',
                pipeline: [
                    { $project: { firstName: 1, lastName: 1, email: 1, affiliations: 1 } },
                    { $sort: { lastName: 1 } },
                ],
            } },
            unwindField('localCoordinator'),
        ],
    } }
}

function userLookup(field) {
    return { $lookup: {
        from: 'users', localField: field, foreignField: '_id', as: field,
        pipeline: [{ $project: { firstName: 1, lastName: 1, username: 1, email: 1, photoUrl: 1 } }],
    } }
}

function roomLookup(field) {
    return { $lookup: {
        from: 'rooms', localField: field, foreignField: '_id', as: field,
        pipeline: [{ $project: { code: 1, number: 1, floor: 1, building: 1 } }],
    } }
}

module.exports = { unwindField, personLookup, grantLookup, userLookup, roomLookup }
