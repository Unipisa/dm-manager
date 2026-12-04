const RoomAssignment = require('../models/RoomAssignment')
const Controller = require('./Controller')
const { roomAssignmentSearchFields, roomAssignmentIndexPipeline, roomAssignmentDetailPipeline } = require('./roomQueries')

class RoomAssignmentController extends Controller {
    constructor() {
        super(RoomAssignment, { queryPipeline: roomAssignmentDetailPipeline() })
        this.path = 'roomAssignment'
        this.searchFields = [...roomAssignmentSearchFields]
        this.indexPipeline = roomAssignmentIndexPipeline()
    }
}

module.exports = RoomAssignmentController
