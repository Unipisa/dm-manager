const Institution = require('../models/Institution')
const Controller = require('./Controller')

class InstitutionController extends Controller {
    constructor() {
        super(Institution)
        this.path = 'institution'
        this.searchFields = ['name', 'country', 'city']
    }
}

module.exports = InstitutionController
