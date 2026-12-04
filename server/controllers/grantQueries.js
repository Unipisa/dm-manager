const Grant = require('../models/Grant')
const { performQuery } = require('./collectionQuery')
const { personLookup, unwindField, userLookup } = require('./referenceLookups')

const grantSearchFields = ['name', 'identifier', 'projectType', 'pi.lastName', 'pi.firstName']

function grantDetailPipeline() {
    return [
        personLookup('pi'), unwindField('pi'),
        personLookup('localCoordinator'), unwindField('localCoordinator'),
        personLookup('members'),
        userLookup('createdBy'), unwindField('createdBy'),
        userLookup('updatedBy'), unwindField('updatedBy'),
    ]
}

function searchEventGrants(req, res) {
    return performQuery({ _search: req.query.q || '' }, res, {
        Model: Grant,
        fields: Grant._schema_info.properties,
        searchFields: grantSearchFields,
        queryPipeline: grantDetailPipeline(),
    })
}

module.exports = { grantDetailPipeline, grantSearchFields, searchEventGrants }
