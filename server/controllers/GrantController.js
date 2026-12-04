const Grant = require('../models/Grant')
const Controller = require('./Controller')
const { grantDetailPipeline, grantSearchFields } = require('./grantQueries')

class GrantController extends Controller {
    constructor() {
        super(Grant, { queryPipeline: grantDetailPipeline() })
        this.path = 'grant'
        this.searchFields = [...grantSearchFields]
//        this.indexPipeline = [
//            {
//                $lookup: {
//                    from: "people",
//                    localField: "pi",
//                    foreignField: "_id",
//                    as: "pi",
//                    pipeline: [
//                        { $project: { firstName: 1, lastName: 1 } },
//                        { $sort: { lastName: 1 } },
//                    ]
//                }
//            },
//            {
//                $unwind: {
//                    path: "$pi",
//                    preserveNullAndEmptyArrays: true
//                }
//            }
//        ]
    }
}

module.exports = GrantController
