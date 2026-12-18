const MonitorConfig = require('../models/MonitorConfig')
const Controller = require('./Controller')

// configurazioni dello schermo del dipartimento (dm-monitor): solo admin
class MonitorConfigController extends Controller {
    constructor() {
        super(MonitorConfig)
        this.path = 'monitor-config'
        // solo admin, anche in creazione (il default ammette supervisor)
        this.createRoles = ['admin']
        this.searchFields = ['page', 'name', 'description']
    }
}

module.exports = MonitorConfigController
