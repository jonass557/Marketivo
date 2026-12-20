const express = require('express');
const router = express.Router();
const {
  createOrder,
  estimateShippingEndpoint,
  confirmDelivery,
  adminRefundOrder,
  getOrderInvoice,
  getMyOrders,
  getMyDigitalDownloads,
  getOrderById,
  getAllOrders,
  updateOrderStatus,
  updateOrderTracking,
  deleteOrder,
  getDeliveryOrders,
  updateDeliveryOrderStatus
} = require('../controllers/orderController');
const { protect, optionalProtect, admin, deliveryAgent, vendorOrAdmin } = require('../middleware/auth');

// Devis expédition transfrontalière, poids volumétrique & douane DDP/DAP (Sections 15.4 & 15.5)
router.post('/estimate-shipping', estimateShippingEndpoint);

// Création de commande (supporte client connecté ou mode invité pour le digital)
router.post('/', optionalProtect, createOrder);

// Espace client
router.get('/myorders', protect, getMyOrders);
router.get('/my-digital-downloads', protect, getMyDigitalDownloads);

// Espace livreur
router.get('/delivery/list', protect, deliveryAgent, getDeliveryOrders);
router.put('/:id/delivery-status', protect, deliveryAgent, updateDeliveryOrderStatus);

// Facture / reçu de commande
router.get('/:id/invoice', optionalProtect, getOrderInvoice);

// Confirmation de livraison par code unique (acheteur ou livreur/vendeur)
router.post('/:id/confirm-delivery', optionalProtect, confirmDelivery);

// Détail d'une commande
router.get('/:id', protect, getOrderById);

// Mise à jour suivi colis & numéro de suivi international (Vendeur ou Admin - Section 15.4)
router.put('/:id/tracking', protect, vendorOrAdmin, updateOrderTracking);

// Routes admin
router.get('/', protect, admin, getAllOrders);
router.put('/:id/status', protect, admin, updateOrderStatus);
router.post('/admin/:id/refund', protect, admin, adminRefundOrder);
router.delete('/:id', protect, admin, deleteOrder);

module.exports = router;
