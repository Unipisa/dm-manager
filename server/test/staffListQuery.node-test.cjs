const assert = require('node:assert/strict')
const { test } = require('node:test')
const Staff = require('../models/Staff')
const staffList = require('../controllers/public/staff-list')

test('staff list preserves search, sort, filter and pagination metadata', async t => {
    const data = [{ person: { firstName: 'Ada', lastName: 'Example' }, qualification: 'PO' }]
    const aggregate = t.mock.method(Staff, 'aggregate', async () => [{ total: 3, data }])
    let response
    await staffList({
        query: {
            qualification__in: 'PO|PA', isInternal: 'false',
            _search: 'Ada (test)', _direction: '-1', _limit: '1',
        },
    }, { send: body => { response = body } })

    const [pipeline] = aggregate.mock.calls[0].arguments
    assert.deepEqual(pipeline[0], { $match: { qualification: { $in: ['PO', 'PA'] } } })
    assert.deepEqual(pipeline[1], { $match: { isInternal: false } })
    assert.ok(pipeline.some(stage => stage.$match?.$or?.some(
        condition => condition['person.firstName']?.$regex?.source === 'Ada \\(test\\)',
    )))
    assert.deepEqual(pipeline.find(stage => stage.$sort).$sort, { 'person.lastName': -1, 'person.firstName': -1 })
    assert.deepEqual(pipeline.find(stage => stage.$facet).$facet.limiting, [{ $skip: 0 }, { $limit: 1 }])
    assert.deepEqual(response, {
        data, limit: 1, sort: '-person', filter: { qualification__in: 'PO|PA', isInternal: 'false' }, total: 3,
    })
})
