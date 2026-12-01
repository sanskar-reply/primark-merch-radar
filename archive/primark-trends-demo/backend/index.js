const express = require('express');
const cors = require('cors');
const { execFile } = require('child_process');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

// CORS configuration
const allowedOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';
app.use(cors({
  origin: allowedOrigin,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

const GEOS = {
  "": "Global",
  "GB": "United Kingdom",
  "US": "United States",
  "DE": "Germany",
  "ES": "Spain"
};

const DEMOGRAPHICS = {
  "all": "All Audiences",
  "genz": "Gen Z (15-25)",
  "millennial": "Millennials (26-40)"
};

// Live/Mock Gemini Social Ingestion Generator
async function runGeminiSocialGenerator(geo, demographic) {
  const apiKey = process.env.GEMINI_API_KEY;
  const geoName = GEOS[geo] || "Global";
  const demoName = DEMOGRAPHICS[demographic] || "All Audiences";

  const getFallbackPosts = () => {
    const geoKey = geo || "";
    const demoKey = demographic || "all";

    if (geoKey === "GB" && demoKey === "genz") {
      return [
        { platform: "SPOTIFY", text: "Spike: 'Indie Sleaze UK festival outfits' hits UK Top 10 Playlist plays", color: "text-emerald-400", url: "https://open.spotify.com/search/indie%20sleaze" },
        { platform: "TIKTOK", text: "Viral style check: #retrotrackjacket video spikes +165% in London/Manchester", color: "text-pink-400", url: "https://www.tiktok.com/tag/retrotrackjacket" },
        { platform: "REDDIT", text: "r/streetwear: 'Sourcing vintage track jackets and safety pins in UK' thread", color: "text-orange-400", url: "https://www.reddit.com/r/streetwear/search/?q=track%20jacket" },
        { platform: "INSTAGRAM", text: "Tag check: #indiesleaze track jacket festival styling at Glastonbury", color: "text-purple-400", url: "https://www.instagram.com/explore/tags/indiesleaze/" },
        { platform: "X", text: "Trend Alert: UK street fashion is getting taken over by Formula 1 paddock style. Retro racing jackets search index up +180% this week. 🏎️💨 #F1Fashion #StreetwearUK", color: "text-white font-bold", url: "https://x.com/search?q=f1%20fashion" }
      ];
    }
    if (geoKey === "US" && demoKey === "genz") {
      return [
        { platform: "PINTEREST", text: "Saves alert: 'Gorpcore trail outdoor outfits' board rising +195%", color: "text-red-400", url: "https://www.pinterest.com/search/pins/?q=gorpcore" },
        { platform: "TIKTOK", text: "Viral: unisex nylon parachute cargo pants styling tutorials (US region)", color: "text-pink-400", url: "https://www.tiktok.com/tag/parachutepants" },
        { platform: "INSTAGRAM", text: "Influencer style: Gorpcore hiking vests & trail boots outdoor post", color: "text-purple-400", url: "https://www.instagram.com/explore/tags/gorpcore/" },
        { platform: "REDDIT", text: "r/gorpcore: 'Best waterproof trail pants for street style?' thread", color: "text-orange-400", url: "https://www.reddit.com/r/gorpcore/" },
        { platform: "X", text: "Tenniscore is absolutely peaking post-Challengers release! Pleated skirts, polo shirts, and white crew socks everywhere. 🎾🍿 #ChallengersMovie #Tenniscore #OOTD", color: "text-white font-bold", url: "https://x.com/search?q=tenniscore" }
      ];
    }
    if (geoKey === "DE") {
      return [
        { platform: "REDDIT", text: "r/berlin: 'Recommended spots for black minimalist techno utility coats?' discussion", color: "text-orange-400", url: "https://www.reddit.com/r/berlinsocialclub/search/?q=berghain%20outfit" },
        { platform: "TIKTOK", text: "Club wear: oversized black trenchcoats & chunky platform boots tutorial", color: "text-pink-400", url: "https://www.tiktok.com/tag/technooutfits" },
        { platform: "INSTAGRAM", text: "Berghain style check: #allblackoutfit cyber techno minimal wear feature", color: "text-purple-400", url: "https://www.instagram.com/explore/tags/allblackoutfit/" },
        { platform: "SPOTIFY", text: "Berlin Berghain Techno playlist enters top daily streams", color: "text-emerald-400", url: "https://open.spotify.com/playlist/37i9dQZF1DX6XTx1R23Ue8" },
        { platform: "X", text: "Rave style meets athletic wear: Berlin club goers are pairing retro 90s football club shirts with cyber utility jackets. 🔥🇩🇪 #BerlinTechno #RetroJersey #BerghainOutfits", color: "text-white font-bold", url: "https://x.com/search?q=techno%20fashion" }
      ];
    }
    if (geoKey === "ES" && demoKey === "millennial") {
      return [
        { platform: "PINTEREST", text: "Saved collection: 'Ibiza summer coastal relaxed linen wear' board", color: "text-red-400", url: "https://www.pinterest.com/search/pins/?q=linen%20fashion" },
        { platform: "SPOTIFY", text: "Chill Beach Sunset official playlist trending up globally", color: "text-emerald-400", url: "https://open.spotify.com/playlist/37i9dQZF1DX35oM5cjxw9q" },
        { platform: "INSTAGRAM", text: "Resort watch: Mens white linen shirts and beige shorts in Costa del Sol post", color: "text-purple-400", url: "https://www.instagram.com/explore/tags/linenclothing/" },
        { platform: "TIKTOK", text: "Ibiza style: relaxed summer linen clothing aesthetics tutorial", color: "text-pink-400", url: "https://www.tiktok.com/tag/linenstyle" },
        { platform: "X", text: "Resort styling meets country club: Riviera knit shirts and tennis club vintage shorts trending for Ibiza summer preps. 🌊🇪🇸 #LinenStyle #IbizaSummer #MenswearES", color: "text-white font-bold", url: "https://x.com/search?q=coastal%20style" }
      ];
    }
    return [
      { platform: "SPOTIFY", text: "Spike: 'Olivia Rodrigo' concert tracker playlist enters top plays", color: "text-emerald-400", url: "https://open.spotify.com/search/olivia%20rodrigo" },
      { platform: "TIKTOK", text: "Hashtag alert: #Blokette aesthetic views rise by +142% clip", color: "text-pink-400", url: "https://www.tiktok.com/tag/blokette" },
      { platform: "REDDIT", text: "r/fashion: 'Looking for a vintage soccer jersey with ribbons' thread", color: "text-orange-400", url: "https://www.reddit.com/r/fashion/search/?q=soccer%20jersey%20ribbons" },
      { platform: "PINTEREST", text: "Saved boards: 'balletcore pleated skirt & sport jersey combo' +210% pin", color: "text-red-400", url: "https://www.pinterest.com/search/pins/?q=blokette" },
      { platform: "X", text: "Pop culture watch: Blokette aesthetic (combining soccer jerseys with ribbons/skirts) goes mainstream globally after world tour concert appearances. ⚽🎀 #Blokette #ConcertStyle #OOTD", color: "text-white font-bold", url: "https://x.com/search?q=blokette" }
    ];
  };

  if (!apiKey || apiKey === 'mock_key_poc_active' || apiKey.includes('your_')) {
    console.log("[GEMINI_SOCIAL] API Key not set. Running mock social generation.");
    return {
      source: `social_aggregate_${geo || "global"}_${demographic}`,
      top_phrases: getFallbackPosts().map(p => p.text),
      posts: getFallbackPosts(),
      is_real_ai: false
    };
  }

  try {
    console.log(`[GEMINI_SOCIAL] Running live social generation via Gemini 2.5 Flash for ${geoName} / ${demoName}...`);
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const promptText = `Generate exactly 5 realistic, diverse, and highly specific social media posts, comments, or playlist updates trending right now in the ${geoName} market among the ${demoName} demographic that represent a new fast-fashion trend aesthetic. 
Incorporate trending terms from pop-culture media (like hit movies/shows, viral sound bites) or sports events (like Formula 1, tennis championships, European football) that are directly influencing streetwear or retail demand.
For each post, output:
1. "platform": One of "X", "TIKTOK", "SPOTIFY", "REDDIT", "PINTEREST", or "INSTAGRAM". (Make sure at least one is "X" showing sports/media trends).
2. "text": The organic post/comment/update text (e.g. including hashtags, slang matching the demographic, or regional references).
3. "color": A Tailwind CSS color class matching the platform: "text-white font-bold" for X, "text-pink-400" for TIKTOK, "text-emerald-400" for SPOTIFY, "text-orange-400" for REDDIT, "text-red-400" for PINTEREST, "text-purple-400" for INSTAGRAM.
4. "url": A grounded, real, specific public post/playlist/pin/thread URL related to the topic.

Return the results as a JSON object containing a "posts" array matching this structure.`;

    const response = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: {
            posts: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  platform: { type: "string" },
                  text: { type: "string" },
                  color: { type: "string" },
                  url: { type: "string" }
                },
                required: ["platform", "text", "color", "url"]
              }
            }
          },
          required: ["posts"]
        }
      }
    });

    const text = response.response.text();
    const result = JSON.parse(text);
    return {
      source: `social_aggregate_live_${geo || "global"}_${demographic}`,
      top_phrases: result.posts.map(p => p.text),
      posts: result.posts,
      is_real_ai: true
    };
  } catch (error) {
    console.error("[GEMINI_SOCIAL] Live social generation error, falling back to mock:", error);
    return {
      source: `social_aggregate_${geo || "global"}_${demographic}`,
      top_phrases: getFallbackPosts().map(p => p.text),
      posts: getFallbackPosts(),
      is_real_ai: false,
      error: error.message
    };
  }
}

