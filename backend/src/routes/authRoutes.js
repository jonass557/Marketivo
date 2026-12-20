const express = require('express');
const router = express.Router();
const { loginUser, registerUser, loginAdmin, forgotPassword, resetPassword, sendPhoneOtp, verifyPhoneOtp } = require('../controllers/authController');

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/admin/login', loginAdmin);
router.post('/otp/send', sendPhoneOtp);
router.post('/otp/verify', verifyPhoneOtp);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password/:token', resetPassword);

module.exports = router;
