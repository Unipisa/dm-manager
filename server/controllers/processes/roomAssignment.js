const RoomAssignmentController = require('../RoomAssignmentController')
const { listVisitRooms, listVisitRoomAssignments } = require('../roomQueries')

module.exports = (router) => {
    router.get('/roomAssignment', listVisitRoomAssignments)
    router.get('/room', listVisitRooms)

    router.put('/roomAssignment', async (req, res) => {
        const controller = new RoomAssignmentController()
        await controller.put(req, res)
    })

    // TODO: non viene controllato se l'utente ha il permesso
    // di rimuovere l'assegnazione!
    router.delete('/roomAssignment/:id', async (req, res) => {
        const controller = new RoomAssignmentController()
        await controller.delete(req, res, req.params.id)
    })
}