// Live/Mock Gemini translation
async function runGeminiTranslator(phrases, geo, demographic) {
  const apiKey = process.env.GEMINI_API_KEY;
  const geoName = GEOS[geo] || "Global";
  const demoName = DEMOGRAPHICS[demographic] || "All Audiences";
  
  const trackJacketSvg = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="w-full h-full"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><path d="M60 40 L140 40 L145 150 L55 150 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M60 40 L20 80 L35 110 L65 70 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M140 40 L180 80 L165 110 L135 70 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M80 40 L75 25 L125 25 L120 40 Z" fill="#18181B" stroke="#009BCB" stroke-width="2"/><path d="M35 55 L22 80 L32 90 L48 65" fill="none" stroke="#009BCB" stroke-width="3"/><path d="M165 55 L178 80 L168 90 L152 65" fill="none" stroke="#009BCB" stroke-width="3"/><line x1="100" y1="40" x2="100" y2="150" stroke="#009BCB" stroke-width="2" stroke-dasharray="2,2"/><rect x="55" y="150" width="90" height="10" rx="2" fill="#009BCB"/></svg>`;
  const cargoPantsSvg = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="w-full h-full"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><rect x="60" y="30" width="80" height="15" rx="3" fill="#18181B" stroke="#52525B" stroke-width="2"/><path d="M60 45 L50 170 L90 170 L100 80 L110 170 L150 170 L140 45 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><rect x="45" y="90" width="18" height="25" rx="2" fill="#18181B" stroke="#009BCB" stroke-width="2"/><rect x="137" y="90" width="18" height="25" rx="2" fill="#18181B" stroke="#009BCB" stroke-width="2"/><line x1="100" y1="45" x2="95" y2="65" stroke="#009BCB" stroke-width="2"/><line x1="100" y1="45" x2="105" y2="65" stroke="#009BCB" stroke-width="2"/></svg>`;
  const trenchCoatSvg = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="w-full h-full"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><path d="M70 30 L130 30 L150 180 L50 180 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M70 30 L35 100 L50 110 L80 60" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M130 30 L165 100 L150 110 L120 60" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M70 30 L100 70 L85 85 L70 30 Z" fill="#18181B" stroke="#009BCB" stroke-width="1.5"/><path d="M130 30 L100 70 L115 85 L130 30 Z" fill="#18181B" stroke="#009BCB" stroke-width="1.5"/><rect x="58" y="100" width="84" height="12" fill="#18181B" stroke="#009BCB" stroke-width="2"/><circle cx="100" cy="106" r="4" fill="#009BCB"/></svg>`;
  const linenShirtSvg = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="w-full h-full"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><path d="M65 35 L135 35 L140 145 L60 145 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M65 35 L35 70 L50 85 L70 60 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M135 35 L165 70 L150 85 L130 60 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M85 35 L75 25 L125 25 L115 35 Z" fill="#18181B" stroke="#009BCB" stroke-width="1.5"/><circle cx="100" cy="60" r="3" fill="#009BCB"/><circle cx="100" cy="85" r="3" fill="#009BCB"/><circle cx="100" cy="110" r="3" fill="#009BCB"/><circle cx="100" cy="135" r="3" fill="#009BCB"/><rect x="75" y="60" width="20" height="22" rx="2" fill="#18181B" stroke="#52525B" stroke-width="1.5"/></svg>`;
  const pleatedSkirtSvg = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="w-full h-full"><rect width="200" height="200" rx="16" fill="#18181B" opacity="0.05"/><rect x="65" y="40" width="70" height="15" rx="3" fill="#18181B" stroke="#52525B" stroke-width="2"/><path d="M65 55 L40 150 L55 150 L72 55 L72 150 L87 150 L95 55 L95 150 L105 150 L105 55 L113 150 L128 150 L128 55 L145 150 L160 150 L135 55 Z" fill="#27272A" stroke="#52525B" stroke-width="2"/><path d="M130 50 C140 50 145 65 140 75" fill="none" stroke="#009BCB" stroke-width="2.5" stroke-linecap="round"/><path d="M130 50 C125 60 120 75 125 80" fill="none" stroke="#009BCB" stroke-width="2" stroke-linecap="round"/></svg>`;

  const systemPrompt = `You are a fast-fashion analyst for Primark in the ${geoName} market. Analyze these trending social phrases popular among the ${demoName} demographic in this region. 
Extract the core fashion aesthetic and return:
1. "aesthetic": A specific retail design concept (e.g. "Indie Sleaze Retro Sportswear", "Techno Club Minimalist").
2. "search_keyword": A SINGLE, BROAD, standard fashion product keyword with high search volume (e.g., "track jacket", "trench coat", "cargo pants", "linen shirt", "fleece vest") that can be successfully verified on Google Trends. Do NOT output long, specific, or niche phrases here, otherwise Google Trends will return zero search volume.
3. "product_title": A commercial product silhouette name (e.g. "Vintage Colorblock Track Jacket", "Oversized Utility Cargo Pants").
4. "product_svg": A clean, self-contained SVG string (with viewBox="0 0 200 200", xmlns="http://www.w3.org/2000/svg", and clean styled vector paths/rectangles/circles) representing a high-fidelity minimalist flat-sketch design mockup of the fashion garment (like a track jacket, pleated skirt, cargo pants, linen shirt, or trench coat) using colors that match the aesthetic. The SVG must be standalone, contain no markdown formatting or extra text, and be fully valid XML. Use #009BCB (Primark corporate teal) for primary design lines or accents.`;

  // Get fallback values if no API key is set
  const getFallbackResult = () => {
    const geoKey = geo || "";
    const demoKey = demographic || "all";
    
    if (geoKey === "GB" && demoKey === "genz") {
      return { aesthetic: "Indie Sleaze Retro", search_keyword: "track jacket", product_title: "Vintage Colorblock Track Jacket", product_svg: trackJacketSvg };
    }
    if (geoKey === "US" && demoKey === "genz") {
      return { aesthetic: "Gorpcore Outdoor", search_keyword: "cargo pants", product_title: "Unisex Nylon Parachute Cargo Pants", product_svg: cargoPantsSvg };
    }
    if (geoKey === "DE") {
      return { aesthetic: "Techno Minimalist", search_keyword: "trench coat", product_title: "Oversized Black Utility Trench Coat", product_svg: trenchCoatSvg };
    }
    if (geoKey === "ES" && demoKey === "millennial") {
      return { aesthetic: "Linen Riviera Casual", search_keyword: "linen shirt", product_title: "Relaxed Fit Linen Button Down Shirt", product_svg: linenShirtSvg };
    }
    return { aesthetic: "Blokette Sporty", search_keyword: "pleated skirt", product_title: "Balletcore Pleated Sporty Skirt", product_svg: pleatedSkirtSvg };
  };

  // If mock key or empty, return fallback mockup data
  if (!apiKey || apiKey === 'mock_key_poc_active' || apiKey.includes('your_')) {
    console.log("[GEMINI] API Key not set. Running mock translator.");
    const fallback = getFallbackResult();
    return {
      system_prompt: systemPrompt,
      aesthetic: fallback.aesthetic,
      search_keyword: fallback.search_keyword,
      product_title: fallback.product_title,
      product_svg: fallback.product_svg,
      is_real_ai: false
    };
  }

  try {
    console.log(`[GEMINI] Running live translation via Gemini 2.5 Flash for ${geoName} / ${demoName}...`);
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const promptText = `Trending social phrases to analyze:\n${phrases.map(p => `- ${p}`).join('\n')}`;

    const response = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "object",
          properties: {
            aesthetic: { type: "string" },
            search_keyword: { type: "string" },
            product_title: { type: "string" },
            product_svg: { type: "string" }
          },
          required: ["aesthetic", "search_keyword", "product_title", "product_svg"]
        }
      },
      systemInstruction: systemPrompt
    });

    const text = response.response.text();
    const result = JSON.parse(text);

    return {
      system_prompt: systemPrompt,
      aesthetic: result.aesthetic || getFallbackResult().aesthetic,
      search_keyword: result.search_keyword || getFallbackResult().search_keyword,
      product_title: result.product_title || getFallbackResult().product_title,
      product_svg: result.product_svg || getFallbackResult().product_svg,
      is_real_ai: true
    };
  } catch (error) {
    console.error("[GEMINI] Live translation error, falling back to mock:", error);
    const fallback = getFallbackResult();
    return {
      system_prompt: systemPrompt,
      aesthetic: fallback.aesthetic,
      search_keyword: fallback.search_keyword,
      product_title: fallback.product_title,
      product_svg: fallback.product_svg,
      is_real_ai: false,
      error: error.message
    };
  }
}

