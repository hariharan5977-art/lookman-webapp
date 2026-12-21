const express = require('express');
const inquiryController = require('../controllers/inquiryController');

const { requireAdmin } = require('../controllers/authController');

const router = express.Router();

router.get('/', requireAdmin, inquiryController.getInquiries);
router.post('/', inquiryController.createInquiry);
router.delete('/:id', requireAdmin, inquiryController.deleteInquiry);
router.delete('/', requireAdmin, inquiryController.bulkDeleteInquiries);

module.exports = router;
