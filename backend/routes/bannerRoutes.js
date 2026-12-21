const express = require('express');
const bannerController = require('../controllers/bannerController');
const { requireAdmin } = require('../controllers/authController');

const router = express.Router();

router.get('/', bannerController.getBanners);
router.get('/:id/image', bannerController.getBannerImage);
router.post('/', requireAdmin, bannerController.createBanner);
router.delete('/:id', requireAdmin, bannerController.deleteBanner);

module.exports = router;
