const Document = require('../models/Document')
const Controller = require('./Controller')
const Upload = require('../models/Upload')
const config = require('../config')
const { checkDocumentPermission } = require('./documentPermissions')
const { startDate } = require('../models/Model')
const { requireUser } = require('./middleware')
const { ObjectId } = require('mongoose').Types

class DocumentController extends Controller {
    constructor() {
        super(Document)
        this.path = 'document'
        this.searchFields = [ 'name', 'access_codes' ]
    }

    register(router) {
        super.register(router)
        router.get("/document/:id/download", 
            (req, res) => this.download(req, res, req.params.id))
        router.get("/document/:id/details", 
            (req, res) => this.getDocument(req, res, req.params.id)
        )
        return []
    }

    async getDocument(req, res, id) {
        const documents = await Document.aggregate([
            { $match: { _id: new ObjectId(id) } },
            ...this.queryPipeline,
        ])

        if (documents.length === 0) {
            res.status(404)
            res.send({ error: "Document not found" })
            return
        }

        const document = documents[0]

        const allowed = await checkDocumentPermission(req, document)
        
        res.send({ 
            document, 
            allowed 
        })
    }

    async download(req, res, id) {
        const document = await Document.findById(id)

        if (! document) {
            res.status(404)
            res.send({ error: "Document not found" })
            return
        }

        if (! await checkDocumentPermission(req, document)) {
            res.status(403)
            res.send({ error: "You don't have permission to access this document" })
            return
        }

        if (! document.attachment) {
            res.status(404)
            res.send({ error: "Document has no attachment" })
            return
        }

        // Find the upload with the given ID
        const upload = await Upload.findById(document.attachment)

        if (! upload) {
            res.status(404)
            res.send({ error: "Attachment not found" })
            return
        }

        res.sendFile(upload._id.toString(), {
            root: config.UPLOAD_DIRECTORY + "/private/", 
            headers: {
                'Content-Type': upload.mimetype, 
                'Content-Disposition': `attachment; filename="${upload.filename}"`
            }
        })

        return
    }
}

module.exports = DocumentController