// Python subprocess trends fetching
function fetchGoogleTrendsPython(keyword, geo, timeframe) {
  return new Promise((resolve) => {
    const scriptPath = path.join(__dirname, 'trends.py');
    const geoCode = geo || "";
    const tf = timeframe || "now 7-d";
    console.log(`[TRENDS] Executing Python script trends.py for keyword: "${keyword}" (Geo: "${geoCode || 'Global'}", Timeframe: "${tf}")`);
    
    execFile('python3', [scriptPath, keyword, geoCode, tf], (error, stdout, stderr) => {
      if (error) {
        console.error("[TRENDS] Python Exec Error:", error, "stderr:", stderr);
        // Resilient fallback values
        let targetLen = 7;
        if (tf === 'now 1-d') targetLen = 24;
        else if (tf === 'today 1-m') targetLen = 30;
        else if (tf === 'today 12-m') targetLen = 12;

        const mockDataPoints = Array.from({ length: targetLen }, (_, idx) => {
          return Math.round(15 + (idx / (targetLen - 1)) * 60 + Math.random() * 15);
        });

        resolve({
          keyword: keyword,
          past_7_days_hit_count: 845000,
          trajectory: "Up 315%",
          data_points: mockDataPoints,
          is_real_data: false,
          fallback_reason: `Python exec failed: ${error.message}`
        });
        return;
      }
      
      try {
        const result = JSON.parse(stdout.trim());
        resolve(result);
      } catch (parseError) {
        console.error("[TRENDS] JSON Parse Error on Python output:", parseError, "stdout:", stdout);
        let targetLen = 7;
        if (tf === 'now 1-d') targetLen = 24;
        else if (tf === 'today 1-m') targetLen = 30;
        else if (tf === 'today 12-m') targetLen = 12;

        const mockDataPoints = Array.from({ length: targetLen }, (_, idx) => {
          return Math.round(15 + (idx / (targetLen - 1)) * 60 + Math.random() * 15);
        });

        resolve({
          keyword: keyword,
          past_7_days_hit_count: 845000,
          trajectory: "Up 315%",
          data_points: mockDataPoints,
          is_real_data: false,
          fallback_reason: "JSON parsing error on script output"
        });
      }
    });
  });
}

