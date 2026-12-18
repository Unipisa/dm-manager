import Model from './Model'

export default class MonitorConfig extends Model {
    constructor() {
        super()
        this.code = 'monitor-config'
        this.ModelName = 'MonitorConfig'
        this.name = "configurazione monitor"
        this.oa = "a"
        this.articulation = {
            'oggetto': "configurazione monitor",
            'oggetti': "configurazioni monitor",
            'l\'oggetto': "la configurazione monitor",
            'gli oggetti': "le configurazioni monitor",
            'un oggetto': "una configurazione monitor",
        }
        this.columns = {
            'page': 'tipo',
            'name': 'nome',
            'description': 'descrizione',
            'enabled': 'attiva',
            'weight': 'peso',
            'duration': 'durata',
            'dateFrom': 'dal',
            'dateTo': 'al',
            'timeFrom': 'dalle',
            'timeTo': 'alle',
            'minute': 'minuto',
        }
        this.indexDefaultFilter = {'_sort': 'page', '_limit': 100}
    }

    describe(obj) {
        const name = obj.name && obj.name !== obj.page ? ` ${obj.name}` : ''
        return `${obj.page}${name}${obj.description ? ` - ${obj.description}` : ''}`
    }
}
