const { ObjectId } = require('mongoose').Types

function sendBadRequest(res, message) {
    res.status(400)
    res.send({error: message})
}

function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // $& means the whole matched string
}

async function performQuery(query, res, { fields, searchFields, queryPipeline, Model, postProcess }) {
    let $matches = []
    let $sort = {_id: 1}
    let filter = {}
    let sort = null
    let direction = 1
    let limit = 0
    let search_conditions = []

    if (query._direction) {
        if (query._direction=="1") direction = 1
        else if (query._direction=="-1") direction = -1
        else return sendBadRequest(res, `invalid _direction ${query._direction}: 1 or -1 expected`)
    }

    for (let key in query) {
        let value = query[key];
        const key_parts = key.split('__')
        const key0 = key_parts[0]

        if (key == '_direction') {
            // already processed
        } else if (key == '_limit') {
            limit = parseInt(value);
            if (isNaN(limit) || limit < 0) return sendBadRequest(res, `invalid _limit ${value}: positive integer expected`)
        } else if (key == '_sort') {
            sort = value
            if (value.length) {
                if (value[0] === '+') {
                    direction = 1
                    value = value.slice(1)
                } else if (value[0] === '-') {
                    direction = -1
                    value = value.slice(1)
                }
            }
            const can_sort = fields[value] && (fields[value].can_sort || fields[value]?.items?.can_sort)
            if (!can_sort) {
                return sendBadRequest(res, `invalid _sort key ${value}. Fields: ${ JSON.stringify(fields) }`)
            }
            $sort={}
            if (can_sort === true) {
                $sort[value] = direction
            } else if (Array.isArray(can_sort)) {
                // e' l'ordinamento di un campo strutturato
                // mi aspetto un array di campi
                can_sort.forEach(field => {
                    $sort[`${value}.${field}`] = direction
                })
            } else {
                throw new Error(`invalid can_sort value ${can_sort} for field ${value}`)
            }
        } else if (key == '_search') {
            try {
                const $regex = new RegExp(escapeRegExp(value), 'i')
                // Implement a custom filter over searchable fields
                for (let field of searchFields) {
                    search_conditions.push({
                        [field]: { $regex }
                    })
                }
            } catch (err) {
                return sendBadRequest(res, `invalid _search value ${value} [${err}]`)
            }
        } else if (fields[key0] && fields[key0].can_filter) {
            const field = fields[key0];
            filter[key] = value;
            if (field.match_integer) {
                try {
                    $matches.push({ [key0]: parseInt(value) })
                } catch (err) {
                    return sendBadRequest(res, `integer expected but got string: "${value}"`)
                }
            } else if (field.match_ids) {
                try {
                    $matches.push({ [key0]: {
                        $in: value.split(",").map(id => new ObjectId(id))
                    } })
                } catch(err) {
                    return sendBadRequest(res, `comma separated list of mongo ids expected but got "${value}"`)
                }
            } else if (field.match_boolean) {
                $matches.push({ [key0]: ['1','yes','true'].includes(value) })
            } else if (field.match_date) {
                let date_value = null;
                if (value === 'today') {
                    date_value = new Date(); date_value.setHours(0, 0, 0, 0);
                } else {
                    try {
                        date_value = new Date(value)
                    } catch(err) {
                        return sendBadRequest(res, `invalid date '${value}' for field '${key0}'`)
                    }
                }
                if (key_parts.length === 1) {
                    $matches.push({ [key0]: date_value })
                } else if (key_parts.length === 2) {
                    switch(key_parts[1]) {
                        case 'lt':
                            $matches.push({ [key0]: {$lt: date_value} })
                            break
                        case 'gt':
                            $matches.push({ [key0]: {$gt: date_value} })
                            break
                        case 'gte':
                            $matches.push({ [key0]: {$gte: date_value} })
                            break
                        case 'lte':
                            $matches.push({ [key0]: {$lte: date_value} })
                            break
                        case 'gte_or_null':
                            $matches.push({ $or: [{[key0]: {$gte: date_value}}, { [key0]: null }]})
                            break
                        case 'gt_or_null':
                            $matches.push({ $or: [{[key0]: {$gt: date_value}}, { [key0]: null }]})
                            break
                        case 'lte_or_null':
                            $matches.push({ $or: [{[key0]: {$lte: date_value}}, { [key0]: null }]})
                            break
                        case 'lt_or_null':
                            $matches.push({ $or: [{[key0]: {$lt: date_value}}, { [key0]: null }]})
                            break
                        default:
                            return sendBadRequest(res, `invalid field modifier '${key_parts[1]}'`)
                    }
                } else {
                    return sendBadRequest(res, `too many (${key_parts.length}) field modifiers in key '${key}'`)
                }
            } else if (field.related_field) {
                if (key_parts.length === 1) {
                    try {
                        $matches.push({ [key0]: new ObjectId(value) })
                    } catch(err) {
                        console.error(err)
                        return sendBadRequest(res, `invalid id "${value}"`)
                    }
                } else if (key_parts[1] === 'ne') {
                    try {
                        $matches.push({ [key0]: { $ne: new ObjectId(value) } })
                    } catch(err) {
                        console.error(err)
                        return sendBadRequest(res, `invalid id "${value}"`)
                    }
                } else {
                    return sendBadRequest(res, `related field query not yet supported [${key0}__${key_parts[1]}]`)
                }
            } else {
                if (key_parts.length === 1) {
                    $matches.push({ [key0]: value })
                }
                else {
                    if (key_parts[1] == 'regex') {
                        try {
                            const $regex = new RegExp(value, "i")
                            // We do case-insensitive regexp by default
                            $matches.push({ [key0]: { $regex } })
                        } catch(err) {
                            return sendBadRequest(res, `invalid regex "${value}"`)
                        }
                    }
                    else if (key_parts[1] == 'in') {
                        $matches.push({ [key0]: { $in: value.split("|") } })
                    }
                    else if (key_parts[1] == 'ne') {
                        $matches.push({ [key0]: { $ne: value } })
                    } else {
                        return sendBadRequest(res, `Unsupported field modifier in '${key}'`)
                    }
                }
            }
        } else {
            return sendBadRequest(res, `Unknown filter field '${key}'`)
        }
    }

    if (direction < 0) sort = `-${sort}`

    let $facet = {
        "counting" : [ { "$group": {_id:null, count:{$sum:1}}} ],
        "limiting": [ {$skip: 0} ]
    }
    if (limit>0) $facet.limiting.push({$limit: limit})

    const pipeline = [
        ...$matches.map(x => ({$match: x})),
        ...queryPipeline,
        {$match: search_conditions.length > 0 ? {$or: search_conditions }: {}},
        {$sort},
        {$facet},
        {$unwind: "$counting"},
        {$project:{
            total: "$counting.count",
            data: "$limiting"
        }}
    ]

    const [result] = await Model.aggregate(pipeline)

    let data = result?.data ?? []
    if (result && postProcess) data = await postProcess(data)

    return res.send({
        data,
        limit,
        sort,
        filter,
        total: result?.total ?? 0
    })
}

module.exports = { performQuery, escapeRegExp }
