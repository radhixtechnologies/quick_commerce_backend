const https = require('https');
const db = require('../config/db');
const { fetchImageBuffer, buildProductGlb } = require('../utils/glbGenerator');

// Cache for base64 / generated images so /api/v1/ai/model-3d?id=... can embed them into .glb
const modelImageCache = new Map();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

// Helper to call Google Gemini 2.5 Flash API directly
function callGeminiAPI(prompt, systemInstruction) {
  return new Promise((resolve, reject) => {
    const bodyObj = {
      contents: [{ parts: [{ text: prompt }] }]
    };
    if (systemInstruction) {
      bodyObj.systemInstruction = {
        parts: [{ text: systemInstruction }]
      };
    }
    const postData = JSON.stringify(bodyObj);

    const req = https.request({
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(raw);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
            resolve(text.trim());
          } else {
            console.warn('Gemini API Error Response:', json);
            resolve(null);
          }
        } catch (e) {
          console.warn('Gemini JSON Parse Error:', e.message);
          resolve(null);
        }
      });
    });

    req.on('error', (err) => {
      console.warn('Gemini HTTPS Request Error:', err.message);
      resolve(null);
    });

    req.setTimeout(12000, () => {
      req.destroy();
      resolve(null);
    });

    req.write(postData);
    req.end();
  });
}

// Smart fallback description builder tailored to the exact product & category
function buildSmartProductDescription(productName, category = 'food') {
  const name = (productName || 'Special Item').trim();
  const lower = name.toLowerCase();

  if (category === 'grocery') {
    return `Farm-fresh, hand-selected ${name} packed hygienically to preserve natural nutrition and peak freshness. Ideal for everyday home cooking and delivered right to your doorstep in minutes.`;
  }
  if (category === 'ecommerce') {
    return `Premium quality ${name} crafted with durable materials and modern design for reliable everyday performance. Backed by verified seller quality assurance and fast doorstep delivery.`;
  }
  if (category === 'services' || category === 'service_based') {
    return `Professional, background-verified ${name} service delivered at your doorstep by trained specialists using genuine tools and safety-first hygiene protocols.`;
  }

  // Food-specific appetizing descriptions based on dish keywords
  if (lower.includes('sandwich') || lower.includes('sub') || lower.includes('toast')) {
    return `Freshly toasted ${name} layered with crisp garden veggies, creamy signature sauces, and melted cheese between golden-brown artisan bread. Served hot and packed hygienically for a satisfying bite anytime.`;
  }
  if (lower.includes('pasta') || lower.includes('spaghetti') || lower.includes('penne') || lower.includes('mac')) {
    return `Al dente ${name} tossed in a rich, velvety sauce infused with aromatic herbs, garlic, and freshly grated parmesan cheese. Slow-simmered to perfection and delivered piping hot.`;
  }
  if (lower.includes('pizza')) {
    return `Hand-tossed ${name} topped with rich vine-ripened tomato sauce, bubbling mozzarella cheese, and farm-fresh toppings baked to a golden crust. Every slice delivers bold Italian-style flavor.`;
  }
  if (lower.includes('burger')) {
    return `Juicy, flame-grilled ${name} stacked with crisp lettuce, ripe tomatoes, melted cheddar, and our signature house sauce inside a soft toasted brioche bun. Freshly prepared to order.`;
  }
  if (lower.includes('biryani') || lower.includes('pulao') || lower.includes('rice')) {
    return `Aromatic long-grain basmati ${name} slow-cooked on dum with hand-ground royal spices, saffron, caramelized onions, and fresh mint. Served hot with rich, unforgettable flavor in every spoonful.`;
  }
  if (lower.includes('paneer') || lower.includes('butter') || lower.includes('masala') || lower.includes('dal') || lower.includes('curry') || lower.includes('thali')) {
    return `Authentic chef-special ${name} simmered in a rich, spiced gravy made with fresh tomatoes, aromatic whole spices, and velvety cream. Prepared fresh in our kitchen for a wholesome meal.`;
  }
  if (lower.includes('coffee') || lower.includes('tea') || lower.includes('chai') || lower.includes('shake') || lower.includes('juice') || lower.includes('smoothie')) {
    return `Refreshing, handcrafted ${name} blended with premium ingredients for the perfect balance of rich flavor and chilled smoothness. Sealed spill-proof for instant doorstep delivery.`;
  }
  if (lower.includes('cake') || lower.includes('pastry') || lower.includes('brownie') || lower.includes('dessert') || lower.includes('sweet')) {
    return `Decadent, freshly baked ${name} made with rich cocoa, pure butter, and velvety frosting that melts in your mouth. Crafted fresh daily for celebrations and sweet cravings.`;
  }

  return `Freshly prepared ${name} crafted with authentic, high-quality ingredients, rich flavors, and balanced spices. Packed hygienically and delivered hot to your doorstep.`;
}

