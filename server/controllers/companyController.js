const { Company, UG_BRANCHES, PG_BRANCHES, PHD_BRANCHES } = require('../models/Company');
const { cloudinary, uploadToCloudinary } = require('../config/cloudinary');
const { logCompany } = require('../services/activityLogger');

const { categoryFor, classify, companyCategories, roleCategories, projection } = require('../services/catalogue');

async function getCatalogue(req, res) {
    try {
        const companies = await Company.find({}).select(projection).lean();
        for (const company of companies) {
            company.category ||= categoryFor(company.name);
            for (const role of [...(company.roles || []), ...(company.placementRoles || [])]) {
                role.roleCategory = classify(role);
            }
        }
        res.json({ companies, companyCategories, roleCategories,
            branches: { ug: UG_BRANCHES, pg: PG_BRANCHES, phd: PHD_BRANCHES } });
    } catch {
        res.status(500).json({ message: 'Could not load the company catalogue.' });
    }
}

const escapeCompanyName = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @desc    Get all companies or search
// @route   GET /api/companies
// @access  Public
const getCompanies = async (req, res) => {
    try {
        const { search, page = 1, limit = 100 } = req.query;
        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        const skip = (pageNum - 1) * limitNum;

        let query = {};

        if (search) {
            query = { name: { $regex: escapeCompanyName(search), $options: 'i' } };
        }

        const [companies, total] = await Promise.all([
            Company.find(query)
                .select('name logo')
                .sort({ name: 1 })
                .skip(skip)
                .limit(limitNum),
            Company.countDocuments(query)
        ]);

        res.json({
            companies,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                pages: Math.ceil(total / limitNum),
                hasMore: skip + companies.length < total
            }
        });
    } catch (error) {
        console.error('Get companies error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Get single company
// @route   GET /api/companies/:id
// @access  Public
const getCompany = async (req, res) => {
    try {
        const company = await Company.findById(req.params.id).populate('addedBy', 'fullName enrollmentNumber');

        if (!company) {
            return res.status(404).json({ message: 'Company not found' });
        }

        company.category ||= categoryFor(company.name);
        res.json(company);
    } catch (error) {
        console.error('Get company error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};

// @desc    Create company
// @route   POST /api/companies
// @access  Private
const createCompany = async (req, res) => {
    try {
        const { name, category } = req.body;
        if (category !== undefined && !companyCategories.includes(category)) {
            return res.status(400).json({ message: 'Invalid company category.' });
        }

        if (!name || !name.trim()) {
            return res.status(400).json({ message: 'Company name is required' });
        }

        // Check if company already exists
        const existingCompany = await Company.findOne({
            name: { $regex: `^${escapeCompanyName(name.trim())}$`, $options: 'i' }
        });

        if (existingCompany) {
            return res.status(400).json({ message: 'Company already exists', company: existingCompany });
        }

        let logoUrl = null;
        if (req.file) {
            try {
                console.log('Uploading logo to Cloudinary, size:', req.file.size, 'bytes');
                const result = await uploadToCloudinary(req.file.buffer);
                logoUrl = result.secure_url;
                console.log('Logo uploaded successfully:', logoUrl);
            } catch (uploadError) {
                console.error('Cloudinary upload error:', uploadError);
                // Continue without logo if upload fails
                console.log('Continuing company creation without logo');
            }
        }

        const company = await Company.create({
            name: name.trim(),
            category: category || categoryFor(name),
            addedBy: req.user._id,
            logo: logoUrl,
        });

        // Log the action
        await logCompany(req.user, 'COMPANY_CREATE', company, req);

        res.status(201).json(company);
    } catch (error) {
        console.error('Create company error:', error);
        res.status(500).json({ message: error.message || 'Server error' });
    }
};

// @desc    Update company logo
// @route   PUT /api/companies/:id/logo
// @access  Signed-in users may supply a missing logo. Only admins may replace one.
const updateCompanyLogo = async (req, res) => {
    try {
        const company = await Company.findById(req.params.id).select('logo');

        if (!company) {
            return res.status(404).json({ message: 'Company not found' });
        }

        const canReplace = ['admin', 'superadmin'].includes(req.user.role);
        if (company.logo && !canReplace) {
            return res.status(403).json({ message: 'Only admins can replace a company logo.' });
        }

        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const result = await uploadToCloudinary(req.file.buffer);
        if (!result.secure_url) throw new Error('Logo upload returned no URL');
        // Do not overwrite a logo another user saved while the upload was running.
        const updated = await Company.findOneAndUpdate(
            { _id: company._id, logo: company.logo ?? null },
            { $set: { logo: result.secure_url } },
            { returnDocument: 'after' }
        );
        if (!updated) {
            return res.status(409).json({ message: 'Company logo changed. Refresh the page and try again.' });
        }
        await logCompany(req.user, 'COMPANY_UPDATE', updated, req, { field: 'logo' });
        res.json(updated);
    } catch (error) {
        console.error('Update company logo error:', error);
        res.status(500).json({ message: error.message || 'Failed to upload logo' });
    }
};

// @desc    Update company details (roles, stipend, branches)
// @route   PUT /api/companies/:id/details
// @access  Private (Admin only)
const updateCompanyDetails = async (req, res) => {
    try {
        const company = await Company.findById(req.params.id);

        if (!company) {
            return res.status(404).json({ message: 'Company not found' });
        }

        const { description, roles, placementNotes, category } = req.body;
        if (category !== undefined) {
            if (!companyCategories.includes(category)) return res.status(400).json({ message: 'Invalid company category.' });
            company.category = category;
        }

        if (description !== undefined) {
            company.description = description;
        }

        if (roles !== undefined) {
            if (!Array.isArray(roles) || roles.some(role => role?.roleCategory != null && !roleCategories.includes(role.roleCategory))) {
                return res.status(400).json({ message: 'Invalid role category.' });
            }
            company.roles = roles;
        }

        if (placementNotes !== undefined) {
            const fields = ['recruitment', 'winterInternship', 'ppoTerms', 'bondTerms'];
            if (!placementNotes || typeof placementNotes !== 'object' || Array.isArray(placementNotes) ||
                fields.some((field) => placementNotes[field] !== undefined &&
                    (typeof placementNotes[field] !== 'string' || placementNotes[field].trim().length > 2000))) {
                return res.status(400).json({ message: 'Enter placement notes of up to 2,000 characters per field.' });
            }
            for (const field of fields) {
                if (placementNotes[field] !== undefined) {
                    company.set(`placementNotes.${field}`, placementNotes[field].trim() || undefined);
                }
            }
        }

        await company.save();

        // Log the action
        await logCompany(req.user, 'COMPANY_UPDATE', company, req);

        res.json(company);
    } catch (error) {
        console.error('Update company details error:', error);
        res.status(500).json({ message: error.message || 'Server error' });
    }
};

// @desc    Get branch lists for dropdowns
// @route   GET /api/companies/branches
// @access  Public
const getBranchLists = async (req, res) => {
    res.json({
        companyCategories, roleCategories,
        ug: UG_BRANCHES,
        pg: PG_BRANCHES,
        phd: PHD_BRANCHES
    });
};

module.exports = {
    getCatalogue,
    getCompanies,
    getCompany,
    createCompany,
    updateCompanyLogo,
    updateCompanyDetails,
    getBranchLists
};
