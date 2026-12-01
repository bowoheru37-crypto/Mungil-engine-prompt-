// Blueprint: the only thing a Mungil game is. Pure data, no DOM, no side effects,
// so the same builder runs in the browser, in the studio, and on the server.
//
// Two rules govern this file:
// 1. A prompt is read, not templated: every hint table maps words (English and
//    Indonesian) onto the knobs the engine actually simulates.
// 2. A build is reproducible from its seed, but a forge re-rolls the seed, so the
//    exact same sentence never produces the exact same game twice.

export const PALETTES = {
  neon: { bg: "#070B12", floor: "#0B1420", grid: "#15304A", player: "#F59E0B", accent: "#22D3EE", enemy: "#F43F5E", hazard: "#FB7185", text: "#E2E8F0" },
  pixel: { bg: "#0E1018", floor: "#1A1F31", grid: "#2A3350", player: "#FBBF24", accent: "#34D399", enemy: "#EF4444", hazard: "#F97316", text: "#E7EAF3" },
  clay: { bg: "#14100D", floor: "#231A14", grid: "#3A2A20", player: "#FCD9A8", accent: "#7DD3C0", enemy: "#E2725B", hazard: "#C2410C", text: "#F5E9DC" },
  vapor: { bg: "#0F0A1C", floor: "#191033", grid: "#392A63", player: "#FF7AC6", accent: "#6EE7F9", enemy: "#B388FF", hazard: "#FB7185", text: "#EDE9FE" },
  mono: { bg: "#09090B", floor: "#121214", grid: "#26262B", player: "#FAFAFA", accent: "#A1A1AA", enemy: "#EF4444", hazard: "#F87171", text: "#E4E4E7" },
};

export const ART_STYLES = [
  { id: "neon", label: "Neon", note: "Cyan bloom on obsidian" },
  { id: "pixel", label: "Pixel", note: "16-bit, hard edges" },
  { id: "clay", label: "Clay", note: "Warm matte, soft light" },
  { id: "vapor", label: "Vapor", note: "Pastel haze, violet dusk" },
  { id: "mono", label: "Mono", note: "Ink on graphite" },
];

export const GENRES = [
  { id: "arena", label: "Arena", note: "Hold the line, auto-fire" },
  { id: "harvest", label: "Harvest", note: "Gather shards, dodge hazards" },
];

export const DIMENSIONS = [
  { id: "2d", label: "2D", tilt: 1 },
  { id: "2.5d", label: "2.5D", tilt: 0.76 },
  { id: "3d", label: "3D", tilt: 0.56 },
];

// Order matters: the first table key with a hit wins, so the most specific
// family is listed first.
const GENRE_HINTS = {
  arena: [
    "fight", "battle", "battles", "survive", "survival", "wave", "waves", "shoot", "shooter", "shooting",
    "defend", "defense", "defence", "boss", "combat", "war", "warfare", "zombie", "zombies", "monster",
    "monsters", "action", "enemy", "enemies", "raid", "duel", "horde", "swarm", "alien", "aliens", "robot",
    "robots", "mech", "ninja", "warrior", "knight", "sword", "gun", "laser", "arena", "gladiator",
    "invasion", "apocalypse", "dragon", "demon", "slay", "kill", "strike", "clash", "siege", "brawl",
    "blast", "bullet", "hell", "doom", "vampire", "pirate", "cowboy", "tank", "tanks", "sniper",
    "pertarungan", "lawan", "musuh", "tembak", "menembak", "bertahan", "perang", "monster", "zombi",
    "pedang", "hancurkan", "kalahkan", "bunuh", "serang", "diserang", "kepung", "pertahanan", "pasukan",
    "alien", "robot", "ninja", "ksatria", "naga", "iblis", "gerombolan", "mayat hidup", "adu",
  ],
  harvest: [
    "collect", "collecting", "gather", "gathering", "harvest", "explore", "exploration", "adventure",
    "find", "puzzle", "garden", "farm", "farming", "dive", "sail", "rescue", "mine", "mining", "fishing",
    "forage", "scavenge", "treasure", "loot", "quest", "journey", "discover", "craft", "build", "plant",
    "grow", "cook", "deliver", "rescue", "sneak", "stealth", "escape", "run", "runner", "race", "racing",
    "kumpulkan", "mengumpulkan", "jelajah", "jelajahi", "ambil", "mengambil", "petualangan", "teka",
    "kebun", "berkebun", "panen", "memanen", "tambang", "menambang", "ikan", "memancing", "harta",
    "karun", "cari", "mencari", "temukan", "kumpul", "tanam", "menanam", "tumbuh", "bangun", "selamatkan",
    "berlayar", "menyelam", "kabur", "lari", "balap", "balapan", "menyelinap",
  ],
};

