// models/Product.js
// Mongoose schema/model for a tracked product.

const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  price: {
    type: Number,
    required: true
  },
  // Stores the price before the most recent update so we can
  // detect & log price drops.
  previousPrice: {
    type: Number,
    default: null
  },
  url: {
    type: String,
    required: true,
    unique: true, // prevents duplicate tracking of the same URL
    trim: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  lastChecked: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model('Product', productSchema);