// Dynamic vendor action plan helper using productTitle
function getVendorActionPlan(aesthetic, searchKeyword, productTitle) {
  const slug = aesthetic.toUpperCase().substring(0, 4).replace(/[^A-Z]/g, "TRND");
  const currentYear = new Date().getFullYear();
  const name = productTitle || `${aesthetic} Style Commercial Collection Set`;
  
  return {
    action: "Primark Vendor Action: Open Market",
    status: "Ready to Generate Tech Pack",
    tech_pack: {
      sku: `PK-${slug}-${currentYear}-09`,
      name: name,
      designer_notes: `Retail aesthetic blueprint translated from dynamic social streams: "${productTitle || searchKeyword}". Designed for immediate open procurement bidding to meet validated seasonal search spikes.`,
      materials: [
        "100% Recycled Polyester (180 GSM) for primary panels",
        "Polyester-Cotton blend knit trims (200 GSM)",
        "Satin ribbon embellishments"
      ],
      colorways: ["Slate Black / Core Charcoal", "Cobalt Blue / Pearl White"],
      specifications: [
        { part: "Main Silhouette", description: `Unisex oversized comfort block tailored for ${aesthetic} aesthetics` },
        { part: "Panel stitching", description: "Reinforced overlock double seams for structural integrity" },
        { part: "Embellishment", description: "Adjustable side ties or ribbon threading per design directive" }
      ],
      manufacturing_lead_time: "14 Days",
      target_cost_usd: 4.85,
      suggested_retail_gbp: 18.00
    }
  };
}