const STYLE_HINTS = {
  neon: [
    "neon", "cyber", "cyberpunk", "synth", "synthwave", "futur", "futuristic", "sci-fi", "scifi", "space",
    "laser", "tron", "galaxy", "digital", "hologram", "holographic", "night city", "tech", "teknologi",
    "masa depan", "luar angkasa", "angkasa", "bintang", "planet", "sci fi",
  ],
  pixel: [
    "pixel", "pixel art", "retro", "8-bit", "8bit", "16-bit", "16bit", "arcade", "nes", "snes",
    "gameboy", "chiptune", "sprite", "sprites", "voxel", "voxels", "tile", "tiles", "tileset", "dos",
    "klasik", "kuno", "jadul", "piksel", "kartu", "atari", "sega",
  ],
  clay: [
    "clay", "claymation", "soft", "cute", "cozy", "cosy", "warm", "pastel", "lucu", "imut",
    "menggemaskan", "hangat", "tanah", "lembut", "mainan", "toy", "plasticine", "dough", "plush",
    "anak", "kids", "friendly", "bubble",
  ],
  vapor: [
    "vapor", "vapour", "vaporwave", "dream", "dreamy", "purple", "moon", "retrowave", "mimpi", "ungu",
    "sunset", "dusk", "twilight", "senja", "aesthetic", "90s", "nineties", "chrome", "miami",
    "aurora", "magenta",
  ],
  mono: [
    "mono", "monochrome", "minimal", "minimalist", "black and white", "black white", "hitam putih",
    "noir", "monokrom", "ink", "graphite", "sketch", "sketsa", "tinta", "grayscale", "greyscale",
    "line art", "garis", "paper", "kertas", "pencil", "pensil",
  ],
};

const DIMENSION_HINTS = {
  "3d": [
    "3d", "3-d", "three dimensional", "tiga dimensi", "first person", "first-person", "fps", "open world",
    "open-world", "perspective", "perspektif", "mesh", "voxel", "voxels", "webgl", "gl", "polygon",
    "polygons", "vertex", "vertices", "quad", "quads", "3d model", "camera 3d", "kamera 3d",
  ],
  "2.5d": [
    "2.5d", "2-5d", "isometric", "isometrik", "isometris", "top down", "top-down", "overhead",
    "diagonal", "3/4 view", "three quarter", "tilted", "miring", "tile", "tiles", "tileset", "hud",
    "sprite isometric",
  ],
  "2d": [
    "2d", "2-d", "dua dimensi", "side scroll", "side-scroll", "sidescroller", "side scroller", "flat",
    "platformer", "pixel side", "datar", "layar datar", "orthographic", "ortografis", "topdown flat",
  ],
};

const DIFFICULTY_HINTS = {
  5: [
    "brutal", "nightmare", "extreme", "hardcore", "impossible", "insane", "merciless", "sadis",
    "sangat sulit", "ekstrem", "mustahil", "tanpa ampun", "gila", "mematikan",
  ],
  4: ["hard", "difficult", "sulit", "challenging", "tough", "menantang", "berat", "susah", "ketat"],
  2: ["casual", "relax", "relaxed", "santai", "santuy", "chill", "easy", "mudah", "cozy", "ringan", "nyantai"],
  1: ["peaceful", "zen", "tenang", "story", "cerita", "damai", "tanpa tekanan", "kalem", "santai sekali"],
};

