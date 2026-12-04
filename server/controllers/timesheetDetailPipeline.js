const { unwindField, personLookup, grantLookup, userLookup } = require('./referenceLookups')

function timesheetDetailPipeline() {
    return [
        personLookup('employee'), unwindField('employee'),
        personLookup('headOfDepartment'), unwindField('headOfDepartment'),
        grantLookup('grants'),
        userLookup('createdBy'), unwindField('createdBy'),
        userLookup('updatedBy'), unwindField('updatedBy'),
    ]
}

module.exports = { timesheetDetailPipeline }
