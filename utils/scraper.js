// utils/scraper.js
// Utility responsible for fetching a product page and extracting
// its current title and price using axios + cheerio.
//
// NOTE: Amazon and (especially) Flipkart frequently rename their
// CSS classes (e.g. "._30jeq3" today might be something else next
// month). To stay resilient, this module:
//   1. First tries a list of known/likely selectors.
//   2. Falls back to a heuristic scan of the raw text for the
//      first "₹<number>" pattern that isn't inside a struck-through
//      (old/MRP price) element.
//   3. Falls back to the og:title meta tag for the title.

const axios = require('axios');
const cheerio = require('cheerio');

// A realistic browser User-Agent helps avoid being blocked by
// basic bot-detection on Amazon/Flipkart.
const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-IN,en;q=0.9',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
};

/**
 * Cleans a raw price string (e.g. "₹1,29,990", "1,299.00")
 * into a plain JavaScript number. Returns null if it cannot
 * be parsed into a valid number.
 */
function cleanPriceString(rawPrice) {
  if (!rawPrice) return null;

  const cleaned = rawPrice.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;

  const value = parseFloat(cleaned);
  return isNaN(value) ? null : value;
}

/**
 * Returns true if the given cheerio element is, or is nested inside,
 * a struck-through element (<del>, <s>, <strike>, or anything with
 * "strike"/"mrp"/"line-through" in its class/style) - these usually
 * mark the old/crossed-out MRP price rather than the current price.
 */
function isLikelyOldPrice($, el, maxDepth = 4) {
  let node = el;
  let depth = 0;

  while (node && node.type === 'tag' && depth <= maxDepth) {
    const tagName = (node.tagName || '').toLowerCase();
    const className = ($(node).attr('class') || '').toLowerCase();
    const style = ($(node).attr('style') || '').toLowerCase();

    if (tagName === 'del' || tagName === 's' || tagName === 'strike') return true;
    if (/strike|line-through|mrp|cut-?price|original-?price/.test(className)) return true;
    if (style.includes('line-through')) return true;

    node = node.parent;
    depth++;
  }

  return false;
}

/**
 * Heuristic fallback: scans every element's OWN text (not nested
 * children's text) for something matching "₹<number>" / "Rs <number>"
 * and returns the first non struck-through match found in document order.
 * This is a reasonable proxy for "the main displayed price" since the
 * current price almost always appears before the crossed-out MRP in
 * the markup.
 */
function findPriceHeuristically($) {
  const priceTextPattern = /(₹|Rs\.?|INR)\s?[\d][\d,]*(\.\d{1,2})?/;

  let result = null;

  $('body *').each((_, el) => {
    if (result) return; // already found one, stop early

    const node = $(el);
    const ownText = node
      .contents()
      .filter((__, c) => c.type === 'text')
      .text()
      .trim();

    if (!ownText || ownText.length > 30) return;
    if (!priceTextPattern.test(ownText)) return;
    if (isLikelyOldPrice($, el)) return;

    result = ownText;
  });

  return result;
}

/**
 * Heuristic fallback for the product title: og:title meta tag,
 * then <h1>, then <title> (with common site suffixes stripped).
 */
function findTitleHeuristically($) {
  const ogTitle = $('meta[property="og:title"]').attr('content');
  if (ogTitle && ogTitle.trim()) return ogTitle.trim();

  const h1 = $('h1').first().text().trim();
  if (h1) return h1;

  const docTitle = $('title').first().text().trim();
  if (docTitle) {
    return docTitle.split(/[-:|]\s*(Flipkart|Amazon)/i)[0].trim();
  }

  return null;
}

/**
 * Fetches the given product URL and extracts { title, price }.
 *
 * Returns null if:
 *  - The site is not Amazon/Flipkart
 *  - The page could not be fetched
 *  - Neither known selectors nor the heuristic fallback could find
 *    a title/price (page layout changed drastically, product
 *    unavailable, CAPTCHA page, etc.)
 *
 * @param {string} url - The product page URL
 * @returns {Promise<{title: string, price: number} | null>}
 */
async function scrapeProductPage(url) {
  let html;

  try {
    const response = await axios.get(url, {
      headers: REQUEST_HEADERS,
      timeout: 10000
    });
    html = response.data;
  } catch (err) {
    console.error(`Scraper: failed to fetch ${url} -> ${err.message}`);
    return null;
  }

  const $ = cheerio.load(html);
  let title = null;
  let rawPrice = null;

  if (url.includes('amazon.in')) {
    title = $('#productTitle').first().text().trim();

    // Known selectors for Amazon
    rawPrice = $('.a-price .a-price-whole').first().text().trim();
    if (!rawPrice) rawPrice = $('.a-price-whole').first().text().trim();
    if (!rawPrice) rawPrice = $('#priceblock_ourprice').first().text().trim();
    if (!rawPrice) rawPrice = $('#priceblock_dealprice').first().text().trim();
    if (!rawPrice) {
      rawPrice = $('#corePrice_feature_div .a-price .a-offscreen').first().text().trim();
    }
  } else if (url.includes('flipkart.com')) {
    title = $('span.B_NuCI').first().text().trim();
    if (!title) title = $('span.VU-ZEz').first().text().trim();

    // Known selectors for Flipkart (these change often!)
    rawPrice = $('div._30jeq3._16Jk6d').first().text().trim();
    if (!rawPrice) rawPrice = $('div._30jeq3').first().text().trim();
    if (!rawPrice) rawPrice = $('div.Nx9bqj.CxhGGd').first().text().trim();
    if (!rawPrice) rawPrice = $('div._16Jk6d').first().text().trim();
    if (!rawPrice) rawPrice = $('div.Nx9bqj').first().text().trim();
  } else {
    // Not a supported site
    return null;
  }

  // Fall back to heuristic scanning if known selectors didn't work
  if (!title) {
    title = findTitleHeuristically($);
  }

  if (!rawPrice) {
    rawPrice = findPriceHeuristically($);
  }

  const price = cleanPriceString(rawPrice);

  // If either piece of data is missing, treat it as "not a
  // valid / scrapeable product page" rather than throwing.
  if (!title || price === null) {
    console.warn(`Scraper: could not extract product data from ${url}`);
    return null;
  }

  return { title, price };
}

module.exports = {
  scrapeProductPage,
  cleanPriceString
};
