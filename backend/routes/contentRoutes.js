const express = require('express');
const contentController = require('../controllers/contentController');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', contentController.getContent);
router.put('/text', requireAdmin, contentController.saveText);
router.delete('/text', requireAdmin, contentController.resetText);
router.get('/image/:id', contentController.getImage);
router.put('/image', requireAdmin, contentController.saveImage);
router.delete('/image', requireAdmin, contentController.resetImage);
router.put('/layout', requireAdmin, contentController.saveLayout);

module.exports = router;
