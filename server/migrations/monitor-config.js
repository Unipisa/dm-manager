// Configurazioni iniziali di dm-monitor: riproducono le pagine e le priorità
// scritte finora nel codice di dm-monitor (src/index.js, versione 2.3.1).
// La pagina del colloquium del 29/09/2026 è passata e non viene riportata.
// Tenere questa migrazione indipendente dai modelli.

const WEBCAM_STYLE = 'margin-top: -150px; margin-bottom: -100px; z-index: -1; zoom: 1.2'

const defaults = {
    name: '', description: '', enabled: true, weight: 1, duration: 20,
    dateFrom: '', dateTo: '', timeFrom: '', timeTo: '', weekdays: [], minute: '',
    url: '', image: '', title: '', style: '', delay: 0,
    activeWeight: 2, marginBefore: 60, marginAfter: 120, options: '', notes: '',
}

const configs = [
    {
        page: 'qrcode', name: 'qrcode', description: 'QR code del sito del dipartimento',
        url: 'https://www.dm.unipi.it/', title: 'inquadra il codice per accedere alla pagina web',
        weight: 0.01, duration: 30,
    },
    {
        page: 'lauree', description: 'Lauree (solo nei giorni con discussioni in CAPS)',
        weight: 0.5, activeWeight: 2, marginBefore: 60, marginAfter: 120,
    },
    { page: 'eventi', description: 'Eventi e visitatori' },
    {
        page: 'natale', description: 'Natale - avvento',
        dateFrom: '12-08', dateTo: '12-23', weight: 0.5, duration: 40,
    },
    {
        page: 'natale', description: 'Natale - feste',
        dateFrom: '12-24', dateTo: '01-06', weight: 10, duration: 40,
    },
    {
        page: 'embed', name: 'problemi', description: 'Problemi del PHC, di notte',
        url: 'https://problemi.phc.dm.unipi.it/jumbotron',
        timeFrom: '19:00', timeTo: '07:00', weight: 2, duration: 60,
    },
    {
        page: 'embed', name: 'alpe-di-siusi', description: 'Webcam Alpe di Siusi',
        url: 'https://seiseralm-puflatsch.panomax.com/', style: WEBCAM_STYLE, delay: 10,
        minute: '42', weight: 3, duration: 60,
    },
    {
        page: 'embed', name: 'cortina', description: 'Webcam Cortina',
        url: 'https://cortina.panomax.com/', style: WEBCAM_STYLE, delay: 10,
        minute: '19', weight: 3, duration: 60,
    },
    {
        page: 'sole', description: 'Il Sole (NASA/SDO) a mezzogiorno',
        timeFrom: '12:00', timeTo: '12:04', weight: 3, duration: 55,
    },
]

module.exports = async function monitorConfig(db) {
    const collection = db.collection('monitorconfigs')
    if (await collection.countDocuments() > 0) {
        console.log('monitorconfigs not empty: nothing to do')
        return true
    }
    const now = new Date()
    await collection.insertMany(configs.map(config => ({
        ...defaults,
        ...config,
        createdAt: now,
        updatedAt: now,
    })))
    return true
}
