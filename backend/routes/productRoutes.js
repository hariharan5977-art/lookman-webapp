const express = require('express');
const productController = require('../controllers/productController');

const { requireAdmin } = require('../controllers/authController');

const router = express.Router();

router.get('/', productController.getProducts);
router.get('/categories', productController.getCategories);
router.get('/datasheet-download', productController.downloadDatasheetRedirect);
router.get('/:id/datasheet', productController.downloadProductDatasheetPdf);
router.get('/:id', productController.getProductById);
router.post('/', requireAdmin, productController.createProduct);
router.post('/bulk', requireAdmin, productController.bulkImportProducts);
router.put('/:id', requireAdmin, productController.updateProduct);
router.patch('/:id', requireAdmin, productController.updateProduct);
router.delete('/:id', requireAdmin, productController.deleteProduct);

module.exports = router;
