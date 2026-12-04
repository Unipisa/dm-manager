const RoomLabel = require('../models/RoomLabel')
const Controller = require('./Controller')

class RoomLabelController extends Controller {
    constructor() {
        super(RoomLabel)
        this.path = 'roomLabel'
        this.searchFields = ['number', 'names', 'state']
    }
}

module.exports = RoomLabelController
