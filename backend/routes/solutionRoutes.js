const express = require('express');
const solutionController = require('../controllers/solutionController');

const { requireAdmin } = require('../controllers/authController');

const router = express.Router();

router.get('/', solutionController.getSolutions);
router.post('/', requireAdmin, solutionController.createSolution);
router.put('/:id', requireAdmin, solutionController.updateSolution);
router.delete('/:id', requireAdmin, solutionController.deleteSolution);

module.exports = router;
