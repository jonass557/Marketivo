const Vendor = require('../models/Vendor');

/**
 * Résout la boutique active d'un utilisateur vendeur (support multi-boutiques).
 */
const resolveActiveVendor = async (reqUser, populateSpec = null) => {
  if (!reqUser?._id) return null;

  let query = null;
  if (reqUser.vendor) {
    query = Vendor.findOne({ _id: reqUser.vendor, user: reqUser._id });
    if (populateSpec) query = query.populate(populateSpec);
    const active = await query;
    if (active) return active;
  }

  query = Vendor.findOne({ user: reqUser._id }).sort({ createdAt: 1 });
  if (populateSpec) query = query.populate(populateSpec);
  return query;
};

module.exports = resolveActiveVendor;
