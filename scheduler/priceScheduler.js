// scheduler/priceScheduler.js
// Sets up a node-cron job that periodically re-checks the price
// of every tracked product and updates the database when a
// price drop (or change) is detected.

const cron = require('node-cron');
const Product = require('../models/Product');
const { scrapeProductPage } = require('../utils/scraper');

// Default: every 30 minutes. Can be overridden via .env (PRICE_CHECK_CRON)
const CRON_SCHEDULE = process.env.PRICE_CHECK_CRON || '*/30 * * * *';

/**
 * Checks every tracked product's current price against the
 * stored price. Updates the DB and logs when a drop is found.
 */
async function checkAllProducts() {
  console.log(`[${new Date().toISOString()}] Running scheduled price check...`);

  let products;
  try {
    products = await Product.find();
  } catch (err) {
    console.error('Scheduler: failed to load products from DB:', err.message);
    return;
  }

  if (products.length === 0) {
    console.log('Scheduler: no products are being tracked.');
    return;
  }

  for (const product of products) {
    try {
      const scraped = await scrapeProductPage(product.url);

      if (!scraped) {
        console.warn(
          `Scheduler: could not re-check "${product.title}" (${product.url}) - skipping.`
        );
        continue;
      }

      const oldPrice = product.price;
      const newPrice = scraped.price;

      // Always refresh lastChecked, even if price is unchanged
      product.lastChecked = new Date();

      if (newPrice < oldPrice) {
        // Price dropped! Update DB and log notification.
        product.previousPrice = oldPrice;
        product.price = newPrice;

        await product.save();

        console.log(
          `🔻 Price Dropped: "${product.title}" went from ₹${oldPrice} to ₹${newPrice} (${product.url})`
        );
      } else if (newPrice !== oldPrice) {
        // Price changed but went up - just update price, keep history
        product.previousPrice = oldPrice;
        product.price = newPrice;
        await product.save();

        console.log(
          `Price changed (increase): "${product.title}" went from ₹${oldPrice} to ₹${newPrice}`
        );
      } else {
        // Price unchanged, just persist the lastChecked timestamp
        await product.save();
      }
    } catch (err) {
      console.error(
        `Scheduler: error checking product "${product.title}":`,
        err.message
      );
    }
  }

  console.log(`[${new Date().toISOString()}] Price check completed.`);
}

/**
 * Starts the cron job. Call this once when the server starts.
 */
function startPriceScheduler() {
  console.log(`Price scheduler started with schedule: "${CRON_SCHEDULE}"`);

  cron.schedule(CRON_SCHEDULE, () => {
    checkAllProducts().catch((err) =>
      console.error('Scheduler: unexpected error:', err)
    );
  });
}

module.exports = {
  startPriceScheduler,
  checkAllProducts
};
