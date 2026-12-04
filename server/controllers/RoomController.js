const Room = require('../models/Room')
const Controller = require('./Controller')
const { roomSearchFields, roomIndexPipeline, roomDetailPipeline } = require('./roomQueries')

class RoomController extends Controller {
    constructor() {
        super(Room, { queryPipeline: roomDetailPipeline() })
        this.path = 'room'
        this.createRoles = this.managerRoles
        this.searchFields = [...roomSearchFields]
        this.indexPipeline = roomIndexPipeline()
    }
}

module.exports = RoomController
