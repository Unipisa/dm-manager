const Room = require('../models/Room')
const RoomAssignment = require('../models/RoomAssignment')
const Controller = require('./Controller')

class RoomController extends Controller {
    constructor() {
        super(Room)
        this.path = 'room'
        this.createRoles = this.managerRoles
        this.searchFields = ['code', 'notes', 'description', 'roomAssignments.person.lastName', 'roomAssignments.person.firstName']

        // inserisce le assegnazioni
        this.queryPipeline.push(
            // inserisce startDate e endDate con la data odierna
            {$addFields: {
                startDate: "$$NOW",
                endDate: "$$NOW",
            }},
            ...RoomAssignment.roomRoomAssignmentPipeline()
        )
        
        this.indexPipeline = [
            {
                $addFields: {
                    startDate: "$$NOW",
                    endDate: "$$NOW",
                }
            },
            ...RoomAssignment.roomRoomAssignmentPipeline()
        ]
    }
}

module.exports = RoomController
