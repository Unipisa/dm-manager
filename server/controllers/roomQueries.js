const Room = require('../models/Room')
const RoomAssignment = require('../models/RoomAssignment')
const { performQuery } = require('./collectionQuery')
const { personLookup, roomLookup, unwindField, userLookup } = require('./referenceLookups')

const roomSearchFields = ['code', 'notes', 'description', 'roomAssignments.person.lastName', 'roomAssignments.person.firstName']
const roomAssignmentSearchFields = ['room.code', 'person.lastName', 'person.firstName']

function auditUserLookups() {
    return [
        userLookup('createdBy'), unwindField('createdBy'),
        userLookup('updatedBy'), unwindField('updatedBy'),
    ]
}

function roomIndexPipeline() {
    return [
        { $addFields: { startDate: '$$NOW', endDate: '$$NOW' } },
        ...RoomAssignment.roomRoomAssignmentPipeline(),
    ]
}

function roomDetailPipeline() {
    return [...auditUserLookups(), ...roomIndexPipeline()]
}

function roomAssignmentIndexPipeline() {
    return [
        { $lookup: {
            from: 'people', localField: 'person', foreignField: '_id', as: 'person',
            pipeline: [{ $project: { firstName: 1, lastName: 1 } }, { $sort: { lastName: 1 } }],
        } },
        unwindField('person'),
        { $lookup: {
            from: 'rooms', localField: 'room', foreignField: '_id', as: 'room',
            pipeline: [{ $project: { code: 1 } }],
        } },
        unwindField('room'),
    ]
}

function roomAssignmentDetailPipeline() {
    return [
        personLookup('person'), unwindField('person'),
        roomLookup('room'), unwindField('room'),
        ...auditUserLookups(),
    ]
}

function listVisitRooms(req, res) {
    const { _full, ...query } = req.query
    return performQuery(query, res, {
        Model: Room,
        fields: Room._schema_info.properties,
        searchFields: roomSearchFields,
        queryPipeline: _full === '1' ? roomDetailPipeline() : roomIndexPipeline(),
    })
}

function listVisitRoomAssignments(req, res) {
    const { _full, ...query } = req.query
    return performQuery(query, res, {
        Model: RoomAssignment,
        fields: RoomAssignment._schema_info.properties,
        searchFields: roomAssignmentSearchFields,
        queryPipeline: _full === '1' ? roomAssignmentDetailPipeline() : roomAssignmentIndexPipeline(),
    })
}

module.exports = {
    roomSearchFields, roomIndexPipeline, roomDetailPipeline,
    roomAssignmentSearchFields, roomAssignmentIndexPipeline, roomAssignmentDetailPipeline,
    listVisitRooms, listVisitRoomAssignments,
}
