const express = require('express');
const router = express.Router();
const { savePlacementRole } = require('../controllers/placementController');
const {
    getCompanies,
    getCompany,
    createCompany,
    updateCompanyLogo,
    updateCompanyDetails,
    getBranchLists, getCatalogue,
} = require('../controllers/companyController');
const {
    getTips,
    createTip,
    updateTip,
    deleteTip,
} = require('../controllers/companyTipController');
const { protect, admin } = require('../middleware/auth');
const { uploadLogo } = require('../config/cloudinary');
const { createRateLimiter } = require('../middleware/rateLimiter');

// Company routes
router.get('/catalogue', protect, getCatalogue);
router.get('/branches', protect, getBranchLists);
router.get('/', protect, getCompanies);
router.get('/:id', protect, getCompany);
router.post('/', protect, createRateLimiter('companies'), uploadLogo.single('logo'), createCompany);
router.put('/:id/logo', protect, uploadLogo.single('logo'), updateCompanyLogo);
router.put('/:id/details', protect, admin, updateCompanyDetails);
router.post('/:id/placement-roles', protect, admin, savePlacementRole);
router.put('/:id/placement-roles/:roleId', protect, admin, savePlacementRole);
router.delete('/:id/placement-roles/:roleId', protect, admin, savePlacementRole);

// Tips routes (nested under companies) - with rate limiting
router.get('/:companyId/tips', protect, getTips);
router.post('/:companyId/tips', protect, createRateLimiter('tips'), createTip);

// Standalone tip routes
router.put('/tips/:id', protect, updateTip);
router.delete('/tips/:id', protect, deleteTip);

module.exports = router;
