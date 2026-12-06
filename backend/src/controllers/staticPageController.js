const asyncHandler = require('express-async-handler');
const StaticPage = require('../models/StaticPage');

// @desc    Get published static pages (Public)
// @route   GET /api/pages
// @access  Public
const getPublicPages = asyncHandler(async (req, res) => {
  const pages = await StaticPage.find({ isPublished: true }).sort({ title: 1 }).lean();
  res.json(pages);
});

// @desc    Get all static pages (Admin)
// @route   GET /api/pages/admin/all
// @access  Private/Admin
const getAllPagesAdmin = asyncHandler(async (req, res) => {
  const pages = await StaticPage.find().sort({ createdAt: -1 }).lean();
  res.json(pages);
});

// @desc    Get single static page by slug (Public)
// @route   GET /api/pages/:slug
// @access  Public
const getPageBySlug = asyncHandler(async (req, res) => {
  const slug = (req.params.slug || '').toLowerCase().trim();
  const page = await StaticPage.findOne({ slug, isPublished: true }).lean();

  if (!page) {
    res.status(404);
    throw new Error('Page introuvable');
  }

  res.json(page);
});

// @desc    Create static page (Admin)
// @route   POST /api/pages
// @access  Private/Admin
const createPage = asyncHandler(async (req, res) => {
  const { title, slug, content, metaDescription, isPublished, showInFooter } = req.body;
  if (!title || !content) {
    res.status(400);
    throw new Error('Titre et contenu requis');
  }

  const normalizedSlug = (slug || title)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

  const exists = await StaticPage.findOne({ slug: normalizedSlug });
  if (exists) {
    res.status(400);
    throw new Error('Une page avec ce slug existe déjà');
  }

  const page = await StaticPage.create({
    title: title.trim(),
    slug: normalizedSlug,
    content,
    metaDescription: metaDescription || '',
    isPublished: isPublished !== undefined ? Boolean(isPublished) : true,
    showInFooter: showInFooter !== undefined ? Boolean(showInFooter) : true
  });

  res.status(201).json(page);
});

// @desc    Update static page (Admin)
// @route   PUT /api/pages/:id
// @access  Private/Admin
const updatePage = asyncHandler(async (req, res) => {
  const page = await StaticPage.findById(req.params.id);
  if (!page) {
    res.status(404);
    throw new Error('Page introuvable');
  }

  const { title, slug, content, metaDescription, isPublished, showInFooter } = req.body;
  if (title !== undefined) page.title = title.trim();
  if (slug !== undefined) {
    page.slug = slug
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }
  if (content !== undefined) page.content = content;
  if (metaDescription !== undefined) page.metaDescription = metaDescription;
  if (isPublished !== undefined) page.isPublished = Boolean(isPublished);
  if (showInFooter !== undefined) page.showInFooter = Boolean(showInFooter);

  const updated = await page.save();
  res.json(updated);
});

// @desc    Delete static page (Admin)
// @route   DELETE /api/pages/:id
// @access  Private/Admin
const deletePage = asyncHandler(async (req, res) => {
  const page = await StaticPage.findByIdAndDelete(req.params.id);
  if (!page) {
    res.status(404);
    throw new Error('Page introuvable');
  }
  res.json({ message: 'Page supprimée avec succès' });
});

module.exports = {
  getPublicPages,
  getAllPagesAdmin,
  getPageBySlug,
  createPage,
  updatePage,
  deletePage
};
