const SeminarCategory = require('../models/SeminarCategory')
const Controller = require('./Controller')

class SeminarCategoryController extends Controller {
    constructor() {
        super(SeminarCategory)
        this.path = 'seminar-category'
        
        this.searchFields = ['name', 'label']
    }
}

module.exports = SeminarCategoryController
