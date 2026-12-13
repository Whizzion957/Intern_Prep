const { isObjectIdOrHexString } = require('mongoose');
const { Company } = require('../models/Company');
const { logCompany } = require('../services/activityLogger');

// Validate the complete subdocument, then atomically change only the targeted role.
async function savePlacementRole(req, res) {
    const { id, roleId } = req.params;
    if (!isObjectIdOrHexString(id) || (roleId && !isObjectIdOrHexString(roleId))) {
        return res.status(400).json({ message: 'Invalid company or role ID.' });
    }

    try {
        const filter = { _id: id };
        if (roleId) filter['placementRoles._id'] = roleId;
        let update;
        if (req.method === 'DELETE') {
            update = { $pull: { placementRoles: { _id: roleId } } };
        } else {
            const draft = new Company({ placementRoles: [{ ...req.body, _id: roleId }] });
            // Parent validation collects nested errors with their field paths.
            await draft.validate(['placementRoles']);
            const role = draft.placementRoles[0];
            update = roleId
                ? { $set: { 'placementRoles.$': role.toObject() } }
                : { $push: { placementRoles: role.toObject() } };
        }
        const company = await Company.findOneAndUpdate(filter, update, { returnDocument: 'after' });
        if (!company) return res.status(404).json({ message: 'Company or placement role no longer exists.' });
        await logCompany(req.user, 'COMPANY_UPDATE', company, req, { placementAction: req.method, roleId });
        res.status(roleId ? 200 : 201).json(company.placementRoles);
    } catch (error) {
        if (error.name === 'ValidationError' || error.name === 'CastError') {
            const message = Object.values(error.errors || {})[0]?.message || 'Check the placement details.';
            return res.status(400).json({ message });
        }
        console.error('Placement role update failed:', error);
        res.status(500).json({ message: 'Could not update placement roles.' });
    }
}

module.exports = { savePlacementRole };
