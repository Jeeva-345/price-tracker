// routes/productRoutes.js
// REST API routes for tracked products.

const express = require('express');
const router = express.Router();
const Product = require('../models/Product');

/**
 * POST /api/product
 * Saves a new product to track. Prevents duplicate tracking
 * of the same URL.
 *
 * Expected body: { title: string, price: number, url: string }
 */
router.post('/', async (req, res) => {
  try {
    const { title, price, url } = req.body;

    // Basic validation
    if (!title || price === undefined || price === null || !url) {
      return res.status(400).json({
        message: 'title, price and url are required fields.'
      });
    }

    if (typeof price !== 'number' || isNaN(price)) {
      return res.status(400).json({ message: 'price must be a valid number.' });
    }

    // Prevent duplicate tracking (same URL)
    const existing = await Product.findOne({ url });
    if (existing) {
      return res.status(200).json({
        message: 'Product is already being tracked.',
        duplicate: true,
        product: existing
      });
    }

    const product = new Product({
      title,
      price,
      url,
      previousPrice: null,
      createdAt: new Date(),
      lastChecked: new Date()
    });

    await product.save();

    return res.status(201).json({
      message: 'Product saved and is now being tracked.',
      duplicate: false,
      product
    });
  } catch (err) {
    console.error('POST /api/product error:', err);
    return res.status(500).json({ message: 'Server error while saving product.' });
  }
});

/**
 * GET /api/product
 * Returns the list of all tracked products, most recently
 * added first.
 */
router.get('/', async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 });
    return res.status(200).json(products);
  } catch (err) {
    console.error('GET /api/product error:', err);
    return res.status(500).json({ message: 'Server error while fetching products.' });
  }
});

module.exports = router;
