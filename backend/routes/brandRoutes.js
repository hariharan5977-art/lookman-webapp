const express = require('express');
const brandController = require('../controllers/brandController');
const { requireAdmin } = require('../controllers/authController');

const router = express.Router();

router.get('/', brandController.getBrands);
router.post('/', requireAdmin, brandController.createBrand);
router.put('/:id', requireAdmin, brandController.updateBrand);

module.exports = router;
