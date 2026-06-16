// server.js
// Entry point for the Price Tracker backend.
// Sets up Express, connects to MongoDB, mounts routes,
// and starts the price-checking cron scheduler.

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const productRoutes = require('./routes/productRoutes');
const { startPriceScheduler } = require('./scheduler/priceScheduler');

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/price-tracker';

// --- Middleware ---
app.use(cors()); // allow requests from the Chrome extension
app.use(express.json()); // parse JSON request bodies

// --- Routes ---
app.use('/api/product', productRoutes);

// Simple health check route
app.get('/', (req, res) => {
  res.json({ message: 'Price Tracker backend is running.' });
});

// --- Connect to MongoDB and start server ---
async function start() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB:', MONGO_URI);

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });

    // Start the periodic price-check job
    startPriceScheduler();
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
