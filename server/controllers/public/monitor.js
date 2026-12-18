const MonitorConfig = require('../../models/MonitorConfig')

// parametri usati da ciascun tipo di pagina
const PARAMS = {
    embed: ['url', 'style', 'delay'],
    image: ['image'],
    qrcode: ['url', 'title'],
    lauree: ['activeWeight', 'marginBefore', 'marginAfter'],
}

// Configurazione pubblica dello schermo del dipartimento (dm-monitor):
// solo le configurazioni attive, con i soli campi che servono allo schermo.
// version cambia a ogni modifica (anche alla cancellazione di una
// configurazione, perché cambia l'elenco degli id).
function serialize(config) {
    const params = {}
    for (const field of PARAMS[config.page] || []) {
        params[field] = config[field]
    }
    if (config.page === 'generic') {
        params.options = MonitorConfig.parseOptions(config.options) || {}
    }
    return {
        _id: config._id,
        page: config.page,
        name: config.name || config.page,
        description: config.description,
        weight: config.weight,
        duration: config.duration,
        dateFrom: config.dateFrom || null,
        dateTo: config.dateTo || null,
        timeFrom: config.timeFrom || null,
        timeTo: config.timeTo || null,
        weekdays: config.weekdays || [],
        minute: config.minute || null,
        params,
    }
}

function version(configs) {
    // impronta di tutte le configurazioni, attive e non
    const parts = configs
        .map(c => `${c._id}:${c.updatedAt?.toISOString?.() || ''}`)
        .sort()
        .join(',')
    let h = 0
    for (let i = 0; i < parts.length; i++) {
        h = (h * 31 + parts.charCodeAt(i)) | 0
    }
    return (h >>> 0).toString(16)
}

async function monitorQuery(req) {
    const configs = await MonitorConfig.find({}, null, { sort: { page: 1, name: 1, _id: 1 } }).lean()
    return {
        version: version(configs),
        data: configs.filter(c => c.enabled).map(serialize),
    }
}

module.exports = monitorQuery
module.exports.serialize = serialize
module.exports.version = version