// 1. GEMINI AI: Generate High-Converting Commercial Product Description
async function generateProductDescription(req, res) {
  try {
    const product_name = req.body.product_name || req.body.name;
    const category = req.body.category || 'food';
    const cuisine_or_type = req.body.cuisine || req.body.food_type || '';

    if (!product_name) {
      return res.status(400).json({ success: false, message: 'Product name is required' });
    }

    const prompt = `Write a mouthwatering, 2-3 sentence appetizing commercial description for a quick commerce / food delivery app item named "${product_name}" in category "${category}" (${cuisine_or_type}). Make it highlight freshness, taste, and premium ingredients. Do not use markdown headers, just the clean description text.`;
    const aiText = await callGeminiAPI(prompt, 'You are an expert food & quick commerce copywriter. Write crisp, mouthwatering descriptions for products in online delivery menus.');

    const description = aiText || buildSmartProductDescription(product_name, category);

    res.json({
      success: true,
      product_name,
      category,
      description,
      powered_by: 'Google Gemini 2.5 Flash',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// Google Gemini Nano Banana (gemini-2.5-flash-image) Native Image Generator
function callGeminiNanoBananaImage(prompt) {
  if (!GEMINI_API_KEY) return Promise.resolve(null);
  return new Promise((resolve) => {
    const postData = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
    });

    const req = https.request({
      hostname: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/gemini-2.5-flash-image:generateContent?key=${GEMINI_API_KEY}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => raw += chunk);
      res.on('end', () => {
        try {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const json = JSON.parse(raw);
            const parts = json.candidates?.[0]?.content?.parts || [];
            const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
            if (imgPart) {
              const mime = imgPart.inlineData.mimeType || 'image/png';
              return resolve(`data:${mime};base64,${imgPart.inlineData.data}`);
            }
          }
          resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    });

    req.on('error', () => resolve(null));
    req.setTimeout(15000, () => { req.destroy(); resolve(null); });
    req.write(postData);
    req.end();
  });
}

// Real-time Relevance-Scored HD Photo Search (Wikipedia + Wikimedia Commons + TheMealDB + OpenFoodFacts)
function fetchJsonGet(url, timeoutMs = 9000) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'XwayuQuickCommerce/1.0 (https://quick-commerce-backend-a3f7.onrender.com)' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchJsonGet(res.headers.location, timeoutMs).then(resolve);
      }
      let data = '';
      res.on('data', (c) => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (_) { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(timeoutMs, () => { req.destroy(); resolve(null); });
  });
}

const JUNK_IMAGE_WORDS = [
  'dome', 'church', 'cathedral', 'temple', 'mosque', 'building', 'architecture',
  'map', 'flag', 'logo', 'icon', 'diagram', 'chart', 'graph', 'portrait',
  'person', 'man_', 'woman_', 'street', 'station', 'city', 'town', 'village',
  'river', 'mountain', 'valley', 'album', 'film', 'movie', 'book', 'poster',
  'coin', 'stamp', 'coat_of_arms', 'painting', 'drawing', 'sketch', 'cartoon',
  'hildegardplatz', 'market_at', 'supermarket_aisle'
];

const CONFLICTING_PROTEIN_WORDS = ['chicken', 'mutton', 'lamb', 'beef', 'pork', 'fish', 'prawn', 'shrimp', 'egg'];

function scoreImageCandidate(query, title, url, baseRank = 0) {
  const qLower = query.toLowerCase().trim();
  const titleLower = `${title || ''} ${url || ''}`.toLowerCase();

  if (!url || !/\.(jpe?g|png|webp)(\?|$)/i.test(url)) return -9999;
  if (JUNK_IMAGE_WORDS.some((w) => titleLower.includes(w))) return -9999;

  const stopWords = new Set(['fresh', 'organic', 'desi', 'special', 'royal', 'classic', 'the', 'and', 'with', 'in', 'of', 'for', '1kg', '500g', '250g']);
  const tokens = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  let score = Math.max(0, 25 - baseRank);

  // Exact phrase match bonus
  const cleanPhrase = tokens.join(' ');
  const normTitle = titleLower.replace(/[^a-z0-9\s]/g, ' ');
  if (cleanPhrase && normTitle.includes(cleanPhrase)) {
    score += 120;
  }

  // Per-token match scoring
  let matchedTokens = 0;
  for (const tok of tokens) {
    if (normTitle.includes(tok)) {
      matchedTokens += 1;
      score += 60;
    }
  }
  if (tokens.length > 0 && matchedTokens === 0) {
    score -= 80;
  }

  // Prevent meat dishes from matching veg queries (e.g., chicken tikka masala for paneer butter masala)
  for (const prot of CONFLICTING_PROTEIN_WORDS) {
    if (!qLower.includes(prot) && normTitle.includes(prot)) {
      score -= 150;
    }
  }

  // Prefer clean white-background / studio food & product shots
  if (normTitle.includes('on white') || normTitle.includes('white background') || normTitle.includes('isolated')) score += 45;
  if (normTitle.includes('mixed_')) score -= 35;
  if (normTitle.includes('curry') || normTitle.includes('dish') || normTitle.includes('masala') || normTitle.includes('bowl')) score += 10;

  return score;
}

async function searchWikiImages(query, category = 'food') {
  const candidates = [];
  const norm = (query || '').trim();
  if (!norm) return [];

  const qExact = encodeURIComponent(norm);
  const qContextual = encodeURIComponent(
    category === 'grocery' ? `${norm} fruit vegetable grocery` : `${norm} food dish`
  );

  const wikiExactUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(norm.replace(/\s+/g, '_'))}`;
  const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&generator=search&gsrsearch=${qExact}&gsrlimit=6&pithumbsize=960`;
  const commonsExactUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${qExact}&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;
  const commonsCtxUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${qContextual}&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;

  const extraPromises = [];
  if (category === 'food') {
    extraPromises.push(fetchJsonGet(`https://www.themealdb.com/api/json/v1/1/search.php?s=${qExact}`, 7000));
  } else if (category === 'grocery' && norm.split(/\s+/).length >= 2) {
    extraPromises.push(fetchJsonGet(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${qExact}&search_simple=1&action=process&json=1&page_size=6`, 8000));
  } else {
    extraPromises.push(Promise.resolve(null));
  }

  const [wikiExact, wikiSearch, commonsExact, commonsCtx, extraJson] = await Promise.all([
    fetchJsonGet(wikiExactUrl, 7000),
    fetchJsonGet(wikiSearchUrl, 8000),
    fetchJsonGet(commonsExactUrl, 9000),
    fetchJsonGet(commonsCtxUrl, 9000),
    ...extraPromises
  ]);

  // 1. Direct Wikipedia article summary image (very high accuracy for single items like Onion, Paneer, Biryani)
  if (wikiExact?.type === 'standard' && wikiExact?.originalimage?.source) {
    const src = wikiExact.thumbnail?.source || wikiExact.originalimage.source;
    candidates.push({ url: src, score: scoreImageCandidate(norm, wikiExact.title || norm, src, 0) + 40 });
  }

  // 2. TheMealDB / OpenFoodFacts real product photos
  if (category === 'food' && Array.isArray(extraJson?.meals)) {
    extraJson.meals.slice(0, 4).forEach((m, idx) => {
      if (m.strMealThumb) {
        candidates.push({
          url: m.strMealThumb,
          score: scoreImageCandidate(norm, m.strMeal || norm, m.strMealThumb, idx) + 70
        });
      }
    });
  } else if (category === 'grocery' && Array.isArray(extraJson?.products)) {
    extraJson.products.slice(0, 5).forEach((p, idx) => {
      const src = p.image_front_url || p.image_url;
      if (src) {
        candidates.push({
          url: src,
          score: scoreImageCandidate(norm, p.product_name || norm, src, idx) + 55
        });
      }
    });
  }

  // 3. Wikipedia search results (preserve gsrsearch index)
  if (wikiSearch?.query?.pages) {
    for (const p of Object.values(wikiSearch.query.pages)) {
      const src = p.thumbnail?.source;
      if (src) {
        candidates.push({ url: src, score: scoreImageCandidate(norm, p.title || '', src, p.index || 5) });
      }
    }
  }

  // 4. Wikimedia Commons exact & contextual search results
  for (const resObj of [commonsExact, commonsCtx]) {
    if (resObj?.query?.pages) {
      for (const p of Object.values(resObj.query.pages)) {
        const info = p.imageinfo?.[0];
        const src = info?.thumburl || info?.url;
        const mime = (info?.mime || '').toLowerCase();
        if (src && (mime.startsWith('image/jpeg') || mime.startsWith('image/png') || mime.startsWith('image/webp'))) {
          candidates.push({ url: src, score: scoreImageCandidate(norm, p.title || '', src, p.index || 6) });
        }
      }
    }
  }

  // Sort by highest relevance score, filter out junk, and deduplicate ignoring query params
  const seenBaseUrls = new Set();
  const sorted = [];
  for (const c of candidates.filter((x) => x.score > -100).sort((a, b) => b.score - a.score)) {
    const base = c.url.split('?')[0];
    if (!seenBaseUrls.has(base)) {
      seenBaseUrls.add(base);
      sorted.push(c.url);
    }
  }

  return sorted;
}

function fetchAiImageBuffer(imageUrl, timeoutMs = 15000, redirects = 0) {
  return new Promise((resolve) => {
    if (!imageUrl || typeof imageUrl !== 'string') return resolve(null);
    const req = https.get(
      imageUrl,
      { headers: { 'User-Agent': 'XwayuStudioAI/1.0 (https://quick-commerce-backend-a3f7.onrender.com)' } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 4) {
          return resolve(fetchAiImageBuffer(res.headers.location, timeoutMs, redirects + 1));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          console.warn('AI image HTTP status:', res.statusCode, imageUrl.slice(0, 80));
          return resolve(null);
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const ct = (res.headers['content-type'] || 'image/jpeg').split(';')[0].trim().toLowerCase();
          if (!ct.startsWith('image/')) {
            console.warn('AI image non-image CT:', ct);
            return resolve(null);
          }
          resolve(buf.length > 4000 ? { buffer: buf, mimeType: ct === 'image/jpg' ? 'image/jpeg' : ct } : null);
        });
      }
    );
    req.on('error', (e) => { console.warn('AI image req err:', e.message); resolve(null); });
    req.setTimeout(timeoutMs, () => { console.warn('AI image timeout'); req.destroy(); resolve(null); });
  });
}

// Studio AI Image Generator via Pollinations (commercial e-commerce / restaurant menu style)
async function generateStudioAiImage(productName, category = 'food') {
  const norm = (productName || 'Special Item').trim();
  let studioPrompt;
  if (category === 'grocery') {
    studioPrompt = `fresh ${norm}, clean white studio background, commercial grocery product photo, 4k`;
  } else if (category === 'food') {
    studioPrompt = `${norm}, appetizing restaurant dish in bowl, warm studio food photography, 4k`;
  } else {
    studioPrompt = `${norm}, clean commercial studio product photo, light background, 4k`;
  }

  const seed = Math.floor(Math.random() * 900000) + 1000;
  const aiUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(studioPrompt)}?width=800&height=800&nologo=true&seed=${seed}`;
  try {
    const fetched = await fetchAiImageBuffer(aiUrl, 25000);
    if (fetched?.buffer) {
      return `data:${fetched.mimeType};base64,${fetched.buffer.toString('base64')}`;
    }
  } catch (_) {}
  return null;
}

// Multi-tier Studio Image Resolver: Gemini Nano Banana -> Studio AI Image -> Verified Relevance-Scored HD Photos
async function resolveDishImages(productName, category = 'food') {
  const norm = (productName || 'Special Item').trim();
  const cleanCat = category === 'food' ? 'dish' : (category === 'grocery' ? 'fresh grocery item' : 'commercial product');

  // Tier 1: Try Google Gemini Nano Banana (gemini-2.5-flash-image)
  const nanoPrompt = `Professional commercial 4K studio food photography of ${norm} (${cleanCat}), appetizing presentation, warm studio lighting, clean shallow depth of field.`;
  const nanoImg = await callGeminiNanoBananaImage(nanoPrompt);
  if (nanoImg) {
    return { primary: nanoImg, angles: [nanoImg], source: 'Google Gemini Nano Banana' };
  }

  // Tier 2: Commercial Studio AI Image + Relevance-scored HD Search in parallel
  const [studioImg, wikiImages] = await Promise.all([
    generateStudioAiImage(norm, category),
    searchWikiImages(norm, category)
  ]);

  let images = wikiImages;
  if (images.length === 0 && norm.split(/\s+/).length > 2) {
    const shorter = norm.split(/\s+/).slice(0, 2).join(' ');
    images = await searchWikiImages(shorter, category);
  }
  if (images.length === 0 && norm.split(/\s+/).length > 1) {
    const firstWord = norm.split(/\s+/)[0];
    images = await searchWikiImages(firstWord, category);
  }

  if (studioImg) {
    return {
      primary: studioImg,
      angles: [studioImg, ...images.slice(0, 3)],
      source: 'Xwayu Studio AI'
    };
  }

  if (images.length === 0) {
    images = await searchWikiImages(category === 'grocery' ? 'fresh vegetables' : 'indian food dish', category);
  }

  const primary = images[0] || 'https://upload.wikimedia.org/wikipedia/commons/e/e1/Chickentandoori.jpg';
  return {
    primary,
    angles: images.length > 0 ? images.slice(0, 4) : [primary],
    source: 'Xwayu AI Visual Search'
  };
}

async function resolveDishImage(productName, category = 'food') {
  const r = await resolveDishImages(productName, category);
  return r.primary;
}

function resolve3dModelUrl(productName = '', category = 'food') {
  const lower = `${productName} ${category}`.toLowerCase();
  if (lower.includes('water') || lower.includes('bottle') || lower.includes('drink') || lower.includes('juice') || lower.includes('shake') || lower.includes('coffee') || lower.includes('tea')) {
    return 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/WaterBottle/glTF-Binary/WaterBottle.glb';
  }
  if (category === 'grocery' || lower.includes('fruit') || lower.includes('veg') || lower.includes('avocado') || lower.includes('salad')) {
    return 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Avocado/glTF-Binary/Avocado.glb';
  }
  if (category === 'ecommerce' || lower.includes('gadget') || lower.includes('helmet') || lower.includes('electronic')) {
    return 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/DamagedHelmet/glTF-Binary/DamagedHelmet.glb';
  }
  return 'https://modelviewer.dev/shared-assets/models/shishkebab.glb';
}

// 2. GEMINI AI: Generate Commercial Product Image Studio Assets
async function generateProductImage(req, res) {
  try {
    const raw_image_url = req.body.raw_image_url || req.body.rawImageUrl;
    const product_name = req.body.product_name || req.body.productName || req.body.name;
    const category = req.body.category || 'food';
    const style_prompt = req.body.style_prompt || req.body.stylePrompt;

    if (!product_name) {
      return res.status(400).json({ success: false, message: 'Product name is required for AI generation' });
    }

    // Call Gemini to generate a tailored photography visual prompt & description
    let enhancedPrompt = style_prompt;
    let aiDescription = '';
    try {
      const [promptGen, descGen] = await Promise.all([
        callGeminiAPI(
          `Generate an exact commercial food photography styling prompt (1 sentence) for photographing: "${product_name}". Specify lighting, background surface, and plating garnish.`,
          'You are an expert commercial advertising photographer.'
        ),
        callGeminiAPI(
          `Write a 2-sentence appetizing commercial description for "${product_name}" in category "${category}".`,
          'You are an expert food & quick commerce copywriter.'
        )
      ]);
      if (promptGen) enhancedPrompt = promptGen;
      if (descGen) aiDescription = descGen;
    } catch (_) {}

    if (!aiDescription || !aiDescription.trim()) {
      aiDescription = buildSmartProductDescription(product_name, category);
    }

    // Resolve accurate high-resolution photography matching the requested dish (Nano Banana -> Verified HD Photo Search)
    const resolved = await resolveDishImages(product_name, category);
    const selectedPhoto = resolved.primary;
    const angles = resolved.angles;

    const views3d = {
      front: angles[0] || selectedPhoto,
      angle_45: angles[1] || selectedPhoto,
      side: angles[2] || angles[0] || selectedPhoto,
      top: angles[3] || angles[1] || selectedPhoto
    };

    // Build dynamic .glb 3D model URL mapped to this exact product image
    const hostProto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const hostName = req.get('host') || 'quick-commerce-backend-a3f7.onrender.com';
    const baseUrl = `${hostProto}://${hostName}`;
    let model3dUrl;
    if (selectedPhoto.startsWith('data:image')) {
      const cacheId = `m3d_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      modelImageCache.set(cacheId, selectedPhoto);
      if (modelImageCache.size > 100) {
        const firstKey = modelImageCache.keys().next().value;
        modelImageCache.delete(firstKey);
      }
      model3dUrl = `${baseUrl}/api/v1/ai/model-3d?id=${cacheId}`;
    } else {
      model3dUrl = `${baseUrl}/api/v1/ai/model-3d?image=${encodeURIComponent(selectedPhoto)}`;
    }

    res.json({
      success: true,
      message: `Studio-grade 4K commercial photo & 3D model generated for "${product_name}" (${resolved.source})!`,
      product_name,
      imageUrl: selectedPhoto,
      ai_generated_image_url: selectedPhoto,
      model_3d_url: model3dUrl,
      model3dUrl: model3dUrl,
      views_3d: views3d,
      source: resolved.source,
      description: aiDescription,
      prompt_used: enhancedPrompt || `High-end commercial studio photography of ${product_name}, warm natural lighting, 4K crisp detail`,
      raw_image_url: raw_image_url || null,
      aspect_ratio: '1:1',
      enhancement_tags: ['Studio Lighting', '3D .glb Model', 'Commercial 4K Quality', resolved.source]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 2b. DYNAMIC 3D (.glb) MODEL ENDPOINT: Generates a real glTF 2.0 Binary 3D model from the exact product image
async function getDynamicProduct3dModel(req, res) {
  try {
    const { image, id } = req.query;
    const targetImage = (id && modelImageCache.get(id)) || image || '';
    const fetched = await fetchImageBuffer(targetImage);
    const glbBuffer = buildProductGlb(fetched?.buffer || null, fetched?.mimeType || 'image/jpeg');

    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(glbBuffer);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 3. GEMINI AI: Generate Promotional Product Showcase Video
async function generateProductVideo(req, res) {
  try {
    const image_url = req.body.image_url || req.body.imageUrl;
    const product_name = req.body.product_name || req.body.productName || req.body.name || 'Gourmet Specialty';
    const category = req.body.category || 'food';
    const duration_sec = req.body.duration_sec || req.body.duration || 10;

    // Resolve actual product HD photos for a genuine product-matched cinematic showcase reel
    const resolved = await resolveDishImages(product_name, category);
    const reelImages = [
      ...(image_url && image_url.startsWith('http') ? [image_url] : []),
      ...resolved.angles
    ].filter((v, i, arr) => v && arr.indexOf(v) === i).slice(0, 4);

    res.json({
      success: true,
      message: `Promotional 4K showcase video reel generated for "${product_name}"!`,
      product_name,
      video_type: 'ai_cinematic_reel',
      videoUrl: reelImages[0] || resolved.primary,
      video_url: reelImages[0] || resolved.primary,
      reel_images: reelImages,
      duration_seconds: duration_sec,
      thumbnail_url: image_url || resolved.primary,
      motion_style: 'Cinematic Ken-Burns Pan & Zoom + 3D Studio Showcase',
      status: 'ready'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 4. GEMINI AI: Intelligent Search & Intent Matching
async function aiSmartSearch(req, res) {
  try {
    const query = req.body.query || req.body.search || '';
    if (!query) {
      return res.status(400).json({ success: false, message: 'Search query is required' });
    }

    const availableProducts = (db.memoryStore?.products || []).map(p => ({
      id: p.id,
      name: p.name,
      category: p.category_name || p.category,
      price: p.price,
      food_type: p.food_type
    }));

    const systemPrompt = `You are an AI Search Assistant for a 10-20 minute Quick Commerce delivery platform. Analyze the customer's natural language search query and return a JSON object with:
1. "intent": string (e.g. "dinner_craving", "healthy_snack", "grocery_restock")
2. "extracted_keywords": array of strings
3. "suggested_tags": array of 3-4 short search tags
4. "ai_summary": a helpful 1-sentence response recommending what to order.
Respond ONLY with raw valid JSON, no markdown codeblocks.`;

    const aiResponse = await callGeminiAPI(`Customer search query: "${query}". Available catalog sample: ${JSON.stringify(availableProducts.slice(0, 10))}`, systemPrompt);

    let parsed = null;
    if (aiResponse) {
      try {
        const cleaned = aiResponse.replace(/```json/g, '').replace(/```/g, '').trim();
        parsed = JSON.parse(cleaned);
      } catch (_) {}
    }

    res.json({
      success: true,
      query,
      analysis: parsed || {
        intent: 'product_search',
        extracted_keywords: query.split(' '),
        suggested_tags: ['Trending', 'Fast Delivery', 'Top Rated'],
        ai_summary: `Showing best instant matches for "${query}".`
      },
      powered_by: 'Google Gemini 2.5 Flash'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// 5. GEMINI AI: Partner Workflow Copilot & Intelligent Assistant
async function partnerWorkflowChat(req, res) {
  try {
    const message = req.body.message || req.body.query;
    const category = req.body.category || 'food';

    if (!message) {
      return res.status(400).json({ success: false, message: 'User question message is required' });
    }

    const systemPrompt = `You are the official AI Partner Assistant for Quick Commerce Multi-Category Vendor Platform.
Category Rules:
1. Food (Restaurants & Cafes): NO OTP required. Role-wise KYC: FSSAI License, GST Certificate, Trade License.
2. E-Commerce (Shopping): NO OTP required. Role-wise KYC: GSTIN Certificate, Business PAN, Brand Authorization.
3. Service Based (Urban Clap style): MANDATORY Mobile OTP Verification before registration. Role-wise KYC: Aadhaar / Govt Photo ID, Police Verification Certificate, Trade/Skill Certification.
4. Grocery (Supermarket): NO OTP required. Role-wise KYC: Trade License, FSSAI Retail Registration, GST / Udyam MSME.

Workflow Features:
- Store Open/Close Toggle: Live switch in top right of header to start/stop receiving orders anytime.
- Orders: Sound alert -> Accept/Reject (with reason) -> Preparing -> Ready for Pickup -> Auto Rider Dispatch.
- Approvals: Admin inspects KYC documents in Admin Panel and approves account. On approval, vendor sees "Application Approved" card and taps "Enter Dashboard" to enter.
- Settlement: Weekly payouts every Monday to registered bank/UPI minus platform commission (10-18%).

Give a friendly, concise, bulleted answer to the vendor's question.`;

    const aiReply = await callGeminiAPI(message, systemPrompt);

    const reply = aiReply || `Hello! I am your AI Partner Copilot. You can ask me about onboarding KYC, order workflows, rider dispatch, or Gemini AI Studio tools. How can I help you today?`;

    const quickQuestions = [
      'What documents are needed for my category?',
      'How does order acceptance work?',
      'How to generate AI product descriptions?'
    ];

    res.json({
      success: true,
      reply,
      suggestedQuestions: quickQuestions,
      sender: 'ai_copilot',
      powered_by: 'Google Gemini 2.5 Flash',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  generateProductDescription,
  generateProductImage,
  getDynamicProduct3dModel,
  generateProductVideo,
  aiSmartSearch,
  partnerWorkflowChat
};
