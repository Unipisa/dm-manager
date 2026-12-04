const Group = require('../models/Group')

async function checkDocumentPermission(req, document) {
    const access_codes = document.access_codes || []

    // If "pubblico" is in access_codes, allow access to anyone
    if (access_codes.includes('pubblico')) {
        return true
    }

    // Allow admin access, and owner access
    if (req.roles?.includes('admin') || (document.owners || []).some(ownerId => ownerId._id.equals(req.user._id))) {
        return true
    }

    // If "utente-con-credenziali-manage" is in access_codes, allow access to logged-in users with person
    if (access_codes.includes('utente-con-credenziali-manage')) {
        return req.user?.person ? true : false
    }

    // If no access_codes are selected (and not pubblico/utente-con-credenziali-manage), refuse access
    if (access_codes.length === 0) {
        return false
    }

    // For any other access codes, user must have a person associated
    if (!req.user?.person) {
        return false
    }

    // Check if user is member/chair/vice of any of the specified groups
    const today = new Date()

    const valid_groups = await Group.aggregate([
        {
            $match: {
                code: { $in: access_codes },
                $and: [
                    // User must be member, chair, or vice
                    { $or: [
                        { members: req.user.person._id },
                        { chair: req.user.person._id },
                        { vice: req.user.person._id }
                    ]},
                    // Date checks
                    { $or: [
                        // Check if the user was in the group at the document's date
                        { $and: [
                            { $or: [
                                { startDate: null },
                                { startDate: { $lte: document.date } }
                            ]},
                            { $or: [
                                { endDate: null },
                                { endDate: { $gte: document.date } }
                            ]}
                        ]},
                        // Also check if the user is currently in the group
                        { $and: [
                            { $or: [
                                { startDate: null },
                                { startDate: { $lte: today } }
                            ]},
                            { $or: [
                                { endDate: null },
                                { endDate: { $gte: today } }
                            ]}
                        ]}
                    ]}
                ]
            }
        }
    ])

    return valid_groups.length > 0
}

module.exports = { checkDocumentPermission }
