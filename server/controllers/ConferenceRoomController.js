const ConferenceRoom = require('../models/ConferenceRoom')
const Controller = require('./Controller')

class ConferenceRoomController extends Controller {
    constructor() {
        super(ConferenceRoom)
        this.path = 'conference-room'
        
        this.searchFields = ['name', 'room.code', 'room.notes']
    }
}

module.exports = ConferenceRoomController