// Behaviour words. These never change the genre, they reshape the run.
const TRAIT_HINTS = {
  fast: ["fast", "fast-paced", "speedy", "speed", "racing", "race", "sprint", "agile", "dash", "ngebut", "cepat", "lari", "kabur", "gesit", "lincah", "balap", "balapan"],
  tank: ["tank", "tanky", "armor", "armoured", "armored", "shield", "shielded", "sturdy", "tough", "heal", "regen", "perisai", "kuat", "tahan", "kebal", "berlapis"],
  horde: ["horde", "swarm", "crowd", "many", "hundreds", "endless", "waves", "flood", "keroyok", "banyak", "gerombolan", "ramai", "gelombang", "hujan musuh", "kepung"],
  boss: ["boss", "bosses", "boss fight", "giant", "titan", "elite", "mini boss", "bos", "raksasa", "elit", "jenderal"],
  ranged: ["shoot", "shooter", "shooting", "gun", "guns", "laser", "bullet", "bullets", "sniper", "rapid fire", "auto fire", "tembak", "menembak", "peluru", "meriam", "panah"],
  hazard: ["hazard", "hazards", "trap", "traps", "obstacle", "obstacles", "lava", "spikes", "minefield", "jebakan", "rintangan", "bahaya", "ranjau", "lava", "duri"],
  vast: ["open world", "open-world", "vast", "huge", "large", "wide", "expansive", "luas", "besar", "lapang", "tak terbatas"],
  tiny: ["small", "tiny", "tight", "cramped", "close quarters", "kecil", "sempit", "sesak", "mini"],
  long: ["long", "campaign", "marathon", "endurance", "lengthy", "panjang", "kampanye", "bertahan lama"],
};

const KEYWORD_WORDS = {
  zombie: "Rot", zombies: "Rot", zombi: "Rot", dragon: "Dragon", naga: "Dragon", robot: "Mech",
  mech: "Mech", space: "Orbit", angkasa: "Orbit", galaxy: "Nova", ocean: "Tide", laut: "Tide",
  forest: "Grove", hutan: "Grove", fire: "Ember", api: "Ember", snow: "Frost", salju: "Frost",
  city: "Metro", kota: "Metro", ninja: "Shinobi", farm: "Harvest", kebun: "Harvest", fish: "Reef",
  ikan: "Reef", star: "Star", bintang: "Star", rain: "Rain", hujan: "Rain", desert: "Dune",
  gurun: "Dune", moon: "Luna", bulan: "Luna", ghost: "Wraith", hantu: "Wraith", slime: "Ooze",
  crystal: "Prism", kristal: "Prism", cyber: "Circuit", pirate: "Corsair", bajak: "Corsair",
  alien: "Void", magic: "Rune", sihir: "Rune", lava: "Cinder", volcano: "Cinder", jungle: "Vine",
  rimba: "Vine", candy: "Sugar", permen: "Sugar", toy: "Toy", mainan: "Toy", neon: "Neon",
  temple: "Relic", candi: "Relic", cave: "Hollow", gua: "Hollow", island: "Isle", pulau: "Isle",
  train: "Rail", kereta: "Rail", tower: "Spire", menara: "Spire", blood: "Crimson", darah: "Crimson",
  steel: "Iron", besi: "Iron", storm: "Storm", badai: "Storm", wind: "Gale", angin: "Gale",
  light: "Lumen", cahaya: "Lumen", shadow: "Shade", bayangan: "Shade", honey: "Amber", madu: "Amber",
};

