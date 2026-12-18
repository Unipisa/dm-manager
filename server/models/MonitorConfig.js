const {
    Schema,
    model,
    createdBy,
    updatedBy,
    notes,
} = require('./Model')

// Configurazione di una pagina dello schermo del dipartimento (dm-monitor).
//
// Ogni configurazione è indipendente: se ne valgono più di una nello stesso
// momento, i pesi si sommano. dm-monitor estrae una configurazione con
// probabilità proporzionale al peso e mostra la pagina corrispondente per la
// durata indicata. Le configurazioni con lo stesso tipo e lo stesso nome
// usano la stessa pagina.

const PAGE_TYPES = ['natale', 'eventi', 'lauree', 'sole', 'embed', 'image', 'qrcode', 'generic']
const WEEKDAYS = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom']

// pagine che hanno bisogno di un nome (le altre usano il tipo)
const NAMED_TYPES = ['embed', 'image', 'qrcode', 'generic']

const DATE_RE = /^(\d{4}-)?\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const MINUTE_RE = /^[0-5]\d$/

const optional = re => ({
    validator: v => !v || re.test(v),
    message: props => `formato non valido: "${props.value}"`,
})

const MonitorConfigSchema = new Schema({
    page: {
        type: String,
        label: 'tipo di pagina',
        enum: PAGE_TYPES,
        default: 'embed',
        help: 'generic: una pagina di dm-monitor indicata per nome, con opzioni libere',
    },
    name: {
        type: String,
        label: 'nome',
        default: '',
        validate: {
            validator: function (v) { return !NAMED_TYPES.includes(this.page) || !!v },
            message: 'il nome è obbligatorio per le pagine di tipo embed, image, qrcode e generic',
        },
        help: 'per embed, image, qrcode e generic: identifica la pagina (es. "cortina"); le configurazioni con lo stesso nome usano la stessa pagina. Per generic è il nome della pagina in dm-monitor.',
    },
    description: { type: String, label: 'descrizione', default: '' },
    enabled: { type: Boolean, label: 'attiva', default: true },
    weight: {
        type: Number,
        label: 'peso',
        default: 1,
        min: 0,
        help: 'probabilità relativa; i pesi delle configurazioni attive nello stesso momento si sommano. Per lauree: peso nei giorni con lauree, fuori dalle discussioni.',
    },
    duration: { type: Number, label: 'durata (secondi)', default: 20, min: 1 },

    // quando vale: le condizioni indicate devono valere tutte (fuso Europe/Rome)
    dateFrom: {
        type: String, label: 'dal giorno', default: '', validate: optional(DATE_RE),
        help: 'MM-GG (ogni anno) oppure AAAA-MM-GG; vuoto: nessun limite',
    },
    dateTo: {
        type: String, label: 'al giorno', default: '',
        validate: [optional(DATE_RE), {
            validator: function (v) {
                if (!v || !this.dateFrom) return true
                if (v.length !== this.dateFrom.length) return false
                return v.length === 5 || v >= this.dateFrom
            },
            message: 'le due date devono avere lo stesso formato e, se complete di anno, essere in ordine',
        }],
        help: 'compreso; stesso formato di "dal giorno". Con MM-GG può scavalcare il capodanno (es. 12-24 → 01-06)',
    },
    timeFrom: {
        type: String, label: 'dalle ore', default: '', validate: optional(TIME_RE),
        help: 'HH:mm, ogni giorno; vuoto: nessun limite',
    },
    timeTo: {
        type: String, label: 'alle ore', default: '',
        validate: [optional(TIME_RE), {
            validator: function (v) { return !!v === !!this.timeFrom },
            message: 'indicare entrambi gli orari o nessuno',
        }],
        help: 'HH:mm, compreso; può scavalcare la mezzanotte (es. 19:00 → 07:00)',
    },
    weekdays: {
        type: [String], label: 'giorni della settimana', enum: WEEKDAYS, default: [],
        help: 'vuoto: tutti i giorni',
    },
    minute: {
        type: String, label: 'minuto', default: '', validate: optional(MINUTE_RE),
        help: 'MM: solo nel minuto indicato di ogni ora (es. 42)',
    },

    // parametri dei singoli tipi di pagina
    url: { type: String, label: 'URL', default: '', help: 'embed: pagina da incorporare; qrcode: indirizzo del codice' },
    image: { type: String, label: 'immagine', widget: 'image', default: '', help: 'image' },
    title: { type: String, label: 'titolo', default: '', help: 'qrcode' },
    style: { type: String, label: 'stile CSS', default: '', help: 'embed' },
    delay: { type: Number, label: 'attesa (secondi)', default: 0, min: 0, help: 'embed: secondi di caricamento prima di mostrare la pagina' },
    activeWeight: { type: Number, label: 'peso durante le discussioni', default: 2, min: 0, help: 'lauree' },
    marginBefore: { type: Number, label: 'minuti prima della prima discussione', default: 60, min: 0, help: 'lauree' },
    marginAfter: { type: Number, label: "minuti dopo l'inizio dell'ultima discussione", default: 120, min: 0, help: 'lauree' },
    options: {
        type: String, label: 'opzioni (JSON)', widget: 'text', default: '',
        validate: {
            validator: v => parseOptions(v) !== null,
            message: 'le opzioni devono essere un oggetto JSON',
        },
        help: 'generic: oggetto JSON passato alla pagina, es. {"colore": "blu"}',
    },

    notes,
    createdBy,
    updatedBy,
}, {
    timestamps: true,
})

// restituisce l'oggetto JSON delle opzioni, {} se vuote, null se non valide
function parseOptions(text) {
    if (!text || !text.trim()) return {}
    try {
        const value = JSON.parse(text)
        if (value && typeof value === 'object' && !Array.isArray(value)) return value
    } catch (e) {}
    return null
}

const MonitorConfig = model('MonitorConfig', MonitorConfigSchema)

MonitorConfig.PAGE_TYPES = PAGE_TYPES
MonitorConfig.WEEKDAYS = WEEKDAYS
MonitorConfig.parseOptions = parseOptions

module.exports = MonitorConfig
