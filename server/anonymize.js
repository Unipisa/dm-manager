// Anonimizzazione dei dati personali, per le copie del database usate in
// staging (develop.manage.dm.unipi.it) o in sviluppo.
//
// Sostituisce nomi, email e recapiti delle persone con valori inventati,
// cancella note, testi liberi, codici fiscali, matricole e risposte ai form,
// svuota log, sessioni, token e notifiche. Struttura e relazioni (staff, visite,
// seminari, grant, gruppi, stanze, timesheet) restano intatte.
//
// Usa il driver MongoDB direttamente, come le migrazioni: i documenti copiati
// dalla produzione possono non corrispondere agli schemi Mongoose attuali.

const crypto = require('crypto')

const PRODUCTION_HOSTS = ['manage.dm.unipi.it']

const FIRST_NAMES_M = [
    'Adalberto', 'Amedeo', 'Anselmo', 'Arnaldo', 'Baldassarre', 'Benvenuto',
    'Bertoldo', 'Callisto', 'Cirillo', 'Corrado', 'Dionigi', 'Ermanno',
    'Ettore', 'Fiorenzo', 'Gaspare', 'Gervasio', 'Ilario', 'Lamberto',
    'Leandro', 'Manfredi', 'Nazzareno', 'Oddone', 'Ottavio', 'Pancrazio',
    'Quirino', 'Rodolfo', 'Saverio', 'Teodoro', 'Ubaldo', 'Venanzio',
]

const FIRST_NAMES_F = [
    'Adelaide', 'Albina', 'Armida', 'Beatrice', 'Brunilde', 'Celestina',
    'Clotilde', 'Dorotea', 'Ermelinda', 'Eufemia', 'Fiammetta', 'Gelsomina',
    'Ginevra', 'Ida', 'Ippolita', 'Leonilde', 'Liliana', 'Matilde',
    'Nives', 'Ofelia', 'Ornella', 'Petronilla', 'Rosalba', 'Serafina',
    'Tecla', 'Ulderica', 'Veronica', 'Violante', 'Zelinda', 'Zita',
]

// Cognomi inventati.
const LAST_NAMES = [
    'Abbracciavento', 'Barbagelata', 'Bevilonga', 'Bottarelli', 'Brancafiore',
    'Calzavacca', 'Campanotti', 'Cantagalli', 'Capocchiani', 'Cavalliere',
    'Cerchiotti', 'Chiavegatto', 'Conticelli', 'Dolcemare', 'Fagiolini',
    'Ferrandelli', 'Fiordaliso', 'Fumagatti', 'Gattaponi', 'Girasoli',
    'Lanternini', 'Lunardelli', 'Mangiafuoco', 'Margheritoni', 'Mezzaluna',
    'Nuvolari', 'Pagliarecci', 'Passalacqua', 'Pennacchietti', 'Pescatorelli',
    'Pignoletti', 'Quadrifoglio', 'Rondinelli', 'Saltamacchia', 'Scaccianoce',
    'Scorzafava', 'Sempreverdi', 'Spigolotti', 'Tagliavento', 'Tornabuoni',
    'Trottolini', 'Vagabondi', 'Ventimiglioni', 'Zampagnini', 'Zuccherini',
]

const EMAIL_DOMAIN = 'example.invalid'
const PLACEHOLDER_TEXT = 'Testo anonimizzato.'

function pick(list, random) {
    return list[Math.floor(random() * list.length)]
}

function asciiSlug(s) {
    return s.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase()
}

function makeFakePeople(random = Math.random) {
    let counter = 0
    return function fakePerson(gender) {
        counter++
        const firstNames = gender === 'Uomo' ? FIRST_NAMES_M
            : gender === 'Donna' ? FIRST_NAMES_F
            : (random() < 0.5 ? FIRST_NAMES_M : FIRST_NAMES_F)
        const firstName = pick(firstNames, random)
        const lastName = pick(LAST_NAMES, random)
        const email = `${asciiSlug(firstName)}.${asciiSlug(lastName)}.${counter}@${EMAIL_DOMAIN}`
        return { firstName, lastName, email, counter }
    }
}

function fakeFiscalCode(counter) {
    // Formato plausibile ma non valido: inizia sempre con XXX.
    return `XXXANO00A01Z${String(counter % 1000).padStart(3, '0')}X`
}

// Rifiuta di operare se la configurazione punta alla produzione o se il nome
// del database non è stato confermato esplicitamente.
function checkTarget(config, confirm) {
    for (const url of [config.BASE_URL, config.SERVER_URL]) {
        let host
        try { host = new URL(url).hostname } catch { continue }
        if (PRODUCTION_HOSTS.includes(host)) {
            throw new Error(`rifiuto di anonimizzare: la configurazione punta alla produzione (${url})`)
        }
    }
    if (!confirm || confirm !== config.MONGO_DB) {
        throw new Error(`per confermare passa --confirm=${config.MONGO_DB} (nome del database che verrà modificato)`)
    }
}

async function bulkUpdate(collection, updates) {
    const BATCH = 500
    for (let i = 0; i < updates.length; i += BATCH) {
        await collection.bulkWrite(updates.slice(i, i + BATCH), { ordered: false })
    }
    return updates.length
}

async function anonymize(db, { random = Math.random, log = console.log } = {}) {
    const fakePerson = makeFakePeople(random)
    const report = {}

    // Persone: nome, cognome, email e tutti i campi del profilo.
    const people = db.collection('people')
    const personById = new Map()
    const personUpdates = []
    for await (const p of people.find({}, { projection: { gender: 1, about_it: 1, about_en: 1 } })) {
        const fake = fakePerson(p.gender)
        personById.set(String(p._id), fake)
        personUpdates.push({ updateOne: { filter: { _id: p._id }, update: { $set: {
            firstName: fake.firstName,
            lastName: fake.lastName,
            email: fake.email,
            alternativeEmails: [],
            phone: '',
            personalPage: '',
            orcid: '',
            arxiv_orcid: false,
            google_scholar: '',
            mathscinet: '',
            genealogyId: '',
            photoUrl: '',
            cv: '',
            about_it: p.about_it ? PLACEHOLDER_TEXT : '',
            about_en: p.about_en ? PLACEHOLDER_TEXT : '',
            notes: '',
        } } } })
    }
    report.people = await bulkUpdate(people, personUpdates)

    // Utenti: stessi dati della persona collegata; nessuna password valida.
    // L'utente ADMIN_USER viene ricreato all'avvio del server.
    const users = db.collection('users')
    const userUpdates = []
    for await (const u of users.find({}, { projection: { person: 1 } })) {
        const fake = (u.person && personById.get(String(u.person))) || fakePerson()
        userUpdates.push({ updateOne: { filter: { _id: u._id }, update: {
            $set: {
                firstName: fake.firstName,
                lastName: fake.lastName,
                email: fake.email,
                username: `user-${u._id}@${EMAIL_DOMAIN}`,
            },
            $unset: { hash: '', salt: '' },
        } } })
    }
    report.users = await bulkUpdate(users, userUpdates)

    // Staff: matricola e note.
    report.staffs = (await db.collection('staffs').updateMany({}, { $set: { matricola: '', notes: '' } })).modifiedCount

    // Visite: note e albergo.
    report.visits = (await db.collection('visits').updateMany({}, { $set: { notes: '', requireHotel: '' } })).modifiedCount

    // Note libere degli altri modelli.
    for (const name of ['grants', 'eventseminars', 'eventconferences', 'eventphdcourses',
        'theses', 'groups', 'institutions', 'rooms', 'roomassignments', 'documents', 'forms']) {
        const res = await db.collection(name).updateMany({ notes: { $nin: [null, ''] } }, { $set: { notes: '' } })
        if (res.modifiedCount) report[`${name}.notes`] = res.modifiedCount
    }

    // Timesheet: codice fiscale, descrizioni delle attività, PDF firmati.
    const timesheets = db.collection('timesheets')
    const timesheetUpdates = []
    let tsCounter = 0
    for await (const t of timesheets.find({}, { projection: { months: 1 } })) {
        const $set = { fiscalCode: fakeFiscalCode(++tsCounter), notes: '' }
        ;(t.months || []).forEach((m, i) => {
            $set[`months.${i}.activityDescription`] = m.activityDescription ? PLACEHOLDER_TEXT : ''
            $set[`months.${i}.signedPdf`] = null
        })
        timesheetUpdates.push({ updateOne: { filter: { _id: t._id }, update: { $set } } })
    }
    report.timesheets = await bulkUpdate(timesheets, timesheetUpdates)

    // Risposte ai form.
    const formdatas = db.collection('formdatas')
    const formdataUpdates = []
    for await (const f of formdatas.find({}, { projection: { data: 1 } })) {
        const fake = fakePerson()
        const data = {}
        for (const key of Object.keys(f.data || {})) data[key] = PLACEHOLDER_TEXT
        formdataUpdates.push({ updateOne: { filter: { _id: f._id }, update: { $set: {
            firstName: fake.firstName, lastName: fake.lastName, email: fake.email, data,
        } } } })
    }
    report.formdatas = await bulkUpdate(formdatas, formdataUpdates)

    // Targhette delle stanze: contengono nomi di persone.
    const roomlabels = db.collection('roomlabels')
    const labelUpdates = []
    for await (const l of roomlabels.find({}, { projection: { names: 1 } })) {
        const names = (l.names || []).map(() => {
            const fake = fakePerson()
            return `${fake.firstName} ${fake.lastName}`
        })
        labelUpdates.push({ updateOne: { filter: { _id: l._id }, update: { $set: { names } } } })
    }
    report.roomlabels = await bulkUpdate(roomlabels, labelUpdates)

    // Nomi dei file caricati (spesso contengono il nome della persona).
    const uploads = db.collection('uploads')
    const uploadUpdates = []
    for await (const u of uploads.find({}, { projection: { filename: 1 } })) {
        const ext = (/\.[A-Za-z0-9]{1,8}$/.exec(u.filename || '') || [''])[0]
        uploadUpdates.push({ updateOne: { filter: { _id: u._id }, update: { $set: { filename: `allegato-${u._id}${ext}` } } } })
    }
    report.uploads = await bulkUpdate(uploads, uploadUpdates)

    // Collezioni che contengono copie dei dati, email o segreti: svuotate.
    for (const name of ['logs', 'sessions', 'tokens', 'notifications']) {
        report[name] = (await db.collection(name).deleteMany({})).deletedCount
    }

    for (const [key, n] of Object.entries(report)) log(`  ${key}: ${n}`)
    log(`ATTENZIONE: i file in UPLOAD_DIRECTORY (CV, foto, PDF firmati, allegati) non sono stati toccati.`)
    return report
}

module.exports = { anonymize, checkTarget, makeFakePeople, EMAIL_DOMAIN }