// Main pipeline route
app.get('/api/trend-pipeline', async (req, res) => {
  try {
    const geo = req.query.geo || "";
    const demographic = req.query.demographic || "all";
    const timeframe = req.query.timeframe || "now 7-d";
    
    console.log(`[PIPELINE] Initializing Trend-to-Shelf pipeline run for geo: "${geo || 'Global'}", demographic: "${demographic}", timeframe: "${timeframe}"...`);
    
    // 1. Social listening ingestion
    const socialData = await runGeminiSocialGenerator(geo, demographic);
    
    // 2. AI Translation
    const geminiData = await runGeminiTranslator(socialData.top_phrases, geo, demographic);
    
    // 3. Demand Verification
    const trendsData = await fetchGoogleTrendsPython(geminiData.search_keyword, geo, timeframe);
    
    // 4. Action Plan
    const actionPlan = getVendorActionPlan(geminiData.aesthetic, geminiData.search_keyword, geminiData.product_title);

    res.json({
      timestamp: new Date().toISOString(),
      pipeline_status: "success",
      social_ingestion: socialData,
      gemini_processing: geminiData,
      google_trends_validation: trendsData,
      vendor_action: actionPlan
    });
  } catch (error) {
    console.error("Pipeline Error:", error);
    res.status(500).json({
      pipeline_status: "error",
      error: "Internal Pipeline Failure",
      details: error.message
    });
  }
});

// Health check endpoint (vital for GCP Cloud Run)
app.get('/healthz', (req, res) => {
  res.status(200).send('OK');
});

app.listen(PORT, () => {
  console.log(`[Primark Trends Backend] Running on port ${PORT}`);
  console.log(`[Primark Trends Backend] Allowed CORS Origin: ${allowedOrigin}`);
});