const TITLE_A = [
  "Neon", "Iron", "Amber", "Velvet", "Hollow", "Solar", "Static", "Cobalt", "Feral", "Glass",
  "Ember", "Quiet", "Midnight", "Lunar", "Rust", "Hyper", "Gilded", "Pale", "Wild", "Tidal",
  "Broken", "Bright", "Silent", "Crimson", "Frozen", "Molten", "Electric", "Wandering", "Lost",
  "Last",
];
const TITLE_B = {
  arena: ["Vanguard", "Siege", "Circuit", "Bulwark", "Gauntlet", "Line", "Stand", "Aegis", "Riot", "Breach"],
  harvest: ["Harvest", "Drift", "Grove", "Tide", "Orbit", "Bloom", "Run", "Trail", "Cache", "Wander"],
};
const TITLE_C = ["Prime", "Zero", "Nine", "Protocol", "Rite", "Engine", "Signal", "Echo", "Pact", "Loop"];

const clamp = (n, min, max) => Math.min(max, Math.max(min, Number.isFinite(Number(n)) ? Number(n) : min));
const text = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const pick = (list, n) => list[Math.abs(Math.floor(n)) % list.length];

export function hashString(input) {
  let h = 2166136261;
  const s = String(input ?? "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A fresh roll for every forge: the same sentence must not rebuild the same game.
export function freshSeed() {
  return Math.floor(Math.random() * 1e9);
}

// --- word matching -----------------------------------------------------------
// Word boundaries keep "bit" from matching "orbit" and "3d" from matching "2d3d".
const matcherCache = new Map();
function matcher(word) {
  let test = matcherCache.get(word);
  if (!test) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    test = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`);
    matcherCache.set(word, test);
  }
  return test;
}

function hasPhrase(source, word) {
  if (!word) return false;
  if (/[^a-z0-9 .'-]/.test(word)) return source.includes(word);
  return matcher(word).test(source);
}

function firstHint(source, table) {
  for (const key of Object.keys(table)) {
    if (table[key].some((word) => hasPhrase(source, word))) return key;
  }
  return null;
}

function traitsOf(prompt) {
  const source = String(prompt || "").toLowerCase();
  const traits = {};
  for (const key of Object.keys(TRAIT_HINTS)) {
    traits[key] = TRAIT_HINTS[key].some((word) => hasPhrase(source, word));
  }
  return traits;
}

// --- palette variation -------------------------------------------------------
function hexToHsl(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!match) return null;
  const int = parseInt(match[1], 16);
  const r = ((int >> 16) & 255) / 255;
  const g = ((int >> 8) & 255) / 255;
  const b = (int & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const channels = [hue + 1 / 3, hue, hue - 1 / 3].map((t) => Math.round(hue2rgb(p, q, t) * 255));
  return `#${channels.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// Same family, different light: two builds of one style are never the same paint.
export function variantPalette(style, seed) {
  const base = PALETTES[style] || PALETTES.neon;
  const rng = mulberry32((seed >>> 0) ^ 0x9e3779b9);
  const hueShift = Math.round((rng() - 0.5) * 46);
  const satShift = 1 + (rng() - 0.5) * 0.2;
  const lightShift = 1 + (rng() - 0.5) * 0.12;
  const shift = (hex, hueWeight, satWeight, lightWeight) => {
    const hsl = hexToHsl(hex);
    if (!hsl) return hex;
    return hslToHex(
      hsl.h + hueShift * hueWeight,
      hsl.s * (1 + (satShift - 1) * satWeight),
      hsl.l * (1 + (lightShift - 1) * lightWeight),
    );
  };
  return {
    bg: base.bg,
    floor: base.floor,
    grid: shift(base.grid, 0.5, 0.8, 0.6),
    player: shift(base.player, 1, 1, 1),
    accent: shift(base.accent, 1, 1, 1),
    enemy: shift(base.enemy, 0.8, 1, 1),
    hazard: shift(base.hazard, 0.7, 1, 1),
    text: base.text,
  };
}

// --- tuning ------------------------------------------------------------------
function enemyMixFor(traits, difficulty, seed) {
  const rng = mulberry32((seed >>> 0) ^ 0x85ebca6b);
  let chaser = 0.5 + rng() * 0.14;
  let sprinter = 0.24 + rng() * 0.12;
  let brute = 0.18 + rng() * 0.08;
  if (traits.horde) chaser += 0.16;
  if (traits.fast) sprinter += 0.16;
  if (traits.boss) brute += 0.3;
  if (traits.tank) brute += 0.08;
  if (difficulty >= 4) sprinter += 0.08;
  const total = chaser + sprinter + brute;
  return {
    chaser: Math.round((chaser / total) * 1000) / 1000,
    sprinter: Math.round((sprinter / total) * 1000) / 1000,
    brute: Math.round((brute / total) * 1000) / 1000,
  };
}

// Every number the engine simulates, derived from the words plus this roll's seed.
function tuningFor({ prompt, difficulty, seed }) {
  const traits = traitsOf(prompt);
  const rng = mulberry32((seed >>> 0) ^ 0x2545f491);
  const jitter = (amplitude) => (rng() * 2 - 1) * amplitude;

  const waves = clamp(
    Math.round(3 + difficulty + (traits.horde ? 2 : 0) + (traits.long ? 3 : 0) + jitter(1.6)),
    3,
    12,
  );
  const shardTarget = clamp(Math.round(8 + difficulty * 3 + (traits.long ? 3 : 0) + jitter(3)), 8, 30);
  const playerHp = clamp(Math.round(9 - difficulty + (traits.tank ? 3 : 0) - (traits.fast ? 1 : 0)), 2, 10);
  const playerSpeed = clamp(
    1 + (5 - difficulty) * 0.05 + (traits.fast ? 0.18 : 0) - (traits.tank ? 0.08 : 0) + jitter(0.05),
    0.7,
    1.6,
  );
  const enemyRate = clamp(
    0.6 + difficulty * 0.22 + (traits.horde ? 0.45 : 0) - (traits.boss ? 0.15 : 0) + jitter(0.12),
    0.4,
    2.6,
  );
  const fireInterval = clamp(
    0.64 - difficulty * 0.04 - (traits.ranged ? 0.12 : 0) + jitter(0.05),
    0.22,
    0.9,
  );
  const fireRange = clamp((traits.ranged ? 700 : 540) + jitter(60), 320, 820);
  const dashCooldown = clamp(1.5 - (traits.fast ? 0.35 : 0) + (difficulty - 3) * 0.06 + jitter(0.12), 0.8, 2.2);
  const hazardCount = clamp(Math.round(3 + difficulty + (traits.hazard ? 3 : 0) + jitter(1.2)), 2, 12);
  const timeLimit = clamp(
    Math.round(75 - difficulty * 5 + (traits.long ? 20 : 0) - (traits.fast ? 10 : 0) + jitter(6)),
    30,
    120,
  );
  const world = clamp(
    Math.round(1500 + (traits.vast ? 300 : 0) - (traits.tiny ? 320 : 0) + jitter(120)),
    1100,
    1900,
  );
  const bpm = clamp(Math.round(94 + difficulty * 7 + (traits.fast ? 12 : 0) + jitter(6)), 70, 160);
  const root = clamp(
    Math.round([174.6, 196, 220, 246.9, 261.6][clamp(difficulty, 1, 5) - 1] + jitter(8)),
    110,
    330,
  );

  return {
    waves,
    shardTarget,
    playerHp,
    playerSpeed,
    enemyRate,
    fireInterval,
    fireRange,
    dashCooldown,
    hazardCount,
    timeLimit,
    world,
    bpm,
    root,
    enemyMix: enemyMixFor(traits, difficulty, seed),
    traits,
  };
}

function makeTitle(source, seed, genre) {
  const rng = mulberry32((seed >>> 0) ^ 0x51ed270b);
  for (const word of Object.keys(KEYWORD_WORDS)) {
    if (hasPhrase(source, word)) {
      const base = `${pick(TITLE_A, seed)} ${KEYWORD_WORDS[word]}`;
      return rng() < 0.45 ? `${base} ${pick(TITLE_C, seed >> 7)}` : base;
    }
  }
  return `${pick(TITLE_A, seed)} ${pick(TITLE_B[genre] ?? TITLE_B.arena, seed >> 5)}`;
}

function makeTagline(genre, seed, waves, shards, traits = {}) {
  const arena = [
    `${waves} waves. One spark of light. Hold the line.`,
    `They keep coming. Your dash is the only mercy.`,
    `Survive ${waves} pushes and the arena goes quiet.`,
    `Every wave gets louder. Stay moving, stay lit.`,
  ];
  const harvest = [
    `Gather ${shards} shards before the dark closes in.`,
    `Every shard hums. Every shadow listens.`,
    `Collect ${shards} fragments, keep moving, stay whole.`,
    `The field is generous. The hazards are not.`,
  ];
  if (traits.horde) arena.push(`They arrive in numbers. You are one light against the swarm.`);
  if (traits.boss) arena.push(`Something heavy is walking toward you. Make every shot count.`);
  if (traits.hazard) harvest.push(`Shards glitter between the traps. Thread the gap.`);
  if (traits.fast) (genre === "harvest" ? harvest : arena).push(`No time to think. Speed is the whole game.`);
  return pick(genre === "harvest" ? harvest : arena, seed >> 3);
}

function normalizeMix(input, fallback) {
  const source = input && typeof input === "object" ? input : {};
  const chaser = clamp(Number(source.chaser ?? fallback.chaser), 0, 1);
  const sprinter = clamp(Number(source.sprinter ?? fallback.sprinter), 0, 1);
  const brute = clamp(Number(source.brute ?? fallback.brute), 0, 1);
  const total = chaser + sprinter + brute || 1;
  return {
    chaser: Math.round((chaser / total) * 1000) / 1000,
    sprinter: Math.round((sprinter / total) * 1000) / 1000,
    brute: Math.round((brute / total) * 1000) / 1000,
  };
}

export function sanitizeBlueprint(input = {}) {
  const prompt = text(input.prompt, 400);
  const source = prompt.toLowerCase();

  const genre = GENRES.some((g) => g.id === input.genre)
    ? input.genre
    : firstHint(source, GENRE_HINTS) || "arena";
  const artStyle = ART_STYLES.some((s) => s.id === input.artStyle)
    ? input.artStyle
    : firstHint(source, STYLE_HINTS) || "neon";
  const dimension = DIMENSIONS.some((d) => d.id === input.dimension)
    ? input.dimension
    : firstHint(source, DIMENSION_HINTS) || "2.5d";

  const hinted = Number(firstHint(source, DIFFICULTY_HINTS) || 3);
  const difficulty = clamp(Math.round(input.difficulty ?? hinted), 1, 5);
  const seed = clamp(Math.round(input.seed ?? hashString(prompt || input.title || "mungil")), 0, 1e9);

  const tuning = tuningFor({ prompt, difficulty, seed });
  const waves = clamp(Math.round(input.waves ?? tuning.waves), 3, 12);
  const shardTarget = clamp(Math.round(input.shardTarget ?? tuning.shardTarget), 8, 30);
  const playerHp = clamp(Math.round(input.playerHp ?? tuning.playerHp), 2, 10);
  const playerSpeed = clamp(input.playerSpeed ?? tuning.playerSpeed, 0.7, 1.6);
  const enemyRate = clamp(input.enemyRate ?? tuning.enemyRate, 0.4, 2.6);
  const fireInterval = clamp(input.fireInterval ?? tuning.fireInterval, 0.22, 0.9);
  const fireRange = clamp(input.fireRange ?? tuning.fireRange, 320, 820);
  const dashCooldown = clamp(input.dashCooldown ?? tuning.dashCooldown, 0.8, 2.2);
  const hazardCount = clamp(Math.round(input.hazardCount ?? tuning.hazardCount), 2, 12);
  const timeLimit = clamp(Math.round(input.timeLimit ?? tuning.timeLimit), 30, 120);
  const world = clamp(Math.round(input.world ?? tuning.world), 1100, 1900);

  return {
    v: 2,
    title: text(input.title, 48) || makeTitle(source, seed, genre),
    tagline:
      text(input.tagline, 110) || makeTagline(genre, seed, waves, shardTarget, tuning.traits),
    prompt,
    genre,
    dimension,
    artStyle,
    seed,
    difficulty,
    waves,
    shardTarget,
    playerHp,
    playerSpeed,
    enemyRate,
    fireInterval,
    fireRange,
    dashCooldown,
    hazardCount,
    timeLimit,
    world,
    enemyMix: normalizeMix(input.enemyMix, tuning.enemyMix),
    palette: variantPalette(artStyle, seed),
    mechanics: {
      dash: true,
      shoot: genre === "arena",
      pickups: true,
      hazards: genre === "harvest",
    },
    audio: {
      bpm: clamp(Math.round(input.audio?.bpm ?? tuning.bpm), 70, 160),
      root: clamp(Math.round(input.audio?.root ?? tuning.root), 110, 330),
    },
  };
}

export function buildBlueprint(prompt = "", overrides = {}) {
  // "Auto" arrives as an empty string (and 0 for difficulty): drop it so the
  // prompt's own hint wins.
  const explicit = Object.fromEntries(
    Object.entries(overrides).filter(([key, value]) => {
      if (value === "" || value === undefined || value === null) return false;
      if (key === "difficulty" && Number(value) === 0) return false;
      return true;
    }),
  );
  return sanitizeBlueprint({ ...explicit, prompt });
}

// A forge is a build with a brand new seed: same words, different world.
export function forgeBlueprint(prompt = "", overrides = {}) {
  return buildBlueprint(prompt, { ...overrides, seed: freshSeed() });
}

export function parsePrompt(prompt = "", overrides = {}) {
  const bp = buildBlueprint(prompt, overrides);
  return {
    genre: bp.genre,
    artStyle: bp.artStyle,
    dimension: bp.dimension,
    difficulty: bp.difficulty,
    seed: bp.seed,
    waves: bp.waves,
    shardTarget: bp.shardTarget,
    title: bp.title,
    tagline: bp.tagline,
  };
}

export const STARTER_BLUEPRINTS = [
  buildBlueprint("neon arena where I dodge zombies and fire light", { genre: "arena", artStyle: "neon", dimension: "2.5d", difficulty: 3, seed: 8123, title: "Neon Vanguard" }),
  buildBlueprint("cozy pixel harvest, gather glowing fruit in a forest", { genre: "harvest", artStyle: "pixel", dimension: "2d", difficulty: 2, seed: 4471, title: "Grove Run" }),
  buildBlueprint("clay arena boss fight, heavy hits, small hero", { genre: "arena", artStyle: "clay", dimension: "3d", difficulty: 4, seed: 9917, title: "Clay Bulwark" }),
];

export function dimensionTilt(dimension) {
  return DIMENSIONS.find((d) => d.id === dimension)?.tilt ?? 0.76;
}

// Compact share encoding so an unsaved build travels inside the URL itself.
export function encodeBlueprint(blueprint) {
  if (typeof btoa === "undefined") return "";
  try {
    const json = encodeURIComponent(JSON.stringify(blueprint));
    const safe = json.replace(/%([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return btoa(safe);
  } catch {
    return "";
  }
}

export function decodeBlueprint(code) {
  if (typeof atob === "undefined" || !code) return null;
  try {
    const safe = atob(code);
    const json = decodeURIComponent(
      Array.from(safe)
        .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`)
        .join(""),
    );
    return sanitizeBlueprint(JSON.parse(json));
  } catch {
    return null;
  }
}