"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  Loader2,
  Activity,
  Cpu,
  TrendingUp,
  FileText,
  CheckCircle,
  AlertCircle,
  X,
  ExternalLink,
  Layers,
  Globe,
  RefreshCw,
  FileDown,
  Scissors,
  Database,
  Sparkles,
  Image
} from "lucide-react";

const TIMEFRAME_SHORT_LABELS: Record<string, string> = {
  "now 1-d": "24 Hours",
  "now 7-d": "7 Days",
  "today 1-m": "30 Days",
  "today 12-m": "12 Months"
};

const TIMEFRAME_START_LABELS: Record<string, string> = {
  "now 1-d": "24 Hours Ago",
  "now 7-d": "7 Days Ago",
  "today 1-m": "30 Days Ago",
  "today 12-m": "12 Months Ago"
};

// Mock client-side rolling social logs for visual effect
const MOCK_SOCIAL_FEEDS = [
  {
    id: 1,
    time: "11:28:10",
    platform: "SPOTIFY",
    text: "Spike: 'Olivia Rodrigo' concert tracker playlist enters top plays",
    color: "text-emerald-400",
    url: "https://open.spotify.com/playlist/37i9dQZF1DX4s9hSl3oZEV"
  },
  {
    id: 2,
    time: "11:28:15",
    platform: "TIKTOK",
    text: "Hashtag alert: #Blokette aesthetic views rise by +142% clip",
    color: "text-pink-400",
    url: "https://www.tiktok.com/@coquettefashion/video/7212039182390192384"
  },
  {
    id: 3,
    time: "11:28:22",
    platform: "REDDIT",
    text: "r/fashion: 'Looking for a vintage soccer jersey with ribbons' thread",
    color: "text-orange-400",
    url: "https://www.reddit.com/r/fashion/comments/15v2y1z/blokette_trend_soccer_jersey_ribbons/"
  },
  {
    id: 4,
    time: "11:28:30",
    platform: "PINTEREST",
    text: "Saved boards: 'balletcore pleated skirt & sport jersey combo' +210% pin",
    color: "text-red-400",
    url: "https://www.pinterest.com/pin/844425011382901928/"
  },
  {
    id: 5,
    time: "11:28:35",
    platform: "X",
    text: "Pop culture watch: Blokette aesthetic (combining soccer jerseys with ribbons/skirts) goes mainstream globally after world tour concert appearances. ⚽🎀 #Blokette #ConcertStyle #OOTD",
    color: "text-white font-bold",
    url: "https://x.com/PopBase/status/179219381029102918"
  }
];

export default function Dashboard() {
  const [pipelineState, setPipelineState] = useState<
    "idle" | "fetching" | "social" | "gemini" | "trends" | "action" | "completed" | "error"
  >("idle");

  const [pipelineData, setPipelineData] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [showTechPack, setShowTechPack] = useState(false);
  const [activeTab, setActiveTab] = useState<"spec" | "materials" | "sizing">("spec");

  // Custom Targeting Dimensions
  const [selectedGeo, setSelectedGeo] = useState<string>("");
  const [selectedDemographic, setSelectedDemographic] = useState<string>("all");
  const [selectedTimeframe, setSelectedTimeframe] = useState<string>("now 7-d");

  // Terminal logging
  const [logs, setLogs] = useState<string[]>([]);
  const terminalRef = useRef<HTMLDivElement>(null);

  // Theme & Logo custom upload states
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [logoUrl, setLogoUrl] = useState<string>("/go_reply.png");
  const [showLogoSettings, setShowLogoSettings] = useState(false);

  // Interactive Seaborn chart states
  const [seabornStyle, setSeabornStyle] = useState<"line" | "hist" | "scatter">("line");
  const [hoveredPointIdx, setHoveredPointIdx] = useState<number | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.style.setProperty("--background", "#f4f4f5");
      root.style.setProperty("--foreground", "#18181b");
    } else {
      root.style.setProperty("--background", "#09090b");
      root.style.setProperty("--foreground", "#f4f4f5");
    }
  }, [theme]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setLogoUrl(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLogoLink = (url: string) => {
    if (url) {
      setLogoUrl(url);
    }
  };

  // Helper color logic for social listening platform badges
  const getFeedColor = (platform: string, currentTheme: "light" | "dark") => {
    if (platform === "SPOTIFY") return "text-emerald-500 font-semibold";
    if (platform === "TIKTOK") return "text-pink-500 font-semibold";
    if (platform === "REDDIT") return "text-orange-500 font-semibold";
    if (platform === "PINTEREST") return "text-red-500 font-semibold";
    if (platform === "INSTAGRAM") return "text-purple-500 font-semibold";
    if (platform === "X") return currentTheme === "light" ? "text-zinc-800 font-extrabold" : "text-zinc-200 font-extrabold";
    return currentTheme === "light" ? "text-zinc-700" : "text-zinc-300";
  };

  // Helper component to render Reply Go logo
  const Logo = () => {
    const [imgError, setImgError] = useState(false);

    if (imgError || !logoUrl) {
      return (
        <svg className="h-5 w-auto" viewBox="0 0 100 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="16" cy="6" r="1.8" fill="#5B86C4" />
          <path d="M7 13.5C11 13.8 13.5 13 15 9.5" stroke="#5B86C4" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 9.5C15.5 12 16.5 15.5 17.5 18.5" stroke="#5B86C4" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M11 12C9.5 13 8 14 6.5 13.5" stroke="#5B86C4" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="28" y="13.5" fill={theme === "light" ? "#103F4A" : "#86C5D4"} fontSize="11" fontWeight="900" fontFamily="system-ui, -apple-system, sans-serif" letterSpacing="0.2">REPLY</text>
          <text x="28" y="21.5" fill="#5B86C4" fontSize="6.5" fontWeight="800" fontFamily="system-ui, -apple-system, sans-serif" letterSpacing="0.5">GO</text>
        </svg>
      );
    }

    return (
      <img
        src={logoUrl}
        alt="Reply Go Logo"
        className="h-5 w-auto object-contain max-w-[120px]"
        onError={() => setImgError(true)}
      />
    );
  };

  useEffect(() => {
    if (terminalRef.current && logs.length > 0) {
      terminalRef.current.scrollTo({
        top: terminalRef.current.scrollHeight,
        behavior: "smooth"
      });
    }
  }, [logs]);

  // Dynamic social listening feeds helper based on selection
  const getDynamicSocialFeeds = (geo: string, demographic: string) => {
    if (geo === "GB" && demographic === "genz") {
      return [
        { id: 1, platform: "SPOTIFY", text: "Spike: 'Indie Sleaze UK festival outfits' hits UK Top 10 Playlist plays", color: "text-emerald-400", url: "https://open.spotify.com/playlist/37i9dQZF1DX4s9hSl3oZEV" },
        { id: 2, platform: "TIKTOK", text: "Viral style check: #retrotrackjacket video spikes +165% in London/Manchester", color: "text-pink-400", url: "https://www.tiktok.com/@clararondo/video/7295846101901315361" },
        { id: 3, platform: "REDDIT", text: "r/streetwear: 'Sourcing vintage track jackets and safety pins in UK' thread", color: "text-orange-400", url: "https://www.reddit.com/r/streetwear/comments/17q35y1/some_indie_sleaze_inspo/" },
        { id: 4, platform: "X", text: "Trend Alert: UK street fashion is getting taken over by Formula 1 paddock style. Retro racing jackets search index up +180% this week. 🏎️💨 #F1Fashion #StreetwearUK", color: "text-white font-bold", url: "https://x.com/Formula1/status/1765329810192381928" }
      ];
    }
    if (geo === "US" && demographic === "genz") {
      return [
        { id: 1, platform: "PINTEREST", text: "Saves alert: 'Gorpcore trail outdoor outfits' board rising +195%", color: "text-red-400", url: "https://www.pinterest.com/pin/1013759902635951817/" },
        { id: 2, platform: "TIKTOK", text: "Viral: unisex nylon parachute cargo pants styling tutorials (US region)", color: "text-pink-400", url: "https://www.tiktok.com/@parachutepantsguru/video/7311029183792019482" },
        { id: 3, platform: "INSTAGRAM", text: "Influencer style: Gorpcore hiking vests & trail boots outdoor post", color: "text-purple-400", url: "https://www.instagram.com/p/C6_o9n1sz5A/" },
        { id: 4, platform: "X", text: "Tenniscore is absolutely peaking post-Challengers release! Pleated skirts, polo shirts, and white crew socks everywhere. 🎾🍿 #ChallengersMovie #Tenniscore #OOTD", color: "text-white font-bold", url: "https://x.com/Zendaya/status/1785938102919381029" }
      ];
    }
    if (geo === "DE") {
      return [
        { id: 1, platform: "REDDIT", text: "r/berlin: 'Recommended spots for black minimalist techno utility coats?' discussion", color: "text-orange-400", url: "https://www.reddit.com/r/berlinsocialclub/comments/16u72c9/berghain_dress_code/" },
        { id: 2, platform: "TIKTOK", text: "Club wear: oversized black trenchcoats & chunky platform boots tutorial", color: "text-pink-400", url: "https://www.tiktok.com/@berlinfashionweek/video/7328910291839102938" },
        { id: 3, platform: "INSTAGRAM", text: "Berghain style check: #allblackoutfit cyber techno minimal wear feature", color: "text-purple-400", url: "https://www.instagram.com/p/CzX-918syY2/" },
        { id: 4, platform: "X", text: "Rave style meets athletic wear: Berlin club goers are pairing retro 90s football club shirts with cyber utility jackets. 🔥🇩🇪 #BerlinTechno #RetroJersey #BerghainOutfits", color: "text-white font-bold", url: "https://x.com/berlinfashion/status/1779219381029192384" }
      ];
    }
    if (geo === "ES" && demographic === "millennial") {
      return [
        { id: 1, platform: "PINTEREST", text: "Saved collection: 'Ibiza summer coastal relaxed linen wear' board", color: "text-red-400", url: "https://www.pinterest.com/pin/612208155598192837/" },
        { id: 2, platform: "SPOTIFY", text: "Chill Beach Sunset official playlist trending up globally", color: "text-emerald-400", url: "https://open.spotify.com/playlist/37i9dQZF1DX35oM5cjxw9q" },
        { id: 3, platform: "INSTAGRAM", text: "Resort watch: Mens white linen shirts and beige shorts in Costa del Sol post", color: "text-purple-400", url: "https://www.instagram.com/p/C7Xo28yMoP4/" },
        { id: 4, platform: "X", text: "Resort styling meets country club: Riviera knit shirts and tennis club vintage shorts trending for Ibiza summer preps. 🌊🇪🇸 #LinenStyle #IbizaSummer #MenswearES", color: "text-white font-bold", url: "https://x.com/ibizasunset/status/178391029183910293" }
      ];
    }
    return [
      { id: 1, platform: "SPOTIFY", text: "Spike: 'Olivia Rodrigo' concert tracker playlist enters top plays", color: "text-emerald-400", url: "https://open.spotify.com/playlist/37i9dQZF1DX4s9hSl3oZEV" },
      { id: 2, platform: "TIKTOK", text: "Hashtag alert: #Blokette aesthetic views rise by +142% clip", color: "text-pink-400", url: "https://www.tiktok.com/@coquettefashion/video/7212039182390192384" },
      { id: 3, platform: "REDDIT", text: "r/fashion: 'Looking for a vintage soccer jersey with ribbons' thread", color: "text-orange-400", url: "https://www.reddit.com/r/fashion/comments/15v2y1z/blokette_trend_soccer_jersey_ribbons/" },
      { id: 4, platform: "X", text: "Pop culture watch: Blokette aesthetic (combining soccer jerseys with ribbons/skirts) goes mainstream globally after world tour concert appearances. ⚽🎀 #Blokette #ConcertStyle #OOTD", color: "text-white font-bold", url: "https://x.com/PopBase/status/179219381029102918" }
    ];
  };

  // Helper to compute SVG sparkline path dynamically
  const getSparklinePaths = (dataPoints: number[]) => {
    if (!dataPoints || dataPoints.length === 0) {
      return { linePath: "M 0 18 L 100 18", areaPath: "M 0 18 L 100 18 L 100 20 L 0 20 Z", lastY: 18 };
    }
    const maxVal = Math.max(...dataPoints, 1);
    const normalized = dataPoints.map(p => (p / maxVal) * 100);
    const points = normalized.map((val, idx) => {
      const x = (idx / (normalized.length - 1)) * 100;
      const y = 19 - (val / 100) * 18; // Map to y-scale of 1-19
      return { x, y };
    });
    const linePath = points.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const areaPath = `${linePath} L 100 20 L 0 20 Z`;
    const lastY = points[points.length - 1].y;
    return { linePath, areaPath, lastY };
  };

  // Run the pipeline
  const runPipeline = async () => {
    try {
      setPipelineState("fetching");
      const geoLabel = selectedGeo ? (selectedGeo === "GB" ? "United Kingdom" : selectedGeo === "US" ? "United States" : selectedGeo === "DE" ? "Germany" : "Spain") : "Global";
      const demoLabel = selectedDemographic === "all" ? "All Audiences" : selectedDemographic === "genz" ? "Gen Z (15-25)" : "Millennials (26-40)";

      setLogs([
        `[SYSTEM] Initializing Trend-to-Shelf intelligence radar for [Target: ${geoLabel} / ${demoLabel}]...`,
        "[SYSTEM] Contacting GCP Express microservice..."
      ]);
      setPipelineData(null);
      setErrorMessage("");

      // Fetch from Express backend with custom geo, demographic, and timeframe targeting
      const response = await fetch(`/api/trend-pipeline?delay=0&geo=${selectedGeo}&demographic=${selectedDemographic}&timeframe=${selectedTimeframe}`);
      if (!response.ok) {
        throw new Error(`Server returned status code ${response.status}`);
      }

      const data = await response.json();
      setPipelineData(data);

      // Stage 1: Social Listening Ingestion
      setPipelineState("social");
      setLogs(prev => [
        ...prev,
        "[SUCCESS] Connected to backend container successfully.",
        "[SOCIAL] Fetching raw trending text streams from Twitter/Reddit/Spotify aggregators...",
        `[SOCIAL] Source node identified: ${data.social_ingestion.source}`
      ]);

      for (const phrase of data.social_ingestion.top_phrases) {
        await new Promise(r => setTimeout(r, 450));
        setLogs(prev => [...prev, `[SOCIAL_PARSE] Extracted phrase: "${phrase}"`]);
      }

      await new Promise(r => setTimeout(r, 600));

      // Stage 2: Gemini AI Processing
      setPipelineState("gemini");
      setLogs(prev => [
        ...prev,
        "[GEMINI] Booting Google Gemini 2.5 Flash model instance...",
        `[GEMINI] Injection Prompt loaded: "${data.gemini_processing.system_prompt}"`,
        "[GEMINI] Translating raw pop-culture noise into design attributes..."
      ]);

      await new Promise(r => setTimeout(r, 1200));
      setLogs(prev => [
        ...prev,
        `[GEMINI] Identified Aesthetic: "${data.gemini_processing.aesthetic}"`,
        `[GEMINI] Extracted Target Keyword: "${data.gemini_processing.search_keyword}"`
      ]);

      await new Promise(r => setTimeout(r, 600));

      // Stage 3: Google Trends Validation
      setPipelineState("trends");
      setLogs(prev => [
        ...prev,
        "[TRENDS] Querying Google Trends index validation database...",
        `[TRENDS] Auditing keyword: "${data.google_trends_validation.keyword}"`,
        `[TRENDS] Hit Count (${TIMEFRAME_SHORT_LABELS[selectedTimeframe]}): ${data.google_trends_validation.past_7_days_hit_count.toLocaleString()} searches`,
        `[TRENDS] Trajectory: ${data.google_trends_validation.trajectory}`
      ]);

      await new Promise(r => setTimeout(r, 1200));

      // Stage 4: Primark Action Plan
      setPipelineState("action");
      setLogs(prev => [
        ...prev,
        `[ACTION] Formulating design directive...`,
        `[ACTION] Directive state: ${data.vendor_action.action}`,
        `[ACTION] Spec status: ${data.vendor_action.status}`,
        "[SYSTEM] Trend-to-shelf intelligence pipeline successfully executed."
      ]);

      await new Promise(r => setTimeout(r, 600));
      setPipelineState("completed");

    } catch (err: any) {
      console.error(err);
      setPipelineState("error");
      setErrorMessage(
        err.message ||
        "Failed to connect to backend server. Verify your connection or environment setup."
      );
      setLogs(prev => [
        ...prev,
        `[ERROR] Connection failed: ${err.message}`,
        "[ERROR] Troubleshooting step: Verify Express server container is running."
      ]);
    }
  };

  // Helper values to display loading state
  const isIdle = pipelineState === "idle";
  const isFetching = pipelineState === "fetching";
  const isRunning = ["fetching", "social", "gemini", "trends", "action"].includes(pipelineState);
  const isSuccess = pipelineState === "completed";
  const isError = pipelineState === "error";

  return (
    <div className={`flex-1 flex flex-col font-sans selection:bg-[#009BCB] selection:text-white relative overflow-hidden transition-colors duration-300 ${theme === "light" ? "bg-zinc-50 text-zinc-800" : "bg-zinc-950 text-zinc-50"
      }`}>

      {/* Dynamic Background Glows */}
      <div className={`absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full blur-[150px] pointer-events-none transition-colors duration-300 ${theme === "light" ? "bg-[#009BCB]/5" : "bg-[#009BCB]/15"
        }`} />
      <div className={`absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full blur-[150px] pointer-events-none transition-colors duration-300 ${theme === "light" ? "bg-violet-500/5" : "bg-violet-500/10"
        }`} />

      {/* Main Container */}
      <main className="max-w-7xl mx-auto w-full px-4 py-8 flex flex-col gap-6 relative z-10">

        {/* Top branding row */}
        <div className="flex justify-between items-center px-1 flex-wrap gap-4">
          <div className="flex items-center gap-2 select-none">
            {/* Google Gemini Logo */}
            <img 
              src="/gemini.png" 
              alt="Gemini Logo" 
              className="h-4 w-auto object-contain block"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                const next = e.currentTarget.nextElementSibling;
                if (next) next.classList.remove("hidden");
              }}
            />
            <svg className="h-4 w-4 hidden" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C12 7.5 7.5 12 2 12C7.5 12 12 16.5 12 22C12 16.5 16.5 12 22 12C16.5 12 12 7.5 12 2Z" fill="url(#geminiGradHeader)" />
              <defs>
                <linearGradient id="geminiGradHeader" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#9AB5FF" />
                  <stop offset="0.5" stopColor="#FF8BFF" />
                  <stop offset="1" stopColor="#FFC837" />
                </linearGradient>
              </defs>
            </svg>
            <span className={`text-[9px] font-mono font-bold uppercase tracking-wider transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"
              }`}>
              PoC Live Intelligence Radar
            </span>
          </div>

          <div className="flex items-center gap-4 select-none">
            {/* Theme Switcher Button */}
            <button
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-all duration-300 cursor-pointer shadow-sm hover:scale-105 ${theme === "light"
                ? "bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                : "bg-zinc-900 border-zinc-850 text-zinc-300 hover:bg-zinc-800"
                }`}
              title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
            >
              {theme === "light" ? (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                </svg>
              ) : (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m12.728 12.728l.707-.707M12 8a4 4 0 100 8 4 4 0 000-8z" />
                </svg>
              )}
            </button>

            {/* Logo Settings Trigger & Display */}
            <div className="relative">
              <div className="flex items-center gap-2">
                <span className={`text-[9px] font-mono tracking-wider font-bold uppercase transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"
                  }`}>Demo by</span>
                <div
                  onClick={() => setShowLogoSettings(!showLogoSettings)}
                  className={`border rounded-lg px-2.5 h-8 flex items-center cursor-pointer transition-all duration-300 hover:border-[#009BCB] ${theme === "light" ? "bg-white border-zinc-200" : "bg-zinc-900 border-zinc-850"
                    }`}
                  title="Click to customize logo"
                >
                  <Logo />
                </div>
                {/* Google Cloud Hexagon Logo */}
                <div className={`border rounded-lg px-2.5 h-8 flex items-center gap-1.5 transition-all duration-300 ${theme === "light" ? "bg-white border-zinc-200" : "bg-zinc-900 border-zinc-850"
                  }`}>
                  <img 
                    src="/google_cloud_logo.png" 
                    alt="Google Cloud Logo" 
                    className="h-5 w-auto object-contain block"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const next = e.currentTarget.nextElementSibling;
                      if (next) next.classList.remove("hidden");
                    }}
                  />
                  <svg className="h-5 w-auto hidden" viewBox="0 0 200 173" fill="none">
                    <polygon points="100,0 200,58 200,173 100,115" fill="#3B78E7" />
                    <polygon points="0,58 100,115 100,173 0,115" fill="#508AE6" />
                    <polygon points="0,58 100,0 100,115" fill="#7CA7E8" />
                  </svg>
                  <span className={`text-[9px] font-mono font-bold uppercase tracking-wider transition-colors duration-300 ${theme === "light" ? "text-zinc-500" : "text-zinc-450"
                    }`}>GCP</span>
                </div>
              </div>

              {/* Logo Settings Dropdown Panel */}
              {showLogoSettings && (
                <div className={`absolute right-0 mt-2 w-72 rounded-xl border p-4 shadow-xl z-50 transition-all duration-300 ${theme === "light"
                  ? "bg-white border-zinc-200 text-zinc-800"
                  : "bg-zinc-900 border-zinc-800 text-zinc-100"
                  }`}>
                  <div className={`flex justify-between items-center mb-3 border-b pb-2 ${theme === "light" ? "border-zinc-150" : "border-zinc-800"
                    }`}>
                    <h4 className="text-xs font-bold uppercase tracking-wider font-mono">Customize Demo Logo</h4>
                    <button
                      onClick={() => setShowLogoSettings(false)}
                      className={`cursor-pointer ${theme === "light" ? "text-zinc-400 hover:text-zinc-650" : "text-zinc-500 hover:text-zinc-200"
                        }`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-col gap-3 text-xs">
                    {/* URL Input */}
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Logo Image URL</label>
                      <input
                        type="text"
                        placeholder="Paste image link (https://...)"
                        defaultValue={logoUrl.startsWith("data:") ? "" : logoUrl}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          if (val) {
                            handleLogoLink(val);
                          } else {
                            setLogoUrl("/go_reply.png");
                          }
                        }}
                        className={`border rounded px-2 py-1 text-xs focus:outline-none focus:border-[#009BCB] ${theme === "light"
                          ? "bg-zinc-50 border-zinc-200 text-zinc-800"
                          : "bg-zinc-950 border-zinc-850 text-zinc-100"
                          }`}
                      />
                    </div>

                    {/* Local File Upload */}
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Upload local file</label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className={`file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-[#009BCB]/15 file:text-[#009BCB] hover:file:bg-[#009BCB]/25 border rounded p-1 text-xs cursor-pointer focus:outline-none ${theme === "light"
                          ? "bg-zinc-50 border-zinc-200 text-zinc-650"
                          : "bg-zinc-950 border-zinc-850 text-zinc-400"
                          }`}
                      />
                    </div>

                    {/* Reset Button */}
                    <button
                      onClick={() => {
                        setLogoUrl("/go_reply.png");
                        setShowLogoSettings(false);
                      }}
                      className={`mt-1 w-full font-semibold py-1.5 rounded text-xs transition-colors cursor-pointer ${theme === "light"
                        ? "bg-zinc-100 hover:bg-zinc-200 text-zinc-600"
                        : "bg-zinc-800 hover:bg-zinc-750 text-zinc-300"
                        }`}
                    >
                      Reset to Default
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Header Block */}
        <header className={`flex flex-col md:flex-row md:items-center md:justify-between border rounded-2xl p-6 gap-6 shadow-sm transition-colors duration-300 ${theme === "light"
          ? "border-zinc-200 bg-white/80 backdrop-blur-md text-zinc-800"
          : "border-zinc-850 bg-zinc-900/80 backdrop-blur-md text-zinc-100"
          }`}>
          <div className="flex items-center gap-4">
            <div className="relative">
              <span className="flex h-4 w-4 relative">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${isRunning ? "bg-[#009BCB]" : isSuccess ? "bg-emerald-500" : "bg-zinc-400"}`} />
                <span className={`relative inline-flex rounded-full h-4 w-4 ${isRunning ? "bg-[#009BCB]" : isSuccess ? "bg-emerald-500" : "bg-zinc-400"}`} />
              </span>
            </div>
            <div>
              <h1 className={`text-base font-bold tracking-tight flex flex-wrap items-center gap-2 transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-100"
                }`}>
                <span className="font-sans font-extrabold tracking-widest text-[#009BCB] text-lg bg-gradient-to-r from-[#009BCB] to-sky-500 bg-clip-text text-transparent">PRIMARK</span>
                <span className={`font-light transition-colors duration-300 ${theme === "light" ? "text-zinc-300" : "text-zinc-700"}`}>|</span>
                <span className={`text-xs font-bold tracking-wider uppercase transition-colors duration-300 ${theme === "light" ? "text-zinc-700" : "text-zinc-300"}`}>Trend-to-Shelf Radar</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-colors duration-300 ${isRunning
                  ? "bg-[#009BCB]/10 text-[#009BCB] border-[#009BCB]/25 animate-pulse"
                  : isSuccess
                    ? theme === "light"
                      ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                      : "bg-emerald-950/30 text-emerald-400 border-emerald-800/60"
                    : theme === "light"
                      ? "bg-zinc-100 text-zinc-500 border-zinc-200"
                      : "bg-zinc-800/40 text-zinc-400 border-zinc-700"
                  }`}>
                  {isRunning ? "Pipeline Active" : isSuccess ? "Analysis Ready" : "System Standby"}
                </span>
              </h1>
            </div>
          </div>

          {/* Streamlined Google Trends status */}
          <div className={`hidden lg:flex items-center gap-3 border-l pl-6 transition-colors duration-300 ${theme === "light" ? "border-zinc-200" : "border-zinc-850"
            }`}>
            <svg className="h-8 w-auto" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M6 38H42" stroke={theme === "light" ? "#E4E4E7" : "#27272A"} strokeWidth="4" strokeLinecap="round" />
              <path d="M12 32L22 18L30 26L40 10" stroke="#4285F4" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="12" cy="32" r="3.5" fill="#EA4335" />
              <circle cx="22" cy="18" r="3.5" fill="#FBBC05" />
              <circle cx="30" cy="26" r="3.5" fill="#34A853" />
              <circle cx="40" cy="10" r="4.5" fill="#4285F4" />
            </svg>
            <div className="flex items-center gap-2">
              <span className="font-mono text-emerald-500 font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5">
                Active
                <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block animate-pulse" />
              </span>
            </div>
          </div>

          {/* Dimension Selectors */}
          <div className={`flex flex-col lg:flex-row items-stretch lg:items-center gap-4 p-3 rounded-xl border shadow-sm transition-colors duration-300 ${theme === "light"
            ? "bg-zinc-100/60 border-zinc-200"
            : "bg-zinc-800/40 border-zinc-850"
            }`}>
            <div className="flex flex-col gap-1">
              <span className={`text-[9px] uppercase tracking-wider font-mono font-bold transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Target Region</span>
              <select
                value={selectedGeo}
                onChange={(e) => {
                  setSelectedGeo(e.target.value);
                  setPipelineState("idle");
                  setPipelineData(null);
                  setLogs([]);
                }}
                disabled={isRunning}
                className={`border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#009BCB] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 shadow-sm transition-colors duration-300 ${theme === "light"
                  ? "bg-white border-zinc-200 text-zinc-800"
                  : "bg-zinc-900 border-zinc-800 text-zinc-100"
                  }`}
              >
                <option value="">Global Market</option>
                <option value="GB">United Kingdom (UK)</option>
                <option value="US">United States (US)</option>
                <option value="DE">Germany (DE)</option>
                <option value="ES">Spain (ES)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <span className={`text-[9px] uppercase tracking-wider font-mono font-bold transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Demographic Group</span>
              <select
                value={selectedDemographic}
                onChange={(e) => {
                  setSelectedDemographic(e.target.value);
                  setPipelineState("idle");
                  setPipelineData(null);
                  setLogs([]);
                }}
                disabled={isRunning}
                className={`border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#009BCB] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 shadow-sm transition-colors duration-300 ${theme === "light"
                  ? "bg-white border-zinc-200 text-zinc-800"
                  : "bg-zinc-900 border-zinc-800 text-zinc-100"
                  }`}
              >
                <option value="all">All Audiences</option>
                <option value="genz">Gen Z (15-25)</option>
                <option value="millennial">Millennials (26-40)</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <span className={`text-[9px] uppercase tracking-wider font-mono font-bold transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Lookback Range</span>
              <select
                value={selectedTimeframe}
                onChange={(e) => {
                  setSelectedTimeframe(e.target.value);
                  setPipelineState("idle");
                  setPipelineData(null);
                  setLogs([]);
                }}
                disabled={isRunning}
                className={`border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#009BCB] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 shadow-sm transition-colors duration-300 ${theme === "light"
                  ? "bg-white border-zinc-200 text-zinc-800"
                  : "bg-zinc-900 border-zinc-800 text-zinc-100"
                  }`}
              >
                <option value="now 1-d">Past 24 Hours</option>
                <option value="now 7-d">Past 7 Days</option>
                <option value="today 1-m">Past 30 Days</option>
                <option value="today 12-m">Past 12 Months</option>
              </select>
            </div>
          </div>

          <div>
            <button
              onClick={runPipeline}
              disabled={isRunning}
              className={`w-full md:w-auto flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl font-semibold text-sm transition-all duration-300 border shadow-md cursor-pointer ${isRunning
                ? "bg-zinc-100 border-zinc-250 text-zinc-450 cursor-not-allowed"
                : "bg-[#009BCB] hover:bg-[#0086B0] border-[#009BCB] text-white hover:shadow-lg hover:shadow-[#009BCB]/15 transform hover:-translate-y-0.5"
                }`}
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  <span>Processing Stream...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current animate-pulse" />
                  <span>Run Trend Pipeline</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Console & Error Banner */}
        {isError && (
          <div className="flex items-start gap-3.5 bg-red-500/10 border border-red-500/30 text-red-200 p-4 rounded-xl text-sm animate-glow-red">
            <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-semibold block text-red-400 mb-0.5">Pipeline Error</span>
              <p>{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-start">

          {/* STEP 1: Social Ingestion */}
          <div className={`border rounded-2xl p-6 flex flex-col gap-4 transition-all duration-300 shadow-sm ${pipelineState === "social"
            ? "border-[#009BCB] shadow-md shadow-[#009BCB]/5"
            : theme === "light"
              ? "border-zinc-200 bg-white"
              : "border-zinc-850 bg-zinc-900"
            }`}>
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className={`flex items-center justify-center h-7 w-7 rounded-lg text-xs font-mono font-bold transition-colors duration-300 ${["social", "gemini", "trends", "action", "completed"].includes(pipelineState)
                  ? "bg-[#009BCB]/10 text-[#009BCB] border border-[#009BCB]/25"
                  : theme === "light"
                    ? "bg-zinc-100 text-zinc-400"
                    : "bg-zinc-800 text-zinc-500"
                  }`}>
                  01
                </span>
                <div>
                  <h3 className={`font-semibold text-sm transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-100"}`}>Social Ingestion</h3>
                  <p className={`text-[10px] transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Live Listen Aggregators</p>
                </div>
              </div>
              <Database className={`h-4 w-4 ${pipelineState === "social" ? "text-[#009BCB] animate-pulse" : "text-zinc-450"}`} />
            </div>

            {/* Ingestion Feed Display */}
            <div className={`flex-1 border rounded-xl p-4 font-mono text-[11px] leading-relaxed min-h-[220px] flex flex-col justify-between relative overflow-hidden transition-colors duration-300 ${theme === "light"
              ? "bg-zinc-50 border-zinc-200 text-zinc-700"
              : "bg-zinc-950 border-zinc-850 text-zinc-300"
              }`}>
              <div className="absolute inset-0 scanline opacity-[0.01] pointer-events-none" />
              <div className="flex flex-col gap-3 max-h-[200px] overflow-y-auto">
                <div className={`uppercase tracking-widest text-[9px] font-bold border-b pb-1 flex justify-between transition-colors duration-300 ${theme === "light" ? "border-zinc-200 text-zinc-400" : "border-zinc-850 text-zinc-500"
                  }`}>
                  <span>Feed Source</span>
                  <span>Activity Logs</span>
                </div>
                {["social", "gemini", "trends", "action", "completed"].includes(pipelineState) && pipelineData ? (
                  <div className="flex flex-col gap-2.5">
                    {(pipelineData.social_ingestion.posts || getDynamicSocialFeeds(selectedGeo, selectedDemographic)).map((feed: any, idx: number) => (
                      <div
                        key={idx}
                        className={`group flex items-start justify-between gap-1.5 p-1 rounded-lg transition-all duration-200 border border-transparent cursor-help ${theme === "light"
                          ? "hover:bg-zinc-100/60 hover:text-zinc-900 hover:border-zinc-200/50"
                          : "hover:bg-zinc-900/60 hover:text-zinc-100 hover:border-zinc-800/50"
                          }`}
                      >
                        <div className="flex items-start gap-1.5 flex-1 min-w-0">
                          <span className={`shrink-0 ${getFeedColor(feed.platform, theme)}`}>[{feed.platform}]</span>
                          <span className={`break-words leading-relaxed transition-colors duration-300 ${theme === "light" ? "text-zinc-650 group-hover:text-zinc-850" : "text-zinc-350 group-hover:text-zinc-100"
                            }`}>
                            {feed.text}
                          </span>
                        </div>
                        {feed.url && (
                          <a
                            href={feed.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 flex items-center gap-0.5 text-[8px] font-sans font-semibold text-[#009BCB] hover:text-[#00B0E6] bg-[#009BCB]/10 border border-[#009BCB]/20 px-1 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-150"
                          >
                            <span>Verify</span>
                            <ExternalLink className="h-2 w-2" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 py-2 font-sans">
                    <div className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <RefreshCw className={`h-3 w-3 text-[#009BCB] ${isFetching ? "animate-spin" : ""}`} />
                      <span>{isFetching ? "Establishing GCP API connections..." : "Ingestion Channel Standby:"}</span>
                    </div>
                    <div className={`border rounded-xl p-3 flex flex-col gap-2 text-[11px] transition-colors duration-300 ${theme === "light" ? "bg-white border-zinc-200 text-zinc-500" : "bg-zinc-900 border-zinc-800 text-zinc-400"
                      }`}>
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>Spotify API {selectedGeo ? `(${selectedGeo} Market)` : "(Global)"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-pink-400" />
                        <span>TikTok scraper {selectedDemographic !== "all" ? `(${selectedDemographic === "genz" ? "Gen Z" : "Millennial"})` : "(All Demographics)"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                        <span>Reddit API & Pinterest scraper</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-zinc-450 italic mt-1 select-none">
                      {isFetching ? "Streaming real-time pop-culture..." : "Click 'Run Trend Pipeline' to run intelligence."}
                    </span>
                  </div>
                )}
              </div>

              {pipelineData && (
                <div className={`mt-4 border-t pt-3 flex flex-col gap-1.5 transition-colors duration-300 ${theme === "light" ? "border-zinc-200 text-zinc-500" : "border-zinc-850 text-zinc-400"
                  }`}>
                  <span className="text-[10px] font-sans font-bold">Extracted Keywords:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {pipelineData.social_ingestion.top_phrases.map((phrase: string, idx: number) => (
                      <span key={idx} className={`border px-2 py-0.5 rounded text-[10px] font-sans shadow-sm transition-colors duration-300 ${theme === "light" ? "bg-white border-zinc-250 text-zinc-600" : "bg-zinc-900 border-zinc-800 text-zinc-300"
                        }`}>
                        {phrase}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* STEP 2: Gemini Processing */}
          <div className={`border rounded-2xl p-6 flex flex-col gap-4 transition-all duration-300 shadow-sm ${pipelineState === "gemini"
            ? "border-violet-500 shadow-md shadow-violet-500/5"
            : theme === "light"
              ? "border-zinc-200 bg-white"
              : "border-zinc-850 bg-zinc-900"
            }`}>
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className={`flex items-center justify-center h-7 w-7 rounded-lg text-xs font-mono font-bold transition-colors duration-300 ${["gemini", "trends", "action", "completed"].includes(pipelineState)
                  ? "bg-violet-500/10 text-violet-500 border border-violet-500/20"
                  : theme === "light"
                    ? "bg-zinc-100 text-zinc-400"
                    : "bg-zinc-800 text-zinc-500"
                  }`}>
                  02
                </span>
                <div>
                  <h3 className={`font-semibold text-sm transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-100"}`}>AI Translation</h3>
                  <p className={`text-[10px] transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Gemini LLM Processing</p>
                </div>
              </div>
              <Cpu className={`h-4 w-4 ${pipelineState === "gemini" ? "text-violet-500 animate-spin" : "text-zinc-450"}`} />
            </div>

            {/* Gemini Code Engine */}
            <div className={`flex-1 border rounded-xl p-4 font-mono text-[11px] leading-relaxed min-h-[220px] flex flex-col justify-between transition-colors duration-300 ${theme === "light"
              ? "bg-zinc-50 border-zinc-200 text-zinc-750"
              : "bg-zinc-950 border-zinc-850 text-zinc-300"
              }`}>
              <div className="flex flex-col gap-2">
                <span className={`text-[9px] font-bold uppercase tracking-widest border-b pb-1 transition-colors duration-300 ${theme === "light" ? "border-zinc-200 text-zinc-400" : "border-zinc-850 text-zinc-500"
                  }`}>System Prompt</span>
                <p className={`text-[10px] p-2.5 rounded-lg border font-sans italic leading-normal transition-colors duration-300 ${theme === "light"
                  ? "bg-white border-zinc-200 text-zinc-650"
                  : "bg-zinc-900 border-zinc-800 text-zinc-400"
                  }`}>
                  "You are a fast-fashion analyst for Primark. Analyze these trending social phrases. Extract the fashion aesthetic and return: (1) aesthetic concept, (2) a broad high-volume search keyword for verification, and (3) a target product design title."
                </p>
              </div>

              {["gemini", "trends", "action", "completed"].includes(pipelineState) && pipelineData ? (
                <div className={`mt-4 flex flex-col gap-2 border p-3 rounded-lg shadow-sm transition-colors duration-300 ${theme === "light"
                  ? "bg-violet-50 border-violet-100 text-zinc-800"
                  : "bg-violet-950/30 border-violet-900/50 text-zinc-205"
                  }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] uppercase tracking-wider text-violet-600 font-bold">Gemini Translation Result</span>
                    <span className={`border px-2 py-0.5 rounded text-[9px] font-sans transition-colors duration-300 ${pipelineData.gemini_processing.is_real_ai
                      ? theme === "light"
                        ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                        : "bg-emerald-950/30 text-emerald-400 border-emerald-800/50"
                      : theme === "light"
                        ? "bg-violet-50 text-violet-600 border-violet-200"
                        : "bg-violet-950/30 text-violet-400 border-violet-800/50"
                      }`}>
                      {pipelineData.gemini_processing.is_real_ai ? "Live Gemini API" : "Simulated Model"}
                    </span>
                  </div>
                  <div className="flex flex-col mt-1 gap-2">
                    <div className={`flex justify-between items-center text-[9px] font-bold border-b pb-1.5 transition-colors duration-300 ${theme === "light" ? "border-zinc-200 text-zinc-450" : "border-zinc-850 text-zinc-550"
                      }`}>
                      <span>Concept:</span>
                      <span className={`font-semibold transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-150"}`}>{pipelineData.gemini_processing.aesthetic}</span>
                    </div>
                    <div className={`flex justify-between items-center text-[9px] font-bold border-b pb-1.5 transition-colors duration-300 ${theme === "light" ? "border-zinc-200 text-zinc-450" : "border-zinc-850 text-zinc-550"
                      }`}>
                      <span>Google Search Keyword:</span>
                      <span className="text-[#009BCB] font-mono font-semibold">{pipelineData.gemini_processing.search_keyword}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className={`text-[9px] font-bold transition-colors duration-300 ${theme === "light" ? "text-zinc-500" : "text-zinc-450"}`}>Target Product Design:</span>
                      <span className={`text-xs font-semibold border px-2 py-1.5 rounded flex items-center gap-1.5 shadow-sm transition-colors duration-300 ${theme === "light"
                        ? "bg-white border-zinc-200 text-zinc-850"
                        : "bg-zinc-900 border-zinc-800 text-zinc-150"
                        }`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-violet-500 animate-pulse" />
                        {pipelineData.gemini_processing.product_title || pipelineData.gemini_processing.aesthetic}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-zinc-455 gap-2 font-sans py-4">
                  <Loader2 className={`h-5 w-5 ${pipelineState === "social" ? "animate-spin text-violet-400" : "text-zinc-350"}`} />
                  <span className="text-xs">Awaiting keywords...</span>
                </div>
              )}
            </div>
          </div>

          {/* STEP 3: Google Trends Validation */}
          <div className={`border rounded-2xl p-6 flex flex-col gap-4 transition-all duration-300 shadow-sm ${pipelineState === "trends"
            ? "border-emerald-500 shadow-md shadow-emerald-500/5"
            : theme === "light"
              ? "border-zinc-200 bg-white"
              : "border-zinc-850 bg-zinc-900"
            }`}>
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className={`flex items-center justify-center h-7 w-7 rounded-lg text-xs font-mono font-bold transition-colors duration-300 ${["trends", "action", "completed"].includes(pipelineState)
                  ? "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
                  : theme === "light"
                    ? "bg-zinc-100 text-zinc-400"
                    : "bg-zinc-800 text-zinc-500"
                  }`}>
                  03
                </span>
                <div>
                  <h3 className={`font-semibold text-sm transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-100"}`}>Demand Verification</h3>
                  <p className={`text-[10px] transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Google Trends Aggregator</p>
                </div>
              </div>
              <TrendingUp className={`h-4 w-4 ${pipelineState === "trends" ? "text-emerald-500 animate-bounce" : "text-zinc-450"}`} />
            </div>

            {/* Google Trends validation output */}
            <div className={`flex-1 border rounded-xl p-4 min-h-[220px] flex flex-col justify-between transition-colors duration-300 ${theme === "light"
              ? "bg-zinc-50 border-zinc-200 text-zinc-700"
              : "bg-zinc-950 border-zinc-850 text-zinc-300"
              }`}>
              {["trends", "action", "completed"].includes(pipelineState) && pipelineData ? (
                <div className="flex-grow flex flex-col justify-between gap-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className={`text-[9px] uppercase tracking-wider font-bold font-mono transition-colors duration-300 ${theme === "light" ? "text-zinc-500" : "text-zinc-450"
                        }`}>
                        Verified Hits ({TIMEFRAME_SHORT_LABELS[selectedTimeframe]})
                      </span>
                      <span className={`block text-3xl font-black tracking-tight mt-1 transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-105"
                        }`}>
                        {pipelineData.google_trends_validation.past_7_days_hit_count.toLocaleString()}
                      </span>
                      <span className={`inline-block mt-2 px-1.5 py-0.5 rounded text-[8px] font-sans font-semibold tracking-wider uppercase border transition-colors duration-300 ${pipelineData.google_trends_validation.is_real_data
                        ? "bg-emerald-50 text-emerald-600 border-emerald-200"
                        : "bg-amber-50 text-amber-600 border-amber-200"
                        }`}>
                        {pipelineData.google_trends_validation.is_real_data ? "Live Google Trends API" : "Simulated Trend Index"}
                      </span>
                    </div>
                    <div className={`border rounded-lg px-2.5 py-1 text-right flex flex-col items-end shadow-sm transition-colors duration-300 ${theme === "light"
                      ? "bg-emerald-50 border-emerald-250 text-emerald-600"
                      : "bg-emerald-950/20 border-emerald-900/40 text-emerald-400"
                      }`}>
                      <span className="text-[9px] uppercase tracking-widest font-mono font-semibold">Trajectory</span>
                      <span className="text-xs font-black tracking-tight mt-0.5">{pipelineData.google_trends_validation.trajectory}</span>
                    </div>
                  </div>

                  {/* Interactive Seaborn Style Select Toggles */}
                  <div className="flex flex-col gap-2 border-t border-b py-2 my-2 border-zinc-150 dark:border-zinc-800 select-none">
                    <span className={`text-[8px] font-mono uppercase tracking-widest font-bold transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>
                      Plot Style (Seaborn):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => setSeabornStyle("line")}
                        className={`flex-1 min-w-[85px] py-1 rounded text-[8px] font-mono tracking-tighter text-center cursor-pointer transition-all duration-200 ${seabornStyle === "line"
                          ? "bg-[#009BCB] text-white font-bold"
                          : "bg-zinc-100 hover:bg-zinc-200 text-zinc-550 dark:bg-zinc-850 dark:hover:bg-zinc-800"
                          }`}
                      >
                        sns.lineplot()
                      </button>
                      <button
                        onClick={() => setSeabornStyle("hist")}
                        className={`flex-1 min-w-[85px] py-1 rounded text-[8px] font-mono tracking-tighter text-center cursor-pointer transition-all duration-200 ${seabornStyle === "hist"
                          ? "bg-[#009BCB] text-white font-bold"
                          : "bg-zinc-100 hover:bg-zinc-200 text-zinc-550 dark:bg-zinc-850 dark:hover:bg-zinc-800"
                          }`}
                      >
                        sns.histplot()
                      </button>
                      <button
                        onClick={() => setSeabornStyle("scatter")}
                        className={`flex-1 min-w-[85px] py-1 rounded text-[8px] font-mono tracking-tighter text-center cursor-pointer transition-all duration-200 ${seabornStyle === "scatter"
                          ? "bg-[#009BCB] text-white font-bold"
                          : "bg-zinc-100 hover:bg-zinc-200 text-zinc-550 dark:bg-zinc-850 dark:hover:bg-zinc-800"
                          }`}
                      >
                        sns.scatterplot()
                      </button>
                    </div>
                  </div>

                  {/* Sleek SVG Interactive Seaborn Chart */}
                  <div className="flex-1 min-h-[140px] flex items-center justify-center relative">
                    {(() => {
                      const dataPoints = pipelineData.google_trends_validation.data_points as number[];
                      const len = dataPoints.length;
                      const maxVal = Math.max(...dataPoints, 1);

                      // Map to coordinates inside a 320x160 viewBox
                      const points = dataPoints.map((val: number, idx: number) => {
                        const x = 25 + (idx / Math.max(1, len - 1)) * 280;
                        const y = 140 - (val / 100) * 120; // 0 is at y=140, 100 is at y=20
                        return { x, y, val };
                      });

                      const linePath = points.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

                      // 1. Line Plot style (CI Band calculation)
                      const ciUpperPoints = points.map((p, idx) => {
                        const offset = 6 + Math.sin(idx * 1.5) * 3;
                        return { x: p.x, y: Math.max(10, p.y - offset) };
                      });
                      const ciLowerPoints = points.map((p, idx) => {
                        const offset = 6 + Math.sin(idx * 1.5) * 3;
                        return { x: p.x, y: Math.min(140, p.y + offset) };
                      });
                      const ciPath = ciUpperPoints.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + " " +
                        [...ciLowerPoints].reverse().map(p => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + " Z";

                      // 2. Linear Regression calculation
                      const xMean = points.reduce((acc, p) => acc + p.x, 0) / len;
                      const yMean = points.reduce((acc, p) => acc + p.y, 0) / len;
                      let num = 0;
                      let den = 0;
                      points.forEach(p => {
                        num += (p.x - xMean) * (p.y - yMean);
                        den += (p.x - xMean) * (p.x - xMean);
                      });
                      const slope = den === 0 ? 0 : num / den;
                      const intercept = yMean - slope * xMean;
                      const regX1 = 25;
                      const regY1 = Math.max(10, Math.min(140, slope * regX1 + intercept));
                      const regX2 = 305;
                      const regY2 = Math.max(10, Math.min(140, slope * regX2 + intercept));

                      // 3. Histogram bar width
                      const barWidth = Math.max(3, (280 / len) * 0.7);

                      return (
                        <svg className="w-full h-36" viewBox="0 0 320 160">
                          {/* Plot Area grid styling matching Seaborn standard */}
                          <rect x="25" y="10" width="280" height="130" fill={theme === "light" ? "#EAEAF2" : "#14141E"} rx="3" />

                          {/* Gridlines */}
                          <line x1="25" y1="20" x2="305" y2="20" stroke={theme === "light" ? "white" : "#22222E"} strokeWidth="1" />
                          <line x1="25" y1="50" x2="305" y2="50" stroke={theme === "light" ? "white" : "#22222E"} strokeWidth="1" />
                          <line x1="25" y1="80" x2="305" y2="80" stroke={theme === "light" ? "white" : "#22222E"} strokeWidth="1" />
                          <line x1="25" y1="110" x2="305" y2="110" stroke={theme === "light" ? "white" : "#22222E"} strokeWidth="1" />
                          <line x1="25" y1="140" x2="305" y2="140" stroke={theme === "light" ? "white" : "#22222E"} strokeWidth="1" />

                          {/* Y-axis Ticks */}
                          <text x="18" y="23" fill={theme === "light" ? "#64748B" : "#94A3B8"} fontSize="7" textAnchor="end" fontFamily="monospace">100</text>
                          <text x="18" y="83" fill={theme === "light" ? "#64748B" : "#94A3B8"} fontSize="7" textAnchor="end" fontFamily="monospace">50</text>
                          <text x="18" y="143" fill={theme === "light" ? "#64748B" : "#94A3B8"} fontSize="7" textAnchor="end" fontFamily="monospace">0</text>

                          {/* X-axis Ticks */}
                          <line x1="25" y1="140" x2="25" y2="143" stroke="#64748B" strokeWidth="1" />
                          <line x1="305" y1="140" x2="305" y2="143" stroke="#64748B" strokeWidth="1" />

                          {/* sns.lineplot() */}
                          {seabornStyle === "line" && (
                            <>
                              <path d={ciPath} fill="#009BCB" fillOpacity="0.15" />
                              <path d={linePath} fill="none" stroke="#009BCB" strokeWidth="2.2" strokeLinecap="round" />
                            </>
                          )}

                          {/* sns.histplot() */}
                          {seabornStyle === "hist" && (
                            <>
                              {points.map((p, idx) => (
                                <rect
                                  key={idx}
                                  x={p.x - barWidth / 2}
                                  y={p.y}
                                  width={barWidth}
                                  height={Math.max(1, 140 - p.y)}
                                  fill="#009BCB"
                                  fillOpacity="0.45"
                                  stroke="#009BCB"
                                  strokeWidth="1"
                                />
                              ))}
                              <path d={linePath} fill="none" stroke="#009BCB" strokeWidth="1.8" strokeDasharray="3,3" />
                            </>
                          )}

                          {/* sns.scatterplot() */}
                          {seabornStyle === "scatter" && (
                            <>
                              <line x1={regX1} y1={regY1} x2={regX2} y2={regY2} stroke="#8B5CF6" strokeWidth="2" strokeDasharray="4,4" />
                              {points.map((p, idx) => (
                                <circle
                                  key={idx}
                                  cx={p.x}
                                  cy={p.y}
                                  r="3.5"
                                  fill="#009BCB"
                                  stroke={theme === "light" ? "white" : "#14141E"}
                                  strokeWidth="1.2"
                                />
                              ))}
                            </>
                          )}

                          {/* Interactive Hover Guides */}
                          {hoveredPointIdx !== null && hoveredPointIdx < points.length && (
                            <>
                              <line
                                x1={points[hoveredPointIdx].x}
                                y1="10"
                                x2={points[hoveredPointIdx].x}
                                y2="140"
                                stroke="#009BCB"
                                strokeWidth="1"
                                strokeDasharray="2,2"
                              />
                              <circle
                                cx={points[hoveredPointIdx].x}
                                cy={points[hoveredPointIdx].y}
                                r="5.5"
                                fill="#009BCB"
                                stroke="white"
                                strokeWidth="1.5"
                              />
                            </>
                          )}

                          {/* Invisible vertical hover slices */}
                          {points.map((p, idx) => (
                            <rect
                              key={idx}
                              x={p.x - (280 / len) / 2}
                              y="10"
                              width={280 / len}
                              height="130"
                              fill="transparent"
                              className="cursor-pointer"
                              onMouseEnter={() => setHoveredPointIdx(idx)}
                              onMouseLeave={() => setHoveredPointIdx(null)}
                            />
                          ))}
                        </svg>
                      );
                    })()}
                  </div>

                  {/* Interactive Status & Tooltip panel */}
                  <div className="h-6 flex items-center justify-between px-1 text-[9px] font-mono border-t pt-1.5 border-zinc-150 dark:border-zinc-800 transition-colors duration-300">
                    {hoveredPointIdx !== null ? (
                      <>
                        <span className="text-[#009BCB] font-bold">Index {hoveredPointIdx + 1}: {pipelineData.google_trends_validation.data_points[hoveredPointIdx]} hits</span>
                        <span className="text-violet-500">95% CI: [{Math.max(0, pipelineData.google_trends_validation.data_points[hoveredPointIdx] - 12)}, {Math.min(100, pipelineData.google_trends_validation.data_points[hoveredPointIdx] + 12)}]</span>
                      </>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">Hover graph to inspect indices</span>
                    )}
                  </div>

                  <div className={`flex justify-between items-center text-[9px] font-mono transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"
                    }`}>
                    <span>{TIMEFRAME_START_LABELS[selectedTimeframe]}</span>
                    <a
                      href="https://seaborn.pydata.org/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#009BCB] hover:underline flex items-center gap-1 font-bold"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#009BCB] inline-block" />
                      seaborn (interactive)
                    </a>
                  </div>
                </div>
              ) : (
                <div className="flex-grow flex flex-col items-center justify-center text-zinc-400 gap-2 py-10">
                  <Loader2 className={`h-5 w-5 ${["social", "gemini"].includes(pipelineState) ? "animate-spin text-emerald-400" : "text-zinc-350"}`} />
                  <span className="text-xs">Awaiting verification...</span>
                </div>
              )}
            </div>
          </div>

          {/* STEP 4: AI Design Mockup */}
          <div className={`border rounded-2xl p-6 flex flex-col gap-4 transition-all duration-300 shadow-sm ${pipelineState === "completed"
            ? "border-[#009BCB] shadow-md shadow-[#009BCB]/5"
            : theme === "light"
              ? "border-zinc-200 bg-white"
              : "border-zinc-850 bg-zinc-900"
            }`}>
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className={`flex items-center justify-center h-7 w-7 rounded-lg text-xs font-mono font-bold transition-colors duration-300 ${["completed"].includes(pipelineState)
                  ? "bg-[#009BCB]/10 text-[#009BCB] border border-[#009BCB]/25"
                  : theme === "light"
                    ? "bg-zinc-100 text-zinc-400"
                    : "bg-zinc-800 text-zinc-500"
                  }`}>
                  04
                </span>
                <div>
                  <h3 className={`font-semibold text-sm transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-zinc-100"}`}>AI Design Mockup</h3>
                  <p className={`text-[10px] transition-colors duration-300 ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Generative Flat Sketch</p>
                </div>
              </div>
              <Sparkles className={`h-4 w-4 ${pipelineState === "completed" ? "text-[#009BCB] animate-pulse" : "text-zinc-450"}`} />
            </div>

            <div className={`border rounded-xl p-4 flex flex-col items-center justify-center min-h-[220px] transition-colors duration-300 ${theme === "light"
              ? "bg-zinc-50 border-zinc-200 text-zinc-700"
              : "bg-zinc-950 border-zinc-850 text-zinc-300"
              }`}>
              {isSuccess && pipelineData && pipelineData.gemini_processing?.product_svg ? (
                <div
                  className="w-full flex items-center justify-center p-2 [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[180px] [&>svg]:mx-auto"
                  dangerouslySetInnerHTML={{ __html: pipelineData.gemini_processing.product_svg }}
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-zinc-400 text-center my-auto">
                  <Image className="h-8 w-8 text-zinc-350 stroke-1" />
                  <span className="text-[11px] font-mono">Awaiting AI generation...</span>
                </div>
              )}
            </div>
          </div>

        </div>

        {/* STEP 5: Action Area */}
        <div className={`border rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 transition-all duration-300 ${pipelineState === "action" || isSuccess
          ? theme === "light"
            ? "border-[#009BCB]/50 bg-[#009BCB]/5 shadow-lg shadow-[#009BCB]/5"
            : "border-[#009BCB]/40 bg-zinc-900/60 backdrop-blur-md shadow-lg shadow-[#009BCB]/5"
          : theme === "light"
            ? "border-zinc-200 bg-white"
            : "border-zinc-800 bg-zinc-900/40 backdrop-blur-md"
          }`}>
          <div className="flex items-center gap-4 flex-1">
            <div className={`h-12 w-12 rounded-xl flex items-center justify-center border transition-all duration-300 ${isSuccess
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400 animate-glow-green"
              : theme === "light"
                ? "bg-zinc-150 border-zinc-250 text-zinc-400"
                : "bg-zinc-800/80 border-zinc-700 text-zinc-500"
              }`}>
              {isSuccess ? <CheckCircle className="h-6 w-6" /> : <FileText className="h-6 w-6" />}
            </div>
            <div>
              <h3 className={`font-semibold text-base transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-white"}`}>
                {isSuccess ? "Action Plan Ready" : "Vendor Assessment Pending"}
              </h3>
              <p className={`text-xs mt-1 max-w-xl transition-colors duration-300 ${theme === "light" ? "text-zinc-500" : "text-zinc-400"}`}>
                {isSuccess
                  ? "Gemini and Google Trends validation confirmed. A commercial tech pack prototype is automatically compiled for Open Market design bidding."
                  : "Run the intelligence pipeline above to ingest, translate, and validate trend demands."}
              </p>
            </div>
          </div>

          <div className="flex flex-col xs:flex-row items-stretch xs:items-center gap-4 w-full md:w-auto">
            <div className="text-right hidden sm:block">
              <span className={`block text-[9px] uppercase tracking-wider font-mono ${theme === "light" ? "text-zinc-400" : "text-zinc-500"}`}>Directive State</span>
              <span className={`text-sm font-bold transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-white"}`}>
                {isSuccess && pipelineData ? pipelineData.vendor_action.action : "Awaiting Pipeline"}
              </span>
            </div>
            <button
              onClick={() => setShowTechPack(true)}
              disabled={!isSuccess}
              className={`flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm transition-all duration-300 cursor-pointer ${isSuccess
                ? "bg-gradient-to-r from-[#009BCB] to-violet-600 hover:from-[#0086B0] hover:to-violet-500 text-white shadow-lg transform hover:-translate-y-0.5"
                : "bg-zinc-800 text-zinc-500 border border-zinc-700/50 cursor-not-allowed"
                }`}
            >
              <Scissors className="h-4 w-4" />
              <span>Generate Tech Pack</span>
            </button>
          </div>
        </div>

        {/* Real-time Pipeline Activity Terminal Log */}
        <div className="border border-zinc-800 bg-zinc-950/80 backdrop-blur-md rounded-2xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-[#009BCB] animate-pulse" />
              <h3 className="font-mono text-xs font-bold text-zinc-400 uppercase tracking-widest">
                Pipeline Orchestrator Output Terminal
              </h3>
            </div>
            <span className="text-[10px] font-mono text-zinc-500 bg-zinc-900 px-2 py-0.5 rounded">
              Status: {pipelineState.toUpperCase()}
            </span>
          </div>

          <div ref={terminalRef} className="bg-black/40 border border-zinc-900 rounded-xl p-4 font-mono text-xs leading-relaxed max-h-[160px] overflow-y-auto flex flex-col gap-2 scrollbar-thin">
            {logs.length > 0 ? (
              logs.map((log, index) => {
                let colorClass = "text-zinc-400";
                if (log.startsWith("[SUCCESS]")) colorClass = "text-emerald-400 font-semibold";
                if (log.startsWith("[ERROR]")) colorClass = "text-red-400 font-semibold";
                if (log.startsWith("[GEMINI]")) colorClass = "text-violet-400";
                if (log.startsWith("[TRENDS]")) colorClass = "text-emerald-400";
                if (log.startsWith("[SOCIAL]")) colorClass = "text-[#009BCB]";
                if (log.startsWith("[SYSTEM]")) colorClass = "text-[#009BCB]/80";

                return (
                  <div key={index} className={`flex items-start gap-1.5 ${colorClass}`}>
                    <span className="text-zinc-600 shrink-0 select-none">&gt;</span>
                    <span className="break-all">{log}</span>
                  </div>
                );
              })
            ) : (
              <div className="text-zinc-700 py-6 text-center select-none">
                System terminal idle. Initiate execution via "Run Trend Pipeline".
              </div>
            )}
          </div>
        </div>
      </main>

      {/* TECH PACK POPUP MODAL */}
      {showTechPack && pipelineData && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 transition-all duration-300">
          <div className={`w-full max-w-3xl border rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh] transition-colors duration-300 ${theme === "light"
            ? "bg-white border-zinc-200"
            : "bg-zinc-900 border-zinc-850"
            }`}>

            {/* Modal Header */}
            <div className={`border-b px-6 py-5 flex justify-between items-center transition-colors duration-300 ${theme === "light"
              ? "bg-zinc-50 border-zinc-200"
              : "bg-gradient-to-r from-zinc-950 to-zinc-900 border-zinc-850"
              }`}>
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-[#009BCB]/10 border border-[#009BCB]/20 flex items-center justify-center text-[#009BCB]">
                  <Scissors className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-white"}`}>Commercial Tech Pack Blueprint</h3>
                  <p className={`text-[10px] font-mono mt-0.5 transition-colors duration-300 ${theme === "light" ? "text-zinc-500" : "text-zinc-400"}`}>
                    SKU Reference: {pipelineData.vendor_action.tech_pack.sku}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowTechPack(false)}
                className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${theme === "light"
                  ? "hover:bg-zinc-200 text-zinc-500 hover:text-zinc-800"
                  : "hover:bg-zinc-800 text-zinc-400 hover:text-white"
                  }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Content Scroll Area */}
            <div className={`p-6 overflow-y-auto flex-1 flex flex-col gap-6 text-sm transition-colors duration-300 ${theme === "light" ? "text-zinc-700 bg-white" : "text-zinc-300 bg-zinc-900"
              }`}>

              {/* Core Description block */}
              <div className={`border p-4 rounded-xl flex flex-col gap-2 transition-colors duration-300 ${theme === "light"
                ? "bg-zinc-50 border-zinc-200"
                : "bg-zinc-950/60 border-zinc-800/80"
                }`}>
                <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-[#009BCB]">Concept Directive</span>
                <h4 className={`font-bold text-base transition-colors duration-300 ${theme === "light" ? "text-zinc-800" : "text-white"}`}>{pipelineData.vendor_action.tech_pack.name}</h4>
                <p className={`text-xs leading-relaxed mt-1 transition-colors duration-300 ${theme === "light" ? "text-zinc-500" : "text-zinc-400"}`}>
                  {pipelineData.vendor_action.tech_pack.designer_notes}
                </p>
              </div>

              {/* Specs Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Specs column 1 */}
                <div className={`border rounded-xl p-4 flex flex-col gap-3 transition-colors duration-300 ${theme === "light" ? "bg-zinc-50 border-zinc-200" : "bg-zinc-950/40 border-zinc-800/50"
                  }`}>
                  <span className={`text-[9px] uppercase font-mono font-bold tracking-widest border-b pb-1.5 ${theme === "light" ? "text-zinc-500 border-zinc-200" : "text-zinc-400 border-zinc-800/60"
                    }`}>Fabric & Materials</span>
                  <ul className="flex flex-col gap-2">
                    {pipelineData.vendor_action.tech_pack.materials.map((mat: string, idx: number) => (
                      <li key={idx} className={`text-xs flex items-start gap-2 ${theme === "light" ? "text-zinc-700" : "text-zinc-300"}`}>
                        <span className="text-[#009BCB] select-none mt-0.5">•</span>
                        <span>{mat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Specs column 2 */}
                <div className={`border rounded-xl p-4 flex flex-col gap-3 transition-colors duration-300 ${theme === "light" ? "bg-zinc-50 border-zinc-200" : "bg-zinc-950/40 border-zinc-800/50"
                  }`}>
                  <span className={`text-[9px] uppercase font-mono font-bold tracking-widest border-b pb-1.5 ${theme === "light" ? "text-zinc-500 border-zinc-200" : "text-zinc-400 border-zinc-800/60"
                    }`}>Commercial Outline</span>
                  <div className="flex flex-col gap-2 text-xs">
                    <div className={`flex justify-between py-1 border-b ${theme === "light" ? "border-zinc-200" : "border-zinc-900"}`}>
                      <span className="text-zinc-500 font-medium">BOM Colorways:</span>
                      <span className={`font-semibold ${theme === "light" ? "text-zinc-800" : "text-zinc-200"}`}>{pipelineData.vendor_action.tech_pack.colorways.join(", ")}</span>
                    </div>
                    <div className={`flex justify-between py-1 border-b ${theme === "light" ? "border-zinc-200" : "border-zinc-900"}`}>
                      <span className="text-zinc-500 font-medium">Est. Manufacturing Lead:</span>
                      <span className="text-emerald-500 font-bold">{pipelineData.vendor_action.tech_pack.manufacturing_lead_time}</span>
                    </div>
                    <div className={`flex justify-between py-1 border-b ${theme === "light" ? "border-zinc-200" : "border-zinc-900"}`}>
                      <span className="text-zinc-500 font-medium">Target FOB Cost (Unit):</span>
                      <span className={`font-semibold ${theme === "light" ? "text-zinc-800" : "text-zinc-200"}`}>${pipelineData.vendor_action.tech_pack.target_cost_usd.toFixed(2)} USD</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-zinc-500 font-medium">Target Retail Shelf:</span>
                      <span className="text-[#009BCB] font-black">£{pipelineData.vendor_action.tech_pack.suggested_retail_gbp.toFixed(2)} GBP</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Manufacturing Specifications Table */}
              <div className="flex flex-col gap-2">
                <span className={`text-[9px] uppercase font-mono font-bold tracking-widest ${theme === "light" ? "text-zinc-500" : "text-zinc-400"}`}>Garment Specification Sheet</span>
                <div className={`border rounded-xl overflow-hidden transition-colors duration-300 ${theme === "light" ? "border-zinc-200 bg-white" : "border-zinc-800/80 bg-zinc-950/40"
                  }`}>
                  <table className="w-full text-left text-xs">
                    <thead className={`uppercase tracking-widest text-[9px] font-mono border-b transition-colors duration-300 ${theme === "light" ? "bg-zinc-100 text-zinc-500 border-zinc-200" : "bg-zinc-950 text-zinc-500 border-zinc-850"
                      }`}>
                      <tr>
                        <th className="px-4 py-2.5 font-bold">Component Part</th>
                        <th className="px-4 py-2.5 font-bold">Specification Guide</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y transition-colors duration-300 ${theme === "light" ? "divide-zinc-200 text-zinc-700" : "divide-zinc-900 text-zinc-400"}`}>
                      {pipelineData.vendor_action.tech_pack.specifications.map((spec: any, idx: number) => (
                        <tr key={idx} className={theme === "light" ? "hover:bg-zinc-50/50" : "hover:bg-zinc-900/20"}>
                          <td className={`px-4 py-3 font-semibold ${theme === "light" ? "text-zinc-800" : "text-white"}`}>{spec.part}</td>
                          <td className="px-4 py-3 leading-normal">{spec.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className={`border-t px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center sm:justify-between gap-4 transition-colors duration-300 ${theme === "light" ? "bg-zinc-50 border-zinc-200" : "bg-zinc-950 border-zinc-800"
              }`}>
              <span className="text-[10px] text-zinc-500 text-center sm:text-left font-mono">
                System: Secured GCP Cloud Run Connection • Primark Vendor Portal
              </span>
              <div className="flex gap-3">
                <button
                  onClick={() => window.print()}
                  className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 border px-4 py-2.5 rounded-xl font-semibold text-xs transition-colors cursor-pointer ${theme === "light"
                    ? "border-zinc-250 hover:bg-zinc-150 text-zinc-700 hover:text-zinc-900 bg-white"
                    : "border-zinc-800 hover:bg-zinc-900 text-zinc-350 hover:text-white bg-zinc-950"
                    }`}
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>Download Spec Sheet</span>
                </button>
                <button
                  onClick={() => {
                    alert("Tech Pack approved! Pushing blueprints to Primark Global Vendor Network.");
                    setShowTechPack(false);
                  }}
                  className="flex-grow sm:flex-initial flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-4 py-2.5 rounded-xl font-semibold text-xs shadow-lg transition-colors cursor-pointer"
                >
                  <CheckCircle className="h-3.5 w-3.5 fill-current" />
                  <span>Approve to Procurement</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
