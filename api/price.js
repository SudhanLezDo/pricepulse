export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const { url } = req.query;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Missing ?url= parameter' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return res.status(400).json({ error: 'Invalid URL protocol' });
    }
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  try {
    const response = await fetch(parsedUrl.toString(), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      redirect: 'follow'
    });

    if (!response.ok) {
      return res.status(502).json({ error: `Store returned HTTP ${response.status}` });
    }

    const html = await response.text();
    const extracted = extractPriceAndTitle(html, parsedUrl.hostname);

    if (!extracted.price) {
      return res.status(422).json({
        error: 'Could not extract price from page (store may require JS rendering or anti-bot verification).',
        title: extracted.title || null,
        image: extracted.image || null,
        outOfStock: Boolean(extracted.outOfStock)
      });
    }

    return res.status(200).json({
      price: extracted.price,
      title: extracted.title || null,
      image: extracted.image || null,
      currency: extracted.currency || null,
      outOfStock: Boolean(extracted.outOfStock),
      source: parsedUrl.hostname
    });
  } catch (err) {
    return res.status(500).json({ error: 'Fetch failed', details: err.message });
  }
}

function parseNumericPrice(raw) {
  if (raw == null) return null;
  const cleaned = String(raw).replace(/[,₹$€£\s]/g, '').trim();
  const match = cleaned.match(/\d+(\.\d{1,2})?/);
  if (!match) return null;
  const val = parseFloat(match[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function extractPriceAndTitle(html, hostname) {
  let price = null;
  let title = null;
  let image = null;
  let currency = null;
  let outOfStock = false;

  // Check structured & HTML availability signals
  if (/schema\.org\/OutOfStock|"availability"\s*:\s*"[^"]*OutOfStock"/i.test(html)) {
    outOfStock = true;
  } else if (/(?:currently unavailable|this item is currently out of stock|sold out)/i.test(html.replace(/<script[\s\S]*?<\/script>/gi, ''))) {
    outOfStock = true;
  }

  // 1. JSON-LD structured data (most reliable across e-commerce sites)
  const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of ldMatches) {
    try {
      const data = JSON.parse(m[1].trim());
      const items = Array.isArray(data) ? data : data['@graph'] || [data];
      for (const item of items) {
        if (!item) continue;
        if (!title && item.name && (item['@type'] === 'Product' || item.offers)) {
          title = String(item.name).trim();
        }
        if (!image && item.image) {
          const imgVal = Array.isArray(item.image) ? item.image[0] : (typeof item.image === 'object' ? item.image.url : item.image);
          if (typeof imgVal === 'string' && imgVal.startsWith('http')) image = imgVal;
        }
        const offers = item.offers ? (Array.isArray(item.offers) ? item.offers[0] : item.offers) : null;
        if (offers) {
          const candidate = offers.price ?? offers.lowPrice ?? offers.highPrice;
          const parsed = parseNumericPrice(candidate);
          if (parsed && !price) {
            price = parsed;
            currency = offers.priceCurrency || null;
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2. OpenGraph / Meta price tags
  if (!price) {
    const metaPatterns = [
      /<meta[^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount|twitter:data1)["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["']/i
    ];
    for (const re of metaPatterns) {
      const match = html.match(re);
      if (match) {
        const parsed = parseNumericPrice(match[1]);
        if (parsed) {
          price = parsed;
          break;
        }
      }
    }
  }

  // 3. Store-specific HTML fallbacks (Amazon / Flipkart)
  if (!price && hostname.includes('amazon.')) {
    const amzMatch =
      html.match(/class=["']a-price-whole["'][^>]*>([^<]+)</i) ||
      html.match(/id=["']priceblock_(?:ourprice|dealprice)["'][^>]*>([^<]+)</i);
    if (amzMatch) price = parseNumericPrice(amzMatch[1]);
  }

  if (!price && hostname.includes('flipkart.')) {
    const fkMatch = html.match(/class=["'][^"']*(?:Nx9bqj|_30jeq3)[^"']*["'][^>]*>([^<]+)</i);
    if (fkMatch) price = parseNumericPrice(fkMatch[1]);
  }

  // 4. Title & Image fallback from OpenGraph / meta / Amazon
  if (!title) {
    const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    const docTitle = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    title = (ogTitle?.[1] || docTitle?.[1] || '').trim() || null;
  }

  if (!image) {
    const ogImg =
      html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (ogImg?.[1]?.startsWith('http')) {
      image = ogImg[1];
    } else if (hostname.includes('amazon.')) {
      const amzImg = html.match(/data-old-hires=["'](https:\/\/[^"']+)["']/i) || html.match(/"hiRes":"(https:\/\/[^"]+)"/i);
      if (amzImg?.[1]) image = amzImg[1];
    }
  }

  return { price, title, image, currency, outOfStock };
}
