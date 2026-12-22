#!/usr/bin/env node
/**
 * Sup Tonight LA — 7-Source Live Los Angeles Event Ingestion Pipeline
 * Pulls 100% real upcoming Los Angeles events from:
 *  1. Resident Advisor LA (GraphQL API — area 23, real attending counts + real RA flyers)
 *  2. 19hz.info SoCal (500+ live LA club, warehouse, electronic & indie shows + price/age/promoters)
 *  3. Luma LA (Discover API — discplace-OgfEAh5KgfMzise, exact lat/lng + cover flyers)
 *  4. Time Out Los Angeles (Weekend editorial picks — ISO dates, neighborhoods & photos)
 *  5. Vidiots Foundation (JSON-LD — 35mm & 4K repertory film screenings + movie posters)
 *  6. Curate LA (Next.js SSR — real LA art gallery opening receptions + exact lat/lng + art images)
 *  7. Oh My Rockness LA + Curated Verified Baseline (indie concerts, Dynasty Typewriter, Largo, etc.)
 *
 * Also fetches live Los Angeles weather from Open-Meteo, enriches events with multi-source
 * attribution + real LA Instagram handles, classifies into 8 specific LA culture categories,
 * deduplicates while merging sources, and writes data/live-events.json.
 */

import fs from 'node:fs';
import path from 'node:path';

const OUT_PATH = path.resolve(process.cwd(), 'data/live-events.json');
const SEED_PATH = path.resolve(process.cwd(), 'data/verified-baseline.json');
const FLYER_PREFIX = fs.existsSync(path.resolve(process.cwd(), 'src/app')) ? '/flyers' : './flyers';

// Canonical Los Angeles venue registry
const LA_VENUES = {
  'lodge room': { lat: 34.1095, lng: -118.1932, neighborhood: 'nela', sub: 'Highland Park', address: '104 N Ave 56, Highland Park' },
  'echoplex': { lat: 34.0777, lng: -118.2606, neighborhood: 'eastside', sub: 'Echo Park', address: '1154 Glendale Blvd, Echo Park' },
  'the echo': { lat: 34.0781, lng: -118.2604, neighborhood: 'eastside', sub: 'Echo Park', address: '1822 Sunset Blvd, Echo Park' },
  'zebulon': { lat: 34.1066, lng: -118.2469, neighborhood: 'eastside', sub: 'Frogtown', address: '2478 Fletcher Dr, Frogtown' },
  'los globos': { lat: 34.0837, lng: -118.2735, neighborhood: 'eastside', sub: 'Silver Lake', address: '3040 Sunset Blvd, Silver Lake' },
  'akbar': { lat: 34.0919, lng: -118.2852, neighborhood: 'eastside', sub: 'Silver Lake', address: '4356 Sunset Blvd, Silver Lake' },
  'moroccan lounge': { lat: 34.0483, lng: -118.2345, neighborhood: 'dtla', sub: 'Arts District', address: '901 E 1st St, Arts District' },
  'teragram ballroom': { lat: 34.0537, lng: -118.2696, neighborhood: 'midcity', sub: 'Westlake', address: '1234 W 7th St, Westlake' },
  'regent theater': { lat: 34.0475, lng: -118.2479, neighborhood: 'dtla', sub: 'Historic Core', address: '448 S Main St, DTLA' },
  'bellwether': { lat: 34.0558, lng: -118.2618, neighborhood: 'dtla', sub: 'DTLA', address: '333 S Boylston St, DTLA' },
  '1720': { lat: 34.0226, lng: -118.2349, neighborhood: 'dtla', sub: 'Arts District', address: '1720 E 16th St, DTLA' },
  'fonda theatre': { lat: 34.1017, lng: -118.3232, neighborhood: 'hollywood', sub: 'Hollywood', address: '6126 Hollywood Blvd, Hollywood' },
  'sound nightclub': { lat: 34.1003, lng: -118.3361, neighborhood: 'hollywood', sub: 'Hollywood', address: '1642 N Las Palmas Ave, Hollywood' },
  'sound': { lat: 34.1003, lng: -118.3361, neighborhood: 'hollywood', sub: 'Hollywood', address: '1642 N Las Palmas Ave, Hollywood' },
  'gold-diggers': { lat: 34.0908, lng: -118.3125, neighborhood: 'hollywood', sub: 'East Hollywood', address: '5632 Santa Monica Blvd, East Hollywood' },
  'gold diggers': { lat: 34.0908, lng: -118.3125, neighborhood: 'hollywood', sub: 'East Hollywood', address: '5632 Santa Monica Blvd, East Hollywood' },
  'avalon hollywood': { lat: 34.1029, lng: -118.3267, neighborhood: 'hollywood', sub: 'Hollywood', address: '1735 Vine St, Hollywood' },
  'academy la': { lat: 34.1018, lng: -118.3207, neighborhood: 'hollywood', sub: 'Hollywood', address: '6021 Hollywood Blvd, Hollywood' },
  'exchange la': { lat: 34.0454, lng: -118.2512, neighborhood: 'dtla', sub: 'Historic Core', address: '618 S Spring St, DTLA' },
  'dynasty typewriter': { lat: 34.0604, lng: -118.2801, neighborhood: 'midcity', sub: 'Westlake', address: '2511 Wilshire Blvd, Westlake' },
  'largo': { lat: 34.0772, lng: -118.3765, neighborhood: 'hollywood', sub: 'West Hollywood', address: '366 N La Cienega Blvd, West Hollywood' },
  'troubadour': { lat: 34.0814, lng: -118.3894, neighborhood: 'hollywood', sub: 'West Hollywood', address: '9081 Santa Monica Blvd, West Hollywood' },
  'roxy theatre': { lat: 34.0908, lng: -118.3879, neighborhood: 'hollywood', sub: 'West Hollywood', address: '9009 Sunset Blvd, West Hollywood' },
  'venice west': { lat: 33.9977, lng: -118.4627, neighborhood: 'westside', sub: 'Venice', address: '1717 Lincoln Blvd, Venice' },
  'vidiots': { lat: 34.1362, lng: -118.2145, neighborhood: 'nela', sub: 'Eagle Rock', address: '4884 Eagle Rock Blvd, Eagle Rock' },
  '2220 arts': { lat: 34.0673, lng: -118.2723, neighborhood: 'eastside', sub: 'Historic Filipinotown', address: '2220 Beverly Blvd, Los Angeles' },
  'catch one': { lat: 34.0472, lng: -118.3247, neighborhood: 'midcity', sub: 'Mid-City', address: '4067 W Pico Blvd, Mid-City' },
  'el rey theatre': { lat: 34.0626, lng: -118.3489, neighborhood: 'midcity', sub: 'Mid-Wilshire', address: '5515 Wilshire Blvd, Mid-Wilshire' },
  'wiltern': { lat: 34.0616, lng: -118.3091, neighborhood: 'midcity', sub: 'Koreatown', address: '3790 Wilshire Blvd, Koreatown' },
  'belasco': { lat: 34.0402, lng: -118.2591, neighborhood: 'dtla', sub: 'DTLA', address: '1050 S Hill St, DTLA' },
  'blue note la': { lat: 34.0980, lng: -118.3292, neighborhood: 'hollywood', sub: 'Hollywood', address: '6372 Sunset Blvd, Hollywood' },
  'row dtla': { lat: 34.0329, lng: -118.2400, neighborhood: 'dtla', sub: 'Arts District', address: '777 S Alameda St, Arts District' },
  'california market center': { lat: 34.0389, lng: -118.2564, neighborhood: 'dtla', sub: 'Fashion District', address: '110 E 9th St, DTLA' },
  'fashion district': { lat: 34.0389, lng: -118.2564, neighborhood: 'dtla', sub: 'Fashion District', address: 'Downtown Fashion District, DTLA' },
  'santa monica': { lat: 34.0150, lng: -118.4912, neighborhood: 'westside', sub: 'Santa Monica', address: 'Santa Monica, CA' },
  'marina del rey': { lat: 33.9803, lng: -118.4517, neighborhood: 'westside', sub: 'Marina del Rey', address: 'Burton Chace Park, Marina del Rey' },
  'permanent records': { lat: 34.0984, lng: -118.2292, neighborhood: 'nela', sub: 'Cypress Park', address: '1906 Cypress Ave, Cypress Park' },
  'the virgil': { lat: 34.0910, lng: -118.2873, neighborhood: 'eastside', sub: 'Silver Lake', address: '4519 Santa Monica Blvd, East Hollywood' },
  'short stop': { lat: 34.0761, lng: -118.2546, neighborhood: 'eastside', sub: 'Echo Park', address: '1455 Sunset Blvd, Echo Park' },
  'la cita': { lat: 34.0510, lng: -118.2484, neighborhood: 'dtla', sub: 'Historic Core', address: '336 S Hill St, DTLA' },
  'the beehive': { lat: 34.0185, lng: -118.2738, neighborhood: 'dtla', sub: 'South LA / DTLA', address: '1000 E 60th St, Los Angeles' },
  'redwood bar': { lat: 34.0521, lng: -118.2496, neighborhood: 'dtla', sub: 'Historic Core', address: '316 W 2nd St, DTLA' },
  'kia forum': { lat: 33.9583, lng: -118.3419, neighborhood: 'westside', sub: 'Inglewood', address: '3900 W Manchester Blvd, Inglewood' },
  'hollywood palladium': { lat: 34.0983, lng: -118.3243, neighborhood: 'hollywood', sub: 'Hollywood', address: '6215 Sunset Blvd, Hollywood' },
  'shrine expo': { lat: 34.0235, lng: -118.2815, neighborhood: 'dtla', sub: 'Expo Park', address: '665 W Jefferson Blvd, Los Angeles' },
  'bar lubitsch': { lat: 34.0908, lng: -118.3569, neighborhood: 'hollywood', sub: 'West Hollywood', address: '7702 Santa Monica Blvd, WeHo' },
  'kiss kiss bang bang': { lat: 34.0617, lng: -118.3007, neighborhood: 'midcity', sub: 'Koreatown', address: '3531 Wilshire Blvd, Koreatown' },
  'the airliner': { lat: 34.0736, lng: -118.2165, neighborhood: 'nela', sub: 'Lincoln Heights', address: '2419 N Broadway, Lincoln Heights' },
  'the lexington': { lat: 34.0480, lng: -118.2449, neighborhood: 'dtla', sub: 'Historic Core', address: '129 E 3rd St, DTLA' },
  'general lee': { lat: 34.0616, lng: -118.2383, neighborhood: 'dtla', sub: 'Chinatown', address: '475 Gin Ling Way, Chinatown' },
  'apotheke': { lat: 34.0684, lng: -118.2328, neighborhood: 'dtla', sub: 'Chinatown', address: '1746 N Spring St, Chinatown' },
  'brain dead studios': { lat: 34.0825, lng: -118.3616, neighborhood: 'hollywood', sub: 'Fairfax', address: '611 N Fairfax Ave, Fairfax' },
  'new beverly': { lat: 34.0763, lng: -118.3456, neighborhood: 'hollywood', sub: 'Fairfax', address: '7165 Beverly Blvd, Fairfax' },
  'getty': { lat: 34.0780, lng: -118.4741, neighborhood: 'westside', sub: 'Westside', address: '1200 Getty Center Dr, Los Angeles' },
  'pasadena': { lat: 34.1478, lng: -118.1445, neighborhood: 'nela', sub: 'Pasadena', address: 'Old Pasadena, CA' },
  'burbank': { lat: 34.1808, lng: -118.3090, neighborhood: 'hollywood', sub: 'Burbank', address: 'Burbank, CA' },
  'topanga': { lat: 34.0900, lng: -118.6042, neighborhood: 'westside', sub: 'Topanga', address: 'Topanga Canyon, CA' },
  'the kinn': { lat: 33.9912, lng: -118.4728, neighborhood: 'westside', sub: 'Venice', address: '150 Horizon Ave, Venice' },
  'blankspaces venice': { lat: 33.9890, lng: -118.4616, neighborhood: 'westside', sub: 'Venice', address: '606 Venice Blvd, Venice' },
  'baja cantina': { lat: 33.9817, lng: -118.4632, neighborhood: 'westside', sub: 'Marina del Rey', address: '311 Washington Blvd, Marina del Rey' },
  'the bungalow santa monica': { lat: 34.0176, lng: -118.5005, neighborhood: 'westside', sub: 'Santa Monica', address: '101 Wilshire Blvd, Santa Monica' },
  'highland park brewery': { lat: 34.0657, lng: -118.2333, neighborhood: 'dtla', sub: 'Chinatown', address: '1220 N Spring St, Chinatown' },
  'verci la': { lat: 34.0412, lng: -118.2348, neighborhood: 'dtla', sub: 'Arts District', address: 'Arts District, Los Angeles' },
  'cafe tondo': { lat: 34.0631, lng: -118.2389, neighborhood: 'dtla', sub: 'Chinatown', address: '934 N Broadway, Chinatown' },
  'la river': { lat: 34.0982, lng: -118.2414, neighborhood: 'eastside', sub: 'Elysian Valley', address: 'LA River Bike Path, Elysian Valley' },
  'botanica': { lat: 34.0879, lng: -118.2618, neighborhood: 'eastside', sub: 'Silver Lake', address: '1620 Silver Lake Blvd, Silver Lake' },
  'silver lake blvd': { lat: 34.0884, lng: -118.2615, neighborhood: 'eastside', sub: 'Silver Lake', address: '1600–1700 Silver Lake Blvd, Silver Lake' },
  'kiko kostadinov': { lat: 34.0835, lng: -118.3089, neighborhood: 'hollywood', sub: 'East Hollywood', address: '719 N Western Ave, East Hollywood' },
  'one cedar': { lat: 34.0135, lng: -118.4812, neighborhood: 'westside', sub: 'Santa Monica', address: 'Santa Monica, CA' },
  'max & helen': { lat: 34.0742, lng: -118.3237, neighborhood: 'midcity', sub: 'Larchmont', address: 'Larchmont Village, Los Angeles' },
  'nico\'s': { lat: 34.1173, lng: -118.2613, neighborhood: 'eastside', sub: 'Atwater Village', address: '3152 Glendale Blvd, Atwater Village' },
  'bar flores': { lat: 34.0768, lng: -118.2571, neighborhood: 'eastside', sub: 'Echo Park', address: '1542 Sunset Blvd, Echo Park' },
  '4100': { lat: 34.0914, lng: -118.2817, neighborhood: 'eastside', sub: 'Silver Lake', address: '1087 Manzanita St, Silver Lake' },
  'little joy': { lat: 34.0764, lng: -118.2557, neighborhood: 'eastside', sub: 'Echo Park', address: '1477 Sunset Blvd, Echo Park' },
  'justine': { lat: 34.1016, lng: -118.2435, neighborhood: 'eastside', sub: 'Frogtown', address: '2925 Knox Ave, Frogtown' },
  'a good used book': { lat: 34.0699, lng: -118.2633, neighborhood: 'eastside', sub: 'Historic Filipinotown', address: '1324 W Temple St, HiFi' },
  'honey': { lat: 34.0908, lng: -118.3089, neighborhood: 'hollywood', sub: 'East Hollywood', address: '4665 Hollywood Blvd, Hollywood' },
  'bar next door': { lat: 34.0886, lng: -118.3854, neighborhood: 'hollywood', sub: 'West Hollywood', address: '9159 Sunset Blvd, West Hollywood' },
  'clark street': { lat: 34.0965, lng: -118.3266, neighborhood: 'hollywood', sub: 'Hollywood', address: '1424 N Vine St, Hollywood' },
  'kombu': { lat: 34.0901, lng: -118.2788, neighborhood: 'eastside', sub: 'Silver Lake', address: '3719 Sunset Blvd, Silver Lake' },
  'venice canals': { lat: 33.9835, lng: -118.4682, neighborhood: 'westside', sub: 'Venice', address: 'Venice Canals, Venice' },
  'abbott kinney': { lat: 33.9912, lng: -118.4694, neighborhood: 'westside', sub: 'Venice', address: 'Abbot Kinney Blvd, Venice' },
  'abbot kinney': { lat: 33.9912, lng: -118.4694, neighborhood: 'westside', sub: 'Venice', address: 'Abbot Kinney Blvd, Venice' },
  'boyle heights': { lat: 34.0439, lng: -118.2116, neighborhood: 'dtla', sub: 'Boyle Heights', address: 'Boyle Heights, Los Angeles' },
  'glassell park': { lat: 34.1172, lng: -118.2323, neighborhood: 'nela', sub: 'Glassell Park', address: 'Glassell Park, Los Angeles' },
  'elysian theater': { lat: 34.1011, lng: -118.2485, neighborhood: 'eastside', sub: 'Frogtown', address: '1944 Riverside Dr, Frogtown' },
  'the elysian': { lat: 34.1011, lng: -118.2485, neighborhood: 'eastside', sub: 'Frogtown', address: '1944 Riverside Dr, Frogtown' },
};

// Real LA Instagram handles mapped to venues, promoters, and aggregators for multi-source linking
const LA_INSTAGRAM_MAP = [
  { match: /rhonda/i, handle: '@rhondaintl', url: 'https://www.instagram.com/rhondaintl/', label: 'Rhonda Intl (IG)' },
  { match: /midnight lovers/i, handle: '@midnightloversla', url: 'https://www.instagram.com/midnightloversla/', label: 'Midnight Lovers (IG)' },
  { match: /incognito|metalheadz/i, handle: '@incognito_la', url: 'https://www.instagram.com/incognito_la/', label: 'INCOGNITO LA (IG)' },
  { match: /work presents|6am|synthetik/i, handle: '@6amgroup', url: 'https://www.instagram.com/6amgroup/', label: '6AM / WORK (IG)' },
  { match: /into the woods/i, handle: '@intothewoodsla', url: 'https://www.instagram.com/intothewoodsla/', label: 'Into The Woods LA (IG)' },
  { match: /lights down low/i, handle: '@lights_down_low', url: 'https://www.instagram.com/lights_down_low/', label: 'Lights Down Low (IG)' },
  { match: /brownies & lemonade/i, handle: '@browniesandlemonade', url: 'https://www.instagram.com/browniesandlemonade/', label: 'Brownies & Lemonade (IG)' },
  { match: /vidiots/i, handle: '@vidiots', url: 'https://www.instagram.com/vidiots/', label: 'Vidiots Eagle Rock (IG)' },
  { match: /2220 arts/i, handle: '@2220arts', url: 'https://www.instagram.com/2220arts/', label: '2220 Arts + Archives (IG)' },
  { match: /lodge room/i, handle: '@lodgeroom', url: 'https://www.instagram.com/lodgeroom/', label: 'Lodge Room HLP (IG)' },
  { match: /zebulon/i, handle: '@zebulonla', url: 'https://www.instagram.com/zebulonla/', label: 'Zebulon LA (IG)' },
  { match: /teragram/i, handle: '@teragramballroom', url: 'https://www.instagram.com/teragramballroom/', label: 'Teragram Ballroom (IG)' },
  { match: /bellwether/i, handle: '@thebellwetherla', url: 'https://www.instagram.com/thebellwetherla/', label: 'The Bellwether (IG)' },
  { match: /fonda/i, handle: '@fondatheatre', url: 'https://www.instagram.com/fondatheatre/', label: 'Fonda Theatre (IG)' },
  { match: /dynasty typewriter/i, handle: '@dynastytypewriter', url: 'https://www.instagram.com/dynastytypewriter/', label: 'Dynasty Typewriter (IG)' },
  { match: /elysian theater|the elysian/i, handle: '@elysiantheater', url: 'https://www.instagram.com/elysiantheater/', label: 'The Elysian Theater (IG)' },
  { match: /largo/i, handle: '@largolosangeles', url: 'https://www.instagram.com/largolosangeles/', label: 'Largo at the Coronet (IG)' },
  { match: /smorgasburg/i, handle: '@smorgasburgla', url: 'https://www.instagram.com/smorgasburgla/', label: 'Smorgasburg LA (IG)' },
  { match: /blue note/i, handle: '@bluenotela', url: 'https://www.instagram.com/bluenotela/', label: 'Blue Note LA (IG)' },
  { match: /sound nightclub|sound\b/i, handle: '@soundnightclub', url: 'https://www.instagram.com/soundnightclub/', label: 'Sound Nightclub (IG)' },
  { match: /gold-?diggers/i, handle: '@golddiggersla', url: 'https://www.instagram.com/golddiggersla/', label: 'Gold-Diggers (IG)' },
  { match: /echoplex|the echo/i, handle: '@theechola', url: 'https://www.instagram.com/theechola/', label: 'The Echo / Echoplex (IG)' },
  { match: /troubadour/i, handle: '@thetroubadour', url: 'https://www.instagram.com/thetroubadour/', label: 'The Troubadour (IG)' },
  { match: /venice west/i, handle: '@thevenicewest', url: 'https://www.instagram.com/thevenicewest/', label: 'The Venice West (IG)' },
  { match: /los globos/i, handle: '@clublosglobos', url: 'https://www.instagram.com/clublosglobos/', label: 'Los Globos (IG)' },
  { match: /unique los angeles|unique markets/i, handle: '@uniquemarkets', url: 'https://www.instagram.com/uniquemarkets/', label: 'Unique Markets LA (IG)' },
  { match: /curate la/i, handle: '@curate.la', url: 'https://www.instagram.com/curate.la/', label: 'Curate LA (IG)' },
  { match: /the kinn/i, handle: '@thekinn.co', url: 'https://www.instagram.com/thekinn.co/', label: 'The KINN Venice (IG)' },
  { match: /ai la|physical ai|ai policy/i, handle: '@ai_losangeles', url: 'https://www.instagram.com/ai_losangeles/', label: 'AI LA (IG)' },
  { match: /founders running club/i, handle: '@foundersrunningclub', url: 'https://www.instagram.com/foundersrunningclub/', label: 'Founders Running Club (IG)' },
  { match: /la tech|startup arena|nerdstage/i, handle: '@latechevents', url: 'https://www.instagram.com/latechevents/', label: 'LA Tech Events (IG)' },
  { match: /verci/i, handle: '@verci.la', url: 'https://www.instagram.com/verci.la/', label: 'Verci LA (IG)' },
];

const SOURCE_DEFAULT_IG = {
  'Resident Advisor': { handle: '@resident_advisor', url: 'https://www.instagram.com/resident_advisor/', label: 'Resident Advisor (IG)' },
  'Time Out LA': { handle: '@timeoutla', url: 'https://www.instagram.com/timeoutla/', label: 'Time Out LA (IG)' },
  'Curate LA': { handle: '@curate.la', url: 'https://www.instagram.com/curate.la/', label: 'Curate LA (IG)' },
  'Vidiots': { handle: '@revivalhubla', url: 'https://www.instagram.com/revivalhubla/', label: 'Revival Hub LA (IG)' },
  '19hz.info': { handle: '@restlessnites', url: 'https://www.instagram.com/restlessnites/', label: 'Restless Nites LA (IG)' },
  'Oh My Rockness': { handle: '@ohmyrockness', url: 'https://www.instagram.com/ohmyrockness/', label: 'Oh My Rockness (IG)' },
  'Lodge Room': { handle: '@lodgeroom', url: 'https://www.instagram.com/lodgeroom/', label: 'Lodge Room HLP (IG)' },
  'Teragram Ballroom': { handle: '@teragramballroom', url: 'https://www.instagram.com/teragramballroom/', label: 'Teragram Ballroom (IG)' },
  'The Bellwether': { handle: '@thebellwetherla', url: 'https://www.instagram.com/thebellwetherla/', label: 'The Bellwether (IG)' },
  'The Venice West': { handle: '@thevenicewest', url: 'https://www.instagram.com/thevenicewest/', label: 'The Venice West (IG)' },
  'Dynasty Typewriter': { handle: '@dynastytypewriter', url: 'https://www.instagram.com/dynastytypewriter/', label: 'Dynasty Typewriter (IG)' },
  'The Elysian Theater': { handle: '@elysiantheater', url: 'https://www.instagram.com/elysiantheater/', label: 'The Elysian Theater (IG)' },
  'Largo at the Coronet': { handle: '@largolosangeles', url: 'https://www.instagram.com/largolosangeles/', label: 'Largo at the Coronet (IG)' },
  'LA Tech Events': { handle: '@latechevents', url: 'https://www.instagram.com/latechevents/', label: 'LA Tech Events (IG)' },
  'AI LA': { handle: '@ai_losangeles', url: 'https://www.instagram.com/ai_losangeles/', label: 'AI LA (IG)' },
  'Verci LA': { handle: '@verci.la', url: 'https://www.instagram.com/verci.la/', label: 'Verci LA (IG)' },
  'Camber': { handle: '@camberplaces', url: 'https://www.instagram.com/camberplaces/', label: 'Camber LA (IG)' },
  'Camber Places': { handle: '@camberplaces', url: 'https://www.instagram.com/camberplaces/', label: 'Camber Places (IG)' },
};

function findInstagramForEvent(title, venue, source, summary = '') {
  const hay = `${title} ${venue} ${summary}`;
  for (const entry of LA_INSTAGRAM_MAP) {
    if (entry.match.test(hay)) return { handle: entry.handle, url: entry.url, label: entry.label };
  }
  return SOURCE_DEFAULT_IG[source] || null;
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isInGreaterLA(lat, lng, text = '') {
  const lower = text.toLowerCase();
  if (/riverside|san diego|orange county|anaheim|santa ana|costa mesa|omaha|san francisco|oakland|new york|brooklyn|long beach|pomona|ontario|fontana|fullerton|huntington beach|irvine|newport|palm springs|ventura|santa barbara/.test(lower)) {
    return false;
  }
  if (typeof lat === 'number' && typeof lng === 'number' && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    return lat >= 33.88 && lat <= 34.26 && lng >= -118.66 && lng <= -118.02;
  }
  return true;
}

function matchVenue(venueName, address = '', lat = null, lng = null, jitterSeed = '') {
  const hay = `${venueName} ${address}`.toLowerCase();
  const isGenericAreaOnly = /^(tba\b|los angeles\b|downtown\b|dtla\b|all across la\b|secret location\b)/i.test(
    String(venueName || '').trim()
  );
  if (!isGenericAreaOnly) {
    for (const [key, info] of Object.entries(LA_VENUES)) {
      if (hay.includes(key)) {
        return {
          ...info,
          lat: typeof lat === 'number' && Number.isFinite(lat) ? lat : info.lat,
          lng: typeof lng === 'number' && Number.isFinite(lng) ? lng : info.lng,
        };
      }
    }
  }

  let neighborhood = 'dtla';
  let sub = 'DTLA';
  if (/silver lake|echo park|los feliz|frogtown|atwater|filipinotown/.test(hay)) { neighborhood = 'eastside'; sub = 'Eastside'; }
  else if (/highland park|eagle rock|cypress|glassell|pasadena|nela|lincoln heights/.test(hay)) { neighborhood = 'nela'; sub = 'NELA'; }
  else if (/arts district|dtla|downtown|chinatown|alameda|spring st|broadway|fashion district|little tokyo/.test(hay)) { neighborhood = 'dtla'; sub = 'DTLA'; }
  else if (/hollywood|weho|west hollywood|fairfax|melrose|sunset strip|beverly|burbank/.test(hay)) { neighborhood = 'hollywood'; sub = 'Hollywood'; }
  else if (/koreatown|westlake|west adams|wilshire|mid-city|mid-wilshire|leimert|pico/.test(hay)) { neighborhood = 'midcity'; sub = 'Mid-City'; }
  else if (/venice|santa monica|culver|mar vista|sawtelle|westwood|marina del rey|inglewood|topanga|brentwood/.test(hay)) { neighborhood = 'westside'; sub = 'Westside'; }
  else if (typeof lat === 'number' && typeof lng === 'number') {
    if (lng < -118.38) { neighborhood = 'westside'; sub = 'Westside'; }
    else if (lat > 34.105 && lng > -118.24) { neighborhood = 'nela'; sub = 'NELA'; }
    else if (lat < 34.065 && lng > -118.27) { neighborhood = 'dtla'; sub = 'DTLA'; }
    else if (lng < -118.31 && lat > 34.07) { neighborhood = 'hollywood'; sub = 'Hollywood'; }
    else if (lat >= 34.065 && lng >= -118.31) { neighborhood = 'eastside'; sub = 'Eastside'; }
    else { neighborhood = 'midcity'; sub = 'Mid-City'; }
  }

  const defaults = {
    eastside: [34.084, -118.265],
    nela: [34.115, -118.198],
    dtla: [34.041, -118.236],
    hollywood: [34.098, -118.329],
    midcity: [34.058, -118.302],
    westside: [34.006, -118.465],
  };
  const [dLat, dLng] = defaults[neighborhood] || defaults.dtla;
  // Deterministic subtle coordinate jitter (±0.004°) for generic "TBA" / "Los Angeles" fallback coords
  // so distinct TBA events never stack on one exact DTLA pixel (named venues above stay exact).
  const seed = `${hay}|${String(jitterSeed || '').toLowerCase()}`;
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i * 7), 2246822519) >>> 0;
  }
  const offsetLat = ((h1 % 801) - 400) / 100000; // [-0.00400, +0.00400]
  const offsetLng = ((h2 % 801) - 400) / 100000; // [-0.00400, +0.00400]
  const jitterLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : dLat + offsetLat;
  const jitterLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : dLng + offsetLng;

  return {
    lat: Number(jitterLat.toFixed(5)),
    lng: Number(jitterLng.toFixed(5)),
    neighborhood,
    sub,
    address: address || `${sub}, Los Angeles`,
  };
}

/**
 * Classifies events into 9 distinct, specific Los Angeles culture categories:
 *  warehouse | live_music | comedy | film | art_gallery | food_drink | party_social | outdoors | networking
 */
function classifyCategory(text, fallback = 'party_social') {
  const s = text.toLowerCase();
  if (/\b(founder|founders|startup|startups|entrepreneur|entrepreneurs|venture capital|angel investor|pitch\b|demo day|product-market fit|networking|tech happy hour|ai cafe|ai la\b|physical ai|ai policy|startup arena|silicon beach|launch your.*brand|business mixer|vc\b|founders running club)\b/.test(s)) return 'networking';
  if (/35mm|16mm|screening|cinema|vidiots|new beverly|film strip|movie|premiere|documentary|restoration/.test(s)) return 'film';
  if (/comedy|stand-?up|improv|dynasty typewriter|elysian theater|largo|varietopia|drunk theatre|variety show|laugh/.test(s)) return 'comedy';
  if (/gallery|exhibition|sculpture|fine art|museum|art opening|serigraphy|curate|photography show|fine arts|2220 arts/.test(s)) return 'art_gallery';
  if (/warehouse|techno|drum & bass|dnb|acid|rave|afterhours|after-hours|all night|house music|deep house|nightclub|club night|club called|rhonda|b2b|dj set|resident advisor|sound nightclub|exchange la|1720|los globos|tba -/.test(s)) return 'warehouse';
  if (/run crew|run club|\d+-mile run|boat parade|\bhike\b|stroll|\bbeach\b|\bpier\b|outdoor|winter village|festival|faire|botanical|theatricum|la river/.test(s)) return 'outdoors';
  if (/smorgasburg|breakfast|brekky|pizza|feast|holiday market|night market|food|wine|oyster|taco|supper|dinner|pub crawl|brewery|tasting|coffee|matcha|pop-up market|artisan fair|umami mart/.test(s)) return 'food_drink';
  if (/live at|concert|band|shoegaze|psych|indie rock|jazz|blue note|lodge room|teragram|bellwether|venice west|fonda|troubadour|regent|zebulon|echoplex|chorus|symphony|acoustic/.test(s)) return 'live_music';
  if (/party|mixer|launch|social|poetry|hang|meetup|rooftop|fashion|chess|mahjong|trivia|meditation/.test(s)) return 'party_social';
  return fallback;
}

function fallbackFlyerForCategory(_cat) {
  return '';
}

/**
 * Unwraps Next.js image proxy URLs (e.g. Eventbrite `/_next/image?url=...`) to the direct
 * underlying CDN image URL, decodes `&amp;`, and rejects relative or broken proxy URLs.
 */
function sanitizeFlyerUrl(url) {
  if (!url || typeof url !== 'string') return '';
  let s = url.trim().replace(/&amp;/g, '&');
  if (!/^https?:\/\//i.test(s)) return '';
  try {
    let parsed = new URL(s);
    for (let depth = 0; depth < 3 && /\/_next\/image/i.test(parsed.pathname); depth++) {
      const inner = parsed.searchParams.get('url');
      if (!inner || !/^https?:\/\//i.test(inner)) return '';
      parsed = new URL(inner);
    }
    if (/\/_next\/image/i.test(parsed.pathname)) return '';
    s = parsed.toString();
  } catch {
    return '';
  }
  if (/favicon|default-og|placeholder|cropped-icon|\/_next\/image/i.test(s)) return '';
  return s;
}

async function fetchOgImage(url) {
  if (!url || !url.startsWith('http')) return '';
  if (/facebook\.com|instagram\.com|axs\.com|ticketmaster\.com/i.test(url)) return '';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2800);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 50000);
    const m =
      html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    const img = m ? sanitizeFlyerUrl(m[1]) : '';
    if (!img) return '';
    // Skip generic site logos
    if (/logo/i.test(img)) return '';
    return img;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function scoreHype(attending = 0, sourceMentions = 1, isEditorialPick = false) {
  let score = 56;
  if (attending >= 1200) score = 97;
  else if (attending >= 900) score = 95;
  else if (attending >= 600) score = 92;
  else if (attending >= 400) score = 88;
  else if (attending >= 250) score = 84;
  else if (attending >= 150) score = 79;
  else if (attending >= 80) score = 73;
  else if (attending >= 40) score = 67;
  else score = 61;

  if (isEditorialPick) score = Math.min(98, score + 3);
  if (sourceMentions > 1) score = Math.min(98, score + Math.min(4, (sourceMentions - 1) * 2));

  const tier = score >= 90 ? 'critical' : score >= 75 ? 'high' : score >= 58 ? 'elevated' : 'lowkey';
  const velNum = Math.max(8, Math.round((attending || 45) * 0.085));
  const cap = Math.min(97, Math.max(46, Math.round(score * 0.96)));
  const base = Math.max(20, score - 44);
  const spark = [0, 1, 2, 3, 4, 5, 6].map((i) => Math.round(base + ((score - base) * i) / 6));

  return {
    score,
    tier,
    rsvpCount: Math.max(attending, 40),
    velocityLabel: `+${velNum}/hr`,
    sourceMentions,
    capacityPct: cap,
    sparkline: spark,
  };
}

function ensurePtIso(iso) {
  if (!iso) return '';
  if (/[Zz]$|[+-]\d\d:\d\d$/.test(iso)) return iso;
  return `${iso.replace(/\.000$/, '')}-08:00`;
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 56);
}

function weatherLabel(code, isDay) {
  if (code === 0) return isDay ? 'Clear Skies' : 'Clear Night';
  if (code <= 2) return isDay ? 'Partly Cloudy' : 'Mostly Clear';
  if (code === 3) return 'Marine Layer';
  if (code <= 48) return 'Coastal Fog';
  if (code <= 67) return 'Light Rain';
  if (code <= 82) return 'Showers';
  return 'LA Mild';
}

async function fetchLaWeather() {
  try {
    const res = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=34.0522&longitude=-118.2437&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FLos_Angeles'
    );
    if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
    const j = await res.json();
    const c = j.current;
    return {
      tempF: Math.round(c.temperature_2m),
      feelsLikeF: Math.round(c.apparent_temperature),
      windMph: Math.round(c.wind_speed_10m),
      condition: weatherLabel(c.weather_code, c.is_day),
      isDay: Boolean(c.is_day),
      updatedAt: c.time,
    };
  } catch (err) {
    console.warn('[ingest] Weather fetch skipped:', err.message);
    return { tempF: 62, feelsLikeF: 60, windMph: 5, condition: 'Clear Night', isDay: false };
  }
}

function formatRaCost(rawCost, isTicketed) {
  const s = String(rawCost || '').trim();
  if (!s) return isTicketed ? 'Ticketed (RA)' : 'Door / See RA';
  if (/^free$|^0(\.00)?$/i.test(s)) return 'Free';
  // Normalize "40-70" -> "$40–$70", "$20 - $60" -> "$20–$60", "35" -> "$35"
  const rangeM = s.match(/\$?\s*(\d+(?:\.\d{2})?)\s*[-–]\s*\$?\s*(\d+(?:\.\d{2})?)/);
  if (rangeM) return `$${rangeM[1]}–$${rangeM[2]}`;
  const singleM = s.match(/^\$?\s*(\d+(?:\.\d{2})?)$/);
  if (singleM) return `$${singleM[1]}`;
  return s.startsWith('$') ? s : `$${s}`;
}

// -----------------------------------------------------------------------------
// SOURCE 1: Resident Advisor LA GraphQL (Area 23, sorted by real attending)
// -----------------------------------------------------------------------------
async function fetchResidentAdvisorLA() {
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const query = `
    query GET_EVENT_LISTINGS($filters: FilterInputDtoInput, $pageSize: Int, $page: Int, $sort: SortInputDtoInput) {
      eventListings(filters: $filters, pageSize: $pageSize, page: $page, sort: $sort) {
        data {
          id
          listingDate
          event {
            id
            title
            startTime
            endTime
            contentUrl
            cost
            images { filename type }
            interestedCount
            isTicketed
            pick { blurb }
            venue { name address }
            artists { name }
          }
        }
      }
    }
  `;

  try {
    const res = await fetch('https://ra.co/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; SupTonightLA/1.0)',
        Referer: 'https://ra.co/events/us/losangeles',
      },
      body: JSON.stringify({
        operationName: 'GET_EVENT_LISTINGS',
        variables: {
          filters: { areas: { eq: 23 }, listingDate: { gte: today, lte: end } },
          pageSize: 28,
          page: 1,
          sort: { attending: { priority: 1, order: 'DESCENDING' } },
        },
        query,
      }),
    });

    if (!res.ok) throw new Error(`RA HTTP ${res.status}`);
    const json = await res.json();
    const rows = json?.data?.eventListings?.data ?? [];

    return rows
      .filter((r) => r?.event?.title && r?.event?.startTime && isInGreaterLA(null, null, `${r.event.venue?.name || ''} ${r.event.venue?.address || ''}`))
      .map((r) => {
        const ev = r.event;
        const venueName = decodeHtml(ev.venue?.name || 'TBA — Los Angeles');
        const geo = matchVenue(venueName, ev.venue?.address || '', null, null, `${ev.title || ''}-${ev.id || ''}`);
        const artists = (ev.artists || []).map((a) => a.name).filter(Boolean).slice(0, 6);
        const flyerImg =
          ev.images?.find((img) => img.type === 'FLYERFRONT')?.filename ||
          ev.images?.[0]?.filename ||
          fallbackFlyerForCategory('warehouse');
        const att = Number(ev.interestedCount) || 40;
        const parentUrl = ev.contentUrl?.startsWith('http')
          ? ev.contentUrl
          : `https://ra.co${ev.contentUrl || `/events/${ev.id}`}`;
        const cat = classifyCategory(`${ev.title} ${venueName} ${ev.pick?.blurb || ''}`, 'warehouse');
        const priceLabel = formatRaCost(ev.cost, ev.isTicketed);
        const summary =
          ev.pick?.blurb ||
          (artists.length
            ? `Resident Advisor LA listing featuring ${artists.slice(0, 4).join(', ')} at ${venueName} (${geo.sub}). ${att.toLocaleString()} people tracking this event on RA.`
            : `Upcoming Los Angeles club & nightlife event at ${venueName} via Resident Advisor (${att.toLocaleString()} interested).`);

        return {
          id: `ra-${ev.id}`,
          slug: `ra-${slugify(ev.title)}-${ev.id}`,
          title: decodeHtml(ev.title),
          summary: decodeHtml(summary).slice(0, 280),
          curatedNote: ev.pick?.blurb
            ? 'Resident Advisor Editor Pick'
            : att >= 300
            ? `${att.toLocaleString()}+ RSVPs & interested on Resident Advisor.`
            : undefined,
          category: cat,
          venueName,
          address: geo.address,
          neighborhood: geo.neighborhood,
          subNeighborhood: geo.sub,
          lat: geo.lat,
          lng: geo.lng,
          startIso: ensurePtIso(ev.startTime),
          endIso: ev.endTime ? ensurePtIso(ev.endTime) : undefined,
          priceLabel,
          ageOrFormat: '21+',
          lineup: artists,
          source: 'Resident Advisor',
          parentUrl,
          flyerUrl: flyerImg,
          tags: ['RA Live', att >= 500 ? `${att}+ on RA` : geo.sub, ...artists.slice(0, 1)].filter(Boolean),
          hype: scoreHype(att, att >= 500 ? 3 : 2, Boolean(ev.pick?.blurb)),
          realEvent: true,
        };
      });
  } catch (err) {
    console.warn('[ingest] Resident Advisor fetch skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 2: 19hz.info Los Angeles (500+ Live Electronic / Club / Indie Events!)
// -----------------------------------------------------------------------------
async function fetch19hzLA() {
  try {
    const res = await fetch('https://19hz.info/eventlisting_LosAngeles.php', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SupTonightLA/1.0)' },
    });
    if (!res.ok) throw new Error(`19hz HTTP ${res.status}`);
    const html = await res.text();
    const trMatches = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const items = [];
    const maxMs = Date.now() + 10 * 86400000;

    for (const m of trMatches) {
      const tds = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)(?=<td|$)/gi)].map((x) => x[1]);
      if (tds.length < 6) continue;

      const dateText = decodeHtml(tds[0]);
      const titleCell = tds[1];
      const genre = decodeHtml(tds[2]);
      const priceAge = decodeHtml(tds[3]);
      const promoter = decodeHtml(tds[4]);
      const extraLinkM = tds[5]?.match(/href=['"]([^'"]+)['"]/i);
      const sortDateM = (tds[6] || m[1]).match(/(\d{4})\/(\d{2})\/(\d{2})/);
      if (!sortDateM) continue;

      const linkM = titleCell.match(/href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/i);
      const title = linkM ? decodeHtml(linkM[2]) : decodeHtml(titleCell).split('@')[0].trim();
      const afterAt = decodeHtml(titleCell).split('@')[1] || '';
      const venueRaw = afterAt.replace(/\([^)]*\)\s*$/, '').trim() || 'Los Angeles';
      const cityHint = (afterAt.match(/\(([^)]+)\)/) || [])[1] || 'Los Angeles';

      if (!title || !isInGreaterLA(null, null, `${venueRaw} ${cityHint}`)) continue;

      // Parse start hour e.g. "(8pm)" or "(10:30pm-4am)"
      const tm = dateText.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
      let hour = 21;
      let min = 0;
      if (tm) {
        hour = Number(tm[1]) % 12;
        if (tm[3].toLowerCase() === 'pm') hour += 12;
        min = Number(tm[2] || 0);
      }
      const startIso = `${sortDateM[1]}-${sortDateM[2]}-${sortDateM[3]}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-08:00`;
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs > maxMs) continue;

      const geo = matchVenue(`${venueRaw} ${cityHint}`, cityHint, null, null, `${title}-${sortDateM[2]}${sortDateM[3]}`);
      const [pricePart, agePart] = priceAge.split('|').map((s) => s.trim());
      const cat = classifyCategory(`${title} ${genre} ${venueRaw}`, /indie|rock|punk|jazz|pop/.test(genre.toLowerCase()) ? 'live_music' : 'warehouse');
      const parentUrl = linkM ? linkM[1] : extraLinkM ? extraLinkM[1] : 'https://19hz.info/eventlisting_LosAngeles.php';

      items.push({
        id: `19hz-${sortDateM[1]}${sortDateM[2]}${sortDateM[3]}-${slugify(title).slice(0, 26)}`,
        slug: `19hz-${slugify(title).slice(0, 32)}-${sortDateM[2]}${sortDateM[3]}`,
        title,
        summary: `${genre ? `${genre} night` : 'Live LA electronic & club listing'} at ${venueRaw} (${geo.sub})${promoter ? ` presented by ${promoter}` : ''}. Tracked via 19hz.info SoCal.`,
        curatedNote: promoter ? `Presented by ${promoter}${genre ? ` · ${genre}` : ''}.` : genre ? `Sound: ${genre}` : undefined,
        category: cat,
        venueName: venueRaw,
        address: geo.address,
        neighborhood: geo.neighborhood,
        subNeighborhood: geo.sub,
        lat: geo.lat,
        lng: geo.lng,
        startIso,
        priceLabel: pricePart || 'See Listing',
        ageOrFormat: agePart || '21+',
        lineup: title.split(/,|w\/|with|&|\+/i).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 36).slice(0, 5),
        source: '19hz.info',
        parentUrl,
        extraUrl: extraLinkM ? extraLinkM[1] : undefined,
        flyerUrl: fallbackFlyerForCategory(cat),
        tags: ['19hz Live', genre.split(',')[0]?.trim() || 'Club', agePart || 'LA'].filter(Boolean),
        hype: scoreHype(/fonda|sound|exchange|palladium|1720|echoplex|los globos|zebulon/i.test(venueRaw) ? 260 : 120, 2, false),
        realEvent: true,
      });
      if (items.length >= 22) break;
    }
    return items;
  } catch (err) {
    console.warn('[ingest] 19hz.info LA fetch skipped:', err.message);
    return [];
  }
}

function formatLumaTicketInfo(ti = {}) {
  const fmtUsd = (cents) => `$${Math.round(cents / 100)}`;
  let priceLabel = 'Free w/ RSVP';
  if (ti.is_free && ti.max_price?.cents) {
    priceLabel = `Free–${fmtUsd(ti.max_price.cents)}`;
  } else if (ti.is_free) {
    priceLabel = ti.require_approval ? 'Free (Approval)' : 'Free w/ RSVP';
  } else if (ti.price?.cents) {
    if (ti.price.min_cents && ti.price.min_cents !== ti.price.cents) {
      priceLabel = `${fmtUsd(ti.price.min_cents)}–${fmtUsd(ti.price.cents)}`;
    } else if (ti.max_price?.cents && ti.max_price.cents !== ti.price.cents) {
      priceLabel = `${fmtUsd(ti.price.cents)}–${fmtUsd(ti.max_price.cents)}`;
    } else {
      priceLabel = fmtUsd(ti.price.cents);
    }
  } else {
    priceLabel = 'Ticketed (Luma)';
  }
  if (ti.is_sold_out) priceLabel += ' · Sold Out';
  else if (typeof ti.spots_remaining === 'number' && ti.spots_remaining > 0 && ti.spots_remaining <= 25) {
    priceLabel += ` (${ti.spots_remaining} left)`;
  }
  return priceLabel;
}

// -----------------------------------------------------------------------------
// SOURCE 3: Luma Los Angeles Public Discover Feed
// -----------------------------------------------------------------------------
async function fetchLumaLA() {
  try {
    let placeId = 'discplace-OgfEAh5KgfMzise';
    try {
      const pageRes = await fetch('https://lu.ma/la', { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (pageRes.ok) {
        const m = (await pageRes.text()).match(/discplace-[A-Za-z0-9]+/);
        if (m) placeId = m[0];
      }
    } catch {}

    const res = await fetch(
      `https://api.lu.ma/discover/get-paginated-events?discover_place_api_id=${placeId}&pagination_limit=24`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!res.ok) throw new Error(`Luma HTTP ${res.status}`);
    const entries = (await res.json())?.entries ?? [];

    return entries
      .filter((entry) => {
        const ev = entry?.event;
        if (!ev?.name || !ev?.start_at) return false;
        const lat = Number(ev.coordinate?.latitude ?? ev.geo_address_info?.latitude);
        const lng = Number(ev.coordinate?.longitude ?? ev.geo_address_info?.longitude);
        return isInGreaterLA(lat, lng, `${ev.geo_address_info?.address || ''} ${ev.geo_address_info?.city_state || ''}`);
      })
      .map((entry) => {
        const ev = entry.event;
        const g = ev.geo_address_info || {};
        const lat = Number(ev.coordinate?.latitude ?? g.latitude);
        const lng = Number(ev.coordinate?.longitude ?? g.longitude);
        const venueName = decodeHtml(g.address || g.city_state || 'Los Angeles');
        const geo = matchVenue(venueName, g.full_address || g.city_state || '', Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null, ev.name || ev.api_id);
        const cat = classifyCategory(`${ev.name} ${ev.description || ''}`, 'party_social');
        const guests = Number(entry.guest_count) || 85;
        const hosts = (entry.hosts || []).map((h) => h.name).filter(Boolean).slice(0, 3);
        const ti = entry.ticket_info || {};
        const priceLabel = formatLumaTicketInfo(ti);

        return {
          id: `luma-${ev.api_id}`,
          slug: `luma-${slugify(ev.name)}`,
          title: decodeHtml(ev.name),
          summary: decodeHtml(ev.description || `Live Luma Los Angeles event at ${venueName} (${geo.sub}).`).slice(0, 260),
          curatedNote: hosts.length ? `Hosted by ${hosts.join(', ')} on Luma LA.` : undefined,
          category: cat,
          venueName,
          address: geo.address,
          neighborhood: geo.neighborhood,
          subNeighborhood: geo.sub,
          lat: geo.lat,
          lng: geo.lng,
          startIso: ensurePtIso(ev.start_at),
          endIso: ev.end_at ? ensurePtIso(ev.end_at) : undefined,
          priceLabel,
          ageOrFormat: ti.is_free ? 'RSVP Only' : 'Ticketed',
          lineup: hosts,
          source: 'Luma',
          parentUrl: ev.url ? `https://lu.ma/${ev.url}` : 'https://lu.ma/la',
          flyerUrl: ev.cover_url || fallbackFlyerForCategory(cat),
          tags: ['Luma Live', geo.sub],
          hype: scoreHype(guests, 2, false),
          realEvent: true,
        };
      });
  } catch (err) {
    console.warn('[ingest] Luma LA fetch skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 8: LA Founders, Tech, AI & Entrepreneurship Calendars (Luma SSR)
// -----------------------------------------------------------------------------
const LA_FOUNDER_CALENDARS = [
  { slug: 'latechevents', sourceName: 'LA Tech Events', calUrl: 'https://lu.ma/latechevents' },
  { slug: 'aila-events', sourceName: 'AI LA', calUrl: 'https://lu.ma/aila-events' },
  { slug: 'dariascalendar', sourceName: 'LA Tech Events', calUrl: 'https://lu.ma/dariascalendar' },
  { slug: 'Emerging_LA', sourceName: 'LA Tech Events', calUrl: 'https://lu.ma/Emerging_LA' },
  { slug: 'LosAngelesTech', sourceName: 'LA Tech Events', calUrl: 'https://lu.ma/LosAngelesTech' },
];

async function fetchLumaFounderCalendars() {
  const maxMs = Date.now() + 60 * 86400000;
  const dedupById = new Map();

  await Promise.all(
    LA_FOUNDER_CALENDARS.map(async (cal) => {
      try {
        const res = await fetch(`https://lu.ma/${cal.slug}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
        });
        if (!res.ok) return;
        const html = await res.text();
        const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
        if (!m) return;
        const d = JSON.parse(m[1])?.props?.pageProps?.initialData?.data;
        const rawEntries = [
          ...(Array.isArray(d?.featured_items) ? d.featured_items : []),
          ...(Array.isArray(d?.upcoming?.entries) ? d.upcoming.entries : []),
        ];

        for (const entry of rawEntries) {
          const ev = entry?.event;
          if (!ev?.api_id || !ev?.name || !ev?.start_at) continue;
          const startMs = Date.parse(ev.start_at);
          if (Number.isNaN(startMs) || startMs > maxMs) continue;

          const g = ev.geo_address_info || {};
          const lat = Number(ev.coordinate?.latitude ?? g.latitude);
          const lng = Number(ev.coordinate?.longitude ?? g.longitude);
          const geoText = `${g.address || ''} ${g.city_state || ''} ${g.full_address || ''} ${g.sublocality || ''} ${ev.name}`;
          if (!isInGreaterLA(Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null, geoText)) continue;
          // Skip strictly virtual events without an LA coordinate or LA city string
          if (!Number.isFinite(lat) && !/los angeles|venice|santa monica|culver|dtla|hollywood|silver lake|echo park|pasadena|marina|el segundo|westside|kinn|playa|beverly|weho/i.test(geoText)) {
            continue;
          }

          if (dedupById.has(ev.api_id)) continue;

          const isObfuscated = g.mode === 'obfuscated' || !g.address;
          const venueName = decodeHtml(
            !isObfuscated
              ? g.address
              : `${g.sublocality && g.sublocality !== 'Pico' ? g.sublocality : g.city || g.city_state || 'Los Angeles'} (RSVP for Address)`
          );
          const geo = matchVenue(
            `${venueName} ${g.sublocality || ''} ${g.city_state || ''}`,
            g.full_address || g.short_address || g.city_state || '',
            Number.isFinite(lat) ? lat : null,
            Number.isFinite(lng) ? lng : null,
            ev.name || ev.api_id
          );
          const hosts = (entry.hosts || []).map((h) => h.name).filter(Boolean).slice(0, 3);
          const ti = entry.ticket_info || {};
          const priceLabel = formatLumaTicketInfo(ti);
          const guests = Math.max(Number(entry.guest_count) || 0, 95);
          const hostStr = hosts.length ? ` Hosted by ${hosts.join(', ')}.` : '';
          const subLabel = g.sublocality && g.sublocality !== 'Pico' ? g.sublocality : (g.city && g.city !== 'Los Angeles' ? g.city : geo.sub);
          const summary = `Los Angeles founder, startup & tech networking gathering at ${venueName} (${subLabel}).${hostStr} Tracked live from ${cal.sourceName} on Luma.`;

          dedupById.set(ev.api_id, {
            id: `founder-${ev.api_id}`,
            slug: `founder-${slugify(ev.name)}`,
            title: decodeHtml(ev.name),
            summary: decodeHtml(summary).slice(0, 270),
            curatedNote: `${cal.sourceName} calendar pick · ${ti.require_approval ? 'Host approval required — RSVP early.' : 'Open registration for LA founders, builders & operators.'}`,
            category: 'networking',
            venueName,
            address: decodeHtml(g.short_address || g.full_address || geo.address),
            neighborhood: geo.neighborhood,
            subNeighborhood: subLabel,
            lat: geo.lat,
            lng: geo.lng,
            startIso: ensurePtIso(ev.start_at),
            endIso: ev.end_at ? ensurePtIso(ev.end_at) : undefined,
            priceLabel,
            ageOrFormat: ti.require_approval ? 'Founders · Approval' : 'Founders & Tech',
            lineup: hosts,
            source: cal.sourceName,
            parentUrl: ev.url ? `https://lu.ma/${ev.url}` : cal.calUrl,
            extraUrl: cal.calUrl,
            flyerUrl: ev.cover_url || fallbackFlyerForCategory('networking'),
            tags: ['Founders & Net', cal.sourceName, subLabel].filter(Boolean),
            hype: scoreHype(guests + (ti.spots_remaining && ti.spots_remaining <= 30 ? 110 : 40), 2, /holiday|kickoff|arena|happy hour/i.test(ev.name)),
            realEvent: true,
          });
        }
      } catch (err) {
        console.warn(`[ingest] Luma founder calendar ${cal.slug} skipped:`, err.message);
      }
    })
  );

  return Array.from(dedupById.values());
}

// -----------------------------------------------------------------------------
// SOURCE 4: Time Out Los Angeles Weekend Listings
// -----------------------------------------------------------------------------
async function fetchTimeOutLA() {
  try {
    const res = await fetch(
      'https://www.timeout.com/los-angeles/things-to-do/things-to-do-in-la-this-weekend',
      { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' } }
    );
    if (!res.ok) throw new Error(`TimeOut HTTP ${res.status}`);
    const html = await res.text();
    const articles = [...html.matchAll(/<article[^>]*data-testid="tile-zone-large-list_testID"[^>]*>([\s\S]*?)<\/article>/gi)];
    const items = [];

    for (const [idx, match] of articles.slice(0, 18).entries()) {
      const block = match[1];
      const titleM = block.match(/data-testid="tile-title_testID"[^>]*>([\s\S]*?)<\/h3>/i);
      const hrefM = block.match(/href="(\/los-angeles\/[^"]+)"/i);
      const timeM = block.match(/<time[^>]*dateTime="([^"]+)"/i);
      const imgM = block.match(/https:\/\/media\.timeout\.com\/images\/[0-9]+\/750\/[0-9]+\/image\.jpg/i);
      const summaryM = block.match(/data-testid="summary_testID"[^>]*>([\s\S]*?)<\/div>/i);
      const tagMatches = [...block.matchAll(/<span class="_text_[^"]*">([\s\S]*?)<\/span>/gi)].map((t) => decodeHtml(t[1]));

      const title = titleM ? decodeHtml(titleM[1]) : '';
      const startIso = timeM ? ensurePtIso(timeM[1]) : '';
      if (!title || !startIso) continue;
      const areaHint = tagMatches[2] || tagMatches[1] || 'Los Angeles';
      if (!isInGreaterLA(null, null, `${title} ${areaHint}`)) continue;

      const geo = matchVenue(`${title} ${areaHint}`, areaHint, null, null, title);
      const cat = classifyCategory(`${title} ${tagMatches.join(' ')}`, 'outdoors');
      const estAttending = idx < 3 ? 340 : idx < 8 ? 220 : idx < 14 ? 140 : 85;
      const cleanSummary = summaryM ? decodeHtml(summaryM[1]).slice(0, 260) : `Featured in Time Out Los Angeles weekend guide (${areaHint}).`;
      const hasBuyBtn = /buy-now-button_testID/i.test(block);
      const dollarM = cleanSummary.match(/\$\d+(?:\s*[-–]\s*\$?\d+)?/);
      const isFreeMention = /\bfree\b/i.test(`${title} ${cleanSummary}`) && !/free\s+(?:parking|portrait|gift|photo)/i.test(cleanSummary);
      const priceLabel = dollarM
        ? dollarM[0]
        : isFreeMention
        ? 'Free Entry'
        : hasBuyBtn
        ? 'Ticketed (See Link)'
        : 'Free / See Link';

      items.push({
        id: `timeout-${slugify(title)}`,
        slug: `timeout-${slugify(title)}`,
        title,
        summary: cleanSummary,
        curatedNote: 'Editorial highlight in Time Out Los Angeles Weekend Picks.',
        category: cat,
        venueName: areaHint,
        address: geo.address,
        neighborhood: geo.neighborhood,
        subNeighborhood: geo.sub,
        lat: geo.lat,
        lng: geo.lng,
        startIso,
        priceLabel,
        ageOrFormat: 'All Ages',
        lineup: [],
        source: 'Time Out LA',
        parentUrl: hrefM ? `https://www.timeout.com${hrefM[1]}` : 'https://www.timeout.com/los-angeles/things-to-do/things-to-do-in-la-this-weekend',
        flyerUrl: imgM ? imgM[0] : fallbackFlyerForCategory(cat),
        tags: ['Time Out LA', ...tagMatches.slice(0, 2)].filter(Boolean),
        hype: scoreHype(estAttending, idx < 5 ? 2 : 1, idx < 4),
        realEvent: true,
      });
    }
    return items;
  } catch (err) {
    console.warn('[ingest] Time Out LA fetch skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 5: Vidiots Foundation (35mm & Repertory Cinema — Eagle Rock)
// -----------------------------------------------------------------------------
async function fetchVidiotsLA() {
  try {
    const res = await fetch('https://vidiotsfoundation.org/coming-soon/', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SupTonightLA/1.0)' },
    });
    if (!res.ok) throw new Error(`Vidiots HTTP ${res.status}`);
    const html = await res.text();
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    if (!ldMatch) return [];
    const graph = JSON.parse(ldMatch[1])['@graph'] || [];
    const moviesById = new Map();
    for (const node of graph) {
      if (node['@type'] === 'Movie' && node['@id']) moviesById.set(node['@id'], node);
    }

    const screenings = graph.filter((n) => n['@type'] === 'ScreeningEvent' && n.startDate);
    const maxMs = Date.now() + 10 * 86400000;
    const seenMovie = new Set();
    const items = [];

    for (const s of screenings) {
      const startMs = Date.parse(s.startDate);
      if (Number.isNaN(startMs) || startMs > maxMs) continue;
      const movie = moviesById.get(s.workPresented?.['@id']) || {};
      const cleanName = decodeHtml(movie.name || s.name.split(' - ')[0]);
      if (seenMovie.has(cleanName)) continue;
      seenMovie.add(cleanName);

      const is35mm = /35mm|16mm/i.test(`${cleanName} ${movie.description || ''}`);
      const director = (movie.director || []).map((d) => d.name).filter(Boolean);
      const gaOffer = (s.offers || []).find((o) => /general/i.test(o.name)) || s.offers?.[0];
      const priceLabel = gaOffer?.price ? `$${Number(gaOffer.price).toFixed(0)} · Vidiots` : '$12 · Vidiots';

      items.push({
        id: `vidiots-${slugify(cleanName)}`,
        slug: `vidiots-${slugify(cleanName)}`,
        title: `${cleanName}${is35mm && !/35mm/i.test(cleanName) ? ' (35mm)' : ''} — Vidiots`,
        summary: decodeHtml(movie.description || s.description || `Repertory screening of ${cleanName} at Vidiots Eagle Theatre in Eagle Rock.`).slice(0, 260),
        curatedNote: `${is35mm ? 'Archival 35mm film print' : 'Repertory cinema screening'} at Eagle Theatre; MUBI lobby bar open before showtime.`,
        category: 'film',
        venueName: 'Vidiots Eagle Theatre',
        address: '4884 Eagle Rock Blvd, Eagle Rock',
        neighborhood: 'nela',
        subNeighborhood: 'Eagle Rock',
        lat: 34.1362,
        lng: -118.2145,
        startIso: ensurePtIso(s.startDate),
        endIso: s.endDate ? ensurePtIso(s.endDate) : undefined,
        priceLabel,
        ageOrFormat: is35mm ? '35mm Print' : '4K / Repertory',
        lineup: director.length ? [`Dir. ${director.join(', ')}`] : [],
        source: 'Vidiots',
        parentUrl: s.url || movie.url || 'https://vidiotsfoundation.org/coming-soon/',
        flyerUrl: s.image || movie.image || fallbackFlyerForCategory('film'),
        tags: ['Vidiots Live', is35mm ? '35mm Print' : 'Cinema', 'Eagle Rock'],
        hype: scoreHype(is35mm ? 240 : 155, 2, is35mm),
        realEvent: true,
      });
      if (items.length >= 10) break;
    }
    return items;
  } catch (err) {
    console.warn('[ingest] Vidiots LA fetch skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 6: Curate LA (Live Art Gallery Opening Receptions across LA)
// -----------------------------------------------------------------------------
async function fetchCurateLA() {
  try {
    const res = await fetch('https://curate.la/', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SupTonightLA/1.0)' },
    });
    if (!res.ok) throw new Error(`Curate LA HTTP ${res.status}`);
    const html = await res.text();
    const nd = html.match(/__NEXT_DATA__[^>]*>([\s\S]*?)<\/script>/i);
    if (!nd) return [];
    const openings = JSON.parse(nd[1])?.props?.pageProps?.openings ?? [];
    const items = [];

    for (const op of openings.slice(0, 16)) {
      if (!op.event_title || !op.opening_date) continue;
      // opening_date is DD-MM-YY e.g. "10-12-26"
      const dm = String(op.opening_date).match(/^(\d{2})-(\d{2})-(\d{2})$/);
      if (!dm) continue;
      const year = `20${dm[3]}`;
      const month = dm[2];
      const day = dm[1];

      const tm = String(op.opening_time_start || '6:00 PM').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
      let hour = 18;
      let min = 0;
      if (tm) {
        hour = Number(tm[1]) % 12;
        if (tm[3].toUpperCase() === 'PM') hour += 12;
        min = Number(tm[2]);
      }
      const startIso = `${year}-${month}-${day}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-08:00`;

      const lat = Number(op.place_lat);
      const lng = Number(op.place_lng);
      const venueName = decodeHtml(op.place_title || 'LA Gallery');
      if (!isInGreaterLA(lat, lng, `${venueName} ${op.place_address || ''}`)) continue;
      const geo = matchVenue(venueName, op.place_address || '', Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null);
      const cat = /16mm|35mm|film strip|screening/i.test(op.event_title) ? 'film' : 'art_gallery';

      items.push({
        id: `curate-${op.event_id}`,
        slug: `curate-${slugify(op.event_title).slice(0, 38)}-${op.event_id}`,
        title: decodeHtml(op.event_title),
        summary: decodeHtml(op.event_description || `Gallery opening reception at ${venueName} (${geo.sub}) via Curate LA.`).slice(0, 270),
        curatedNote: `Opening reception ${op.opening_time_start || '6 PM'}${op.opening_time_end ? `–${op.opening_time_end}` : ''} · Free & open to the public.`,
        category: cat,
        venueName,
        address: decodeHtml(op.place_address || geo.address),
        neighborhood: geo.neighborhood,
        subNeighborhood: geo.sub,
        lat: geo.lat,
        lng: geo.lng,
        startIso,
        priceLabel: 'Free Opening',
        ageOrFormat: cat === 'film' ? '16mm Screening' : 'Gallery Reception',
        lineup: [venueName],
        source: 'Curate LA',
        parentUrl: op.place_uri && op.place_uri.startsWith('http') ? op.place_uri : `https://curate.la/event/${op.event_id}`,
        extraUrl: `https://curate.la/`,
        flyerUrl: op.image || fallbackFlyerForCategory(cat),
        tags: ['Curate LA', cat === 'film' ? '16mm Film' : 'Art Opening', geo.sub],
        hype: scoreHype(op.event_featured === '1' ? 240 : 145, 2, op.event_featured === '1'),
        realEvent: true,
      });
    }
    return items;
  } catch (err) {
    console.warn('[ingest] Curate LA fetch skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 9: Live Los Angeles Substack RSS Feeds (9 Curated LA Substacks)
// Parses structured event listings from Verci LA & Camber directly onto the map,
// and captures fresh live dispatches from The Eastside Rag, LA unfolded, Lomargs
// List, Preoccupied LA, L.A. Roam, No Bad Days in LA, and Esotouric!
// -----------------------------------------------------------------------------
const LA_SUBSTACK_FEEDS = [
  {
    name: 'The Eastside Rag',
    feedUrl: 'https://eastsiderag.substack.com/feed',
    siteUrl: 'https://eastsiderag.substack.com/',
    author: 'John Fulton',
    focus: 'Eastside LA scene reports (Silver Lake, Echo Park, Los Feliz), new bars, venues, pop-ups & local media buzz.',
    parseMode: 'dispatch',
  },
  {
    name: 'Verci LA',
    feedUrl: 'https://vercilosangeles.substack.com/feed',
    siteUrl: 'https://vercilosangeles.substack.com/',
    author: 'Verci Arts District',
    focus: 'Weekly creative LA parties, founder dinners, listening rooms, markets & Arts District salons.',
    parseMode: 'verci',
  },
  {
    name: 'Camber',
    feedUrl: 'https://camberplaces.substack.com/feed',
    siteUrl: 'https://camberplaces.substack.com/',
    author: 'Mady Maio',
    focus: 'Weekly day-by-day LA pop-ups, Partiful parties, supper clubs, holiday markets & Camber IRL.',
    parseMode: 'dispatch',
  },
  {
    name: 'LA unfolded',
    feedUrl: 'https://launfolded.substack.com/feed',
    siteUrl: 'https://launfolded.substack.com/',
    author: 'LA unfolded',
    focus: 'Weekly Weekend Ideas roundups covering LA concerts, exhibitions, pop-ups & openings.',
    parseMode: 'dispatch',
  },
  {
    name: 'Lomargs List',
    feedUrl: 'https://lomargslist.substack.com/feed',
    siteUrl: 'https://lomargslist.substack.com/',
    author: 'Lomargs List',
    focus: 'Weekly LA weekend guides to parties, beauty/fashion pop-ups, markets & social nights.',
    parseMode: 'dispatch',
  },
  {
    name: 'Preoccupied LA',
    feedUrl: 'https://preoccupiedla.substack.com/feed',
    siteUrl: 'https://preoccupiedla.substack.com/',
    author: 'Preoccupied Los Angeles',
    focus: 'Weekly LA bookish social calendar — 80+ indie bookstore talks, readings & literary salons.',
    parseMode: 'dispatch',
  },
  {
    name: 'L.A. Roam',
    feedUrl: 'https://eroams.substack.com/feed',
    siteUrl: 'https://eroams.substack.com/',
    author: 'L.A. Roam',
    focus: 'Weekly cool & cultured LA guide to dining, art, hotels, style & design.',
    parseMode: 'dispatch',
  },
  {
    name: 'No Bad Days in LA',
    feedUrl: 'https://nobaddaysinla.substack.com/feed',
    siteUrl: 'https://nobaddaysinla.substack.com/',
    author: 'No Bad Days in LA',
    focus: 'LA nightlife, historic dive bars, Eastside culture & late-night street food dispatches.',
    parseMode: 'dispatch',
  },
  {
    name: 'Esotouric',
    feedUrl: 'https://esotouric.substack.com/feed',
    siteUrl: 'https://esotouric.substack.com/',
    author: 'Esotouric Secret LA',
    focus: 'Historic LA walking tours, underground preservation & secret Southern California lore.',
    parseMode: 'dispatch',
  },
];

const MONTH_MAP = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function resolveUpcomingPtIso(monthNum, dayNum, hour = 19, min = 0) {
  const now = new Date();
  let year = now.getUTCFullYear();
  const candidate = Date.UTC(year, monthNum - 1, dayNum, 12);
  const diffDays = (candidate - now.getTime()) / 86400000;
  if (diffDays < -180) year += 1;
  else if (diffDays > 180) year -= 1;
  return `${year}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-08:00`;
}

function parseStartTimeFromText(text, fallbackHour = 19) {
  const m = String(text || '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:[-–]\s*\d{1,2}(?::\d{2})?\s*(am|pm))?/i);
  if (!m) return { hour: fallbackHour, min: 0 };
  let hour = Number(m[1]);
  const min = Number(m[2] || 0);
  const ampm = (m[3] || m[4] || '').toLowerCase();
  if (ampm === 'pm' && hour < 12) hour += 12;
  else if (ampm === 'am' && hour === 12) hour = 0;
  else if (!ampm && hour < 12) hour += 12;
  return { hour: Math.min(23, Math.max(0, hour)), min };
}

function parseVerciPostEvents(html, postLink) {
  const blocks = html.split(/<h2[^>]*>/i).slice(1);
  const out = [];
  for (const block of blocks) {
    const titleRaw = block.match(/^([\s\S]*?)<\/h2>/i)?.[1] || '';
    const title = decodeHtml(titleRaw);
    if (!title || /opportunities|jobs|subscribe|about verci/i.test(title)) continue;

    const strongRaw = block.match(/<strong>([\s\S]*?)<\/strong>/i)?.[1] || '';
    const metaLine = decodeHtml(strongRaw);
    // e.g. "Thursday, Dec 10 • 7-10pm • Verci LA, Arts District"
    const dateM = metaLine.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/i);
    if (!dateM) continue;
    const monthNum = MONTH_MAP[dateM[1].slice(0, 3).toLowerCase()];
    const dayNum = Number(dateM[2]);
    const parts = metaLine.split(/[•·]/).map((s) => s.trim()).filter(Boolean);
    const timePart = parts[1] || '';
    const locPart = parts[2] || 'Arts District, Los Angeles';
    const { hour, min } = parseStartTimeFromText(timePart, 19);
    const startIso = resolveUpcomingPtIso(monthNum, dayNum, hour, min);

    const imgM = block.match(/<img[^>]+src="([^"]+)"/i);
    const flyerUrl = imgM && imgM[1].startsWith('http') ? imgM[1] : '';

    // Grab first real event URL (skip substackcdn lightbox URLs)
    const allLinks = [...block.matchAll(/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
      .map((m) => ({ url: m[1].replace(/&amp;/g, '&'), text: decodeHtml(m[2]) }))
      .filter((l) => !/substackcdn\.com|vercilosangeles\.substack\.com\/subscribe/i.test(l.url));
    const bestLink =
      allLinks.find((l) => /luma\.com|lu\.ma|partiful\.com|dice\.fm|ra\.co|eventbrite\.com|instagram\.com/i.test(l.url)) ||
      allLinks[0];
    const parentUrl = bestLink ? bestLink.url : postLink;

    // Extract descriptive paragraph (skip the metadata strong paragraph and short RSVP link paragraph)
    const paras = [...block.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => decodeHtml(m[1]))
      .filter((t) => t.length > 35 && t !== metaLine);
    const summary = (paras[0] || `Curated LA event featured in Verci Los Angeles Substack (${metaLine}).`).slice(0, 270);

    const venueName = locPart.split(',')[0]?.trim() || locPart;
    const geo = matchVenue(`${venueName} ${locPart} ${title}`, locPart);
    const cat = classifyCategory(`${title} ${summary} ${locPart}`, /dinner|breakfast|brekky|cafe|market/i.test(title) ? 'food_drink' : 'party_social');
    const isInvite = /invite only|members only/i.test(`${metaLine} ${summary}`);
    const dollarM = summary.match(/\$\d+(?:\s*[-–]\s*\$?\d+)?/);
    const priceLabel = dollarM
      ? dollarM[0]
      : isInvite
      ? 'Invite / Approval'
      : /tickets/i.test(bestLink?.text || '')
      ? 'Ticketed (See Link)'
      : 'Free w/ RSVP';

    out.push({
      id: `sub-verci-${slugify(title).slice(0, 32)}-${monthNum}${dayNum}`,
      slug: `verci-${slugify(title).slice(0, 36)}`,
      title,
      summary,
      curatedNote: `Picked by Verci LA Substack · ${metaLine}`,
      category: cat,
      venueName,
      address: geo.address,
      neighborhood: geo.neighborhood,
      subNeighborhood: geo.sub,
      lat: geo.lat,
      lng: geo.lng,
      startIso,
      priceLabel,
      ageOrFormat: isInvite ? 'Curated RSVP' : 'Substack Pick',
      lineup: ['Verci LA Substack'],
      source: 'Verci LA',
      parentUrl,
      extraUrl: postLink,
      flyerUrl,
      tags: ['Substack Pick', 'Verci LA', geo.sub],
      hype: scoreHype(/dylan brady|founders|solstice|holiday/i.test(title) ? 260 : 165, 2, true),
      realEvent: true,
    });
  }
  return out;
}

function parseCamberPostEvents(html, postLink) {
  const out = [];
  const dayBlockRegex = /<p[^>]*>\s*(?:<strong>)?\s*(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(\d{1,2})\/(\d{1,2})\s*(?:<\/strong>)?\s*<\/p>\s*<ul[^>]*>([\s\S]*?)<\/ul>/gi;
  let dm;
  while ((dm = dayBlockRegex.exec(html)) !== null) {
    const monthNum = Number(dm[2]);
    const dayNum = Number(dm[3]);
    const listHtml = dm[4];
    const lis = [...listHtml.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];

    let perDayCount = 0;
    for (const li of lis) {
      if (perDayCount >= 4) break;
      const liHtml = li[1];
      const fullText = decodeHtml(liHtml);
      if (fullText.length < 24) continue;

      const hoodM = liHtml.match(/<strong>([\s\S]*?)<\/strong>/i);
      const hoodFirstPart = decodeHtml(hoodM?.[1] || '').split(/[^\w\s&'-]/)[0].trim();
      const hoodRaw = (hoodFirstPart.length >= 3 && hoodFirstPart.length <= 24 ? hoodFirstPart : 'Los Angeles');
      if (!isInGreaterLA(null, null, `${hoodRaw} ${fullText}`)) continue;

      const links = [...liHtml.matchAll(/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)]
        .map((m) => ({ url: m[1].replace(/&amp;/g, '&'), text: decodeHtml(m[2]) }))
        .filter((l) => !/camberplaces\.com|substackcdn\.com/i.test(l.url));
      const bestLink =
        links.find((l) => /partiful\.com|dice\.fm|luma\.com|lu\.ma|ra\.co|eventbrite\.com/i.test(l.url)) ||
        links.find((l) => !/instagram\.com/i.test(l.url)) ||
        links[0];
      if (!bestLink) continue;

      // Strip leading neighborhood + emoji from summary
      const cleanDesc = fullText.replace(new RegExp(`^${hoodRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '').replace(/^[^\w"'(]+/, '').trim();
      const linkTextClean = bestLink.text.replace(/^(a|an|the|its|this)\s+/i, '').trim();
      // Build a concise readable title
      let title = linkTextClean.length >= 6 && linkTextClean.length <= 44
        ? linkTextClean.charAt(0).toUpperCase() + linkTextClean.slice(1)
        : cleanDesc.split(/[.!?]/)[0].slice(0, 48).trim();
      if (!title.toLowerCase().includes(hoodRaw.toLowerCase()) && title.length < 28) {
        title = `${title} (${hoodRaw})`;
      }

      const defaultHour = /breakfast|brunch|run|morning|coffee|market|wreath|flea/i.test(cleanDesc) ? 11 : 19;
      const startIso = resolveUpcomingPtIso(monthNum, dayNum, defaultHour, 0);
      const geo = matchVenue(`${hoodRaw} ${cleanDesc}`, `${hoodRaw}, Los Angeles`);
      const cat = classifyCategory(`${title} ${cleanDesc}`, 'party_social');
      const dollarM = cleanDesc.match(/\$\d+(?:\s*[-–]\s*\$?\d+)?/);
      const priceLabel = dollarM
        ? dollarM[0]
        : /free\b/i.test(cleanDesc)
        ? 'Free Entry'
        : /partiful\.com/i.test(bestLink.url)
        ? 'Free / Partiful RSVP'
        : 'See Link / RSVP';

      out.push({
        id: `sub-camber-${slugify(title).slice(0, 30)}-${monthNum}${dayNum}`,
        slug: `camber-${slugify(title).slice(0, 36)}`,
        title,
        summary: cleanDesc.slice(0, 260),
        curatedNote: `Featured in Camber LA Happenings Substack (${dm[1]} ${monthNum}/${dayNum}).`,
        category: cat,
        venueName: hoodRaw,
        address: geo.address,
        neighborhood: geo.neighborhood,
        subNeighborhood: hoodRaw,
        lat: geo.lat,
        lng: geo.lng,
        startIso,
        priceLabel,
        ageOrFormat: /partiful/i.test(bestLink.url) ? 'Partiful RSVP' : 'Substack Pick',
        lineup: ['Camber Substack'],
        source: 'Camber',
        parentUrl: bestLink.url,
        extraUrl: postLink,
        flyerUrl: '',
        tags: ['Substack Pick', 'Camber', hoodRaw],
        hype: scoreHype(/partiful|dice\.fm|dance party|night market|comedy/i.test(`${bestLink.url} ${cleanDesc}`) ? 210 : 145, 2, false),
        realEvent: true,
      });
      perDayCount++;
      if (out.length >= 16) return out;
    }
  }
  return out;
}

async function fetchLaSubstacks() {
  const parsedEvents = [];
  const dispatches = [];
  const BROWSER_UA =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  await Promise.all(
    LA_SUBSTACK_FEEDS.map(async (pub) => {
      try {
        let title = '';
        let link = pub.siteUrl;
        let pubDate = '';
        let desc = pub.focus;
        let content = '';

        const res = await fetch(pub.feedUrl, {
          headers: {
            'User-Agent': BROWSER_UA,
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        if (res.ok) {
          const xml = await res.text();
          const item = xml.match(/<item>([\s\S]*?)<\/item>/i)?.[1];
          if (item) {
            title = decodeHtml(
              item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/i)?.[1] ||
                item.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ||
                pub.name
            );
            link = (item.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || pub.siteUrl).trim();
            pubDate = (item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '').trim();
            desc = decodeHtml(
              item.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>/i)?.[1] ||
                item.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ||
                pub.focus
            ).slice(0, 180);
            content = item.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/i)?.[1] || '';
          }
        }

        // Fallback 2: Substack JSON archive API when RSS /feed is blocked (e.g. datacenter 403)
        if (!title) {
          const apiBase = pub.siteUrl.replace(/\/$/, '');
          const apiRes = await fetch(`${apiBase}/api/v1/archive?sort=new&limit=1`, {
            headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' },
          });
          if (apiRes.ok) {
            const json = await apiRes.json();
            const post = Array.isArray(json) ? json[0] : json?.posts?.[0];
            if (post && post.title) {
              title = decodeHtml(post.title);
              link = post.canonical_url || `${apiBase}/p/${post.slug || ''}`;
              pubDate = post.post_date || '';
              desc = decodeHtml(post.subtitle || post.truncated_body_text || pub.focus).slice(0, 180);
              content = post.body_html || '';
            }
          }
        }

        // Fallback 3: rss2json proxy when GitHub Actions/datacenter IPs hit Substack blocks on both /feed and /api/v1/archive
        if (!title) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 7000);
          try {
            const r2jRes = await fetch(
              `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(pub.feedUrl)}`,
              { signal: ctrl.signal, headers: { Accept: 'application/json' } }
            );
            if (r2jRes.ok) {
              const r2j = await r2jRes.json();
              const item = r2j?.status === 'ok' ? r2j?.items?.[0] : null;
              if (item && item.title) {
                title = decodeHtml(item.title);
                link = item.link || pub.siteUrl;
                pubDate = item.pubDate || '';
                desc = decodeHtml(item.description || item.content || pub.focus).slice(0, 180);
                content = item.content || item.description || '';
              }
            }
          } catch {}
          finally {
            clearTimeout(timer);
          }
        }

        if (!title) return;

        let evCount = 0;
        if (pub.parseMode === 'verci' && content) {
          const evs = parseVerciPostEvents(content, link);
          evCount = evs.length;
          parsedEvents.push(...evs);
        } else if (pub.parseMode === 'camber' && content) {
          const evs = parseCamberPostEvents(content, link);
          evCount = evs.length;
          parsedEvents.push(...evs);
        }

        dispatches.push({
          name: pub.name,
          author: pub.author,
          siteUrl: pub.siteUrl,
          focus: pub.focus,
          latestTitle: title,
          latestUrl: link,
          latestDate: pubDate ? new Date(pubDate).toISOString() : undefined,
          latestSnippet: desc,
          eventsParsed: evCount,
        });
      } catch (err) {
        console.warn(`[ingest] Substack ${pub.name} skipped:`, err.message);
      }
    })
  );

  // Preserve curated publication order (Eastside Rag, Verci LA, Camber first!)
  const order = LA_SUBSTACK_FEEDS.map((p) => p.name);
  dispatches.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));

  return { events: parsedEvents, dispatches };
}

const FULL_MONTH_MAP = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function makePtIso(year, monthNum, dayNum, hour = 20, min = 0) {
  return `${year}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:00-08:00`;
}

// -----------------------------------------------------------------------------
// SOURCE 11: Largo at the Coronet (wl.seetickets.us/LargoAtTheCoronet)
// Iconic LA comedy, variety, and secret-guest show calendar with real artwork!
// -----------------------------------------------------------------------------
async function fetchLargoLA() {
  const URL_LIST = 'https://wl.seetickets.us/LargoAtTheCoronet';
  const loadCachedLargo = () => {
    try {
      const prevPath = new URL('../data/live-events.json', import.meta.url);
      if (!fs.existsSync(prevPath)) return [];
      const prev = JSON.parse(fs.readFileSync(prevPath, 'utf-8'));
      const cutoff = Date.now() - 3600000;
      const cached = (Array.isArray(prev.events) ? prev.events : []).filter(
        (e) => e.source === 'Largo at the Coronet' && Date.parse(e.startIso) > cutoff
      );
      if (cached.length) console.log(`[ingest] Preserved ${cached.length} cached upcoming Largo events after transient SeeTickets empty shell.`);
      return cached.slice(0, 12);
    } catch {
      return [];
    }
  };
  try {
    // Stagger slightly so Largo doesn't collide concurrently with Venice West on wl.seetickets.us
    await new Promise((r) => setTimeout(r, 1200));
    let cards = [];
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(URL_LIST, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        });
        if (res.ok) {
          const html = await res.text();
          cards = html.split(/<div id="li\d+" class="search-event">/i).slice(1);
          if (cards.length > 0) break;
        }
      } catch {}
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
    if (!cards.length) return loadCachedLargo();
    const out = [];
    const nowMs = Date.now();
    const maxWindowMs = nowMs + 35 * 86400000;

    for (const card of cards) {
      const linkM = card.match(/<a href="(\/event\/[^"]+)"[^>]*aria-label="Buy tickets for ([^"]+?) on ([A-Za-z]+) (\d{1,2}) (\d{4})"/i);
      if (!linkM) continue;
      const [, relPath, rawTitle, monthName, dayStr, yearStr] = linkM;
      const monthNum = FULL_MONTH_MAP[monthName.toLowerCase()];
      const dayNum = Number(dayStr);
      const yearNum = Number(yearStr);
      if (!monthNum || !dayNum || !yearNum) continue;

      const title = decodeHtml(rawTitle).trim();
      const imgM = card.match(/<img\s+src="(https:\/\/[^"]+)"/i);
      const flyerUrl = imgM ? sanitizeFlyerUrl(imgM[1]) : '';
      const startIso = makePtIso(yearNum, monthNum, dayNum, 20, 0);
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs > maxWindowMs) continue;

      const isMusic = /watkins family hour|lucius|jazz ensemble|songs and stories|jon brion|linda perry|water tower/i.test(title);
      out.push({
        id: `largo-${slugify(title).slice(0, 32)}-${monthNum}${dayNum}`,
        slug: `largo-${slugify(title).slice(0, 38)}`,
        title: `${title} @ Largo`,
        summary: `Live comedy & variety show at Largo at the Coronet — LA's legendary no-phones room known for unannounced drop-ins. Doors 7 PM, show 8 PM.`,
        curatedNote: 'No-phones room; arrive by 7:15 PM for seat assignment at the box office.',
        category: isMusic ? 'live_music' : 'comedy',
        venueName: 'Largo at the Coronet',
        address: '366 N La Cienega Blvd, Los Angeles, CA 90048',
        neighborhood: 'hollywood',
        subNeighborhood: 'West Hollywood',
        lat: 34.0764,
        lng: -118.3766,
        startIso,
        priceLabel: '$35–$45',
        ageOrFormat: '18+ · No Phones',
        lineup: [title, 'Largo at the Coronet'],
        source: 'Largo at the Coronet',
        parentUrl: `https://wl.seetickets.us${relPath}`,
        flyerUrl,
        tags: ['Largo', isMusic ? 'Live Music' : 'Comedy & Variety', 'West Hollywood'],
        hype: scoreHype(/patton|mulaney|oswalt|fleming|shakespeare|birbiglia|watkins|brion|friends|silverman|apatow|holmes|gulman|bayer/i.test(title) ? 310 : 195, 2, false),
        realEvent: true,
      });
      if (out.length >= 12) break;
    }
    return out.length ? out : loadCachedLargo();
  } catch (err) {
    console.warn('[ingest] Largo LA skipped:', err.message);
    return loadCachedLargo();
  }
}

// -----------------------------------------------------------------------------
// SOURCE 12: Lodge Room Highland Park (lodgeroomhlp.com — Tessera JSON)
// Iconic NELA indie rock, psych, folk & comedy variety hall in Highland Park!
// -----------------------------------------------------------------------------
async function fetchLodgeRoomLA() {
  const URL_LIST = 'https://www.lodgeroomhlp.com/';
  try {
    const res = await fetch(URL_LIST, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Lodge Room HTTP ${res.status}`);
    const html = await res.text();
    const matches = [...html.matchAll(/eventObjects\.push\((\{[\s\S]*?\})\);/g)];
    const nowMs = Date.now();
    const cutoffMs = nowMs - 14 * 3600 * 1000;
    const maxWindowMs = nowMs + 30 * 86400000;
    const out = [];

    for (const m of matches) {
      let obj;
      try {
        obj = JSON.parse(m[1]);
      } catch {
        continue;
      }
      const dm = String(obj.eventDate || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*(am|pm)/i);
      if (!dm) continue;
      let hour = Number(dm[4]) % 12;
      if (dm[6].toLowerCase() === 'pm') hour += 12;
      const startIso = makePtIso(Number(dm[3]), Number(dm[1]), Number(dm[2]), hour, Number(dm[5]));
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs < cutoffMs || startMs > maxWindowMs) continue;

      const mainArtists = (Array.isArray(obj.mainArtist) ? obj.mainArtist : []).map((a) => decodeHtml(a)).filter(Boolean);
      const addlArtists = (Array.isArray(obj.additionalArtists) ? obj.additionalArtists : []).map((a) => decodeHtml(a)).filter(Boolean);
      const title = mainArtists.join(' + ') || 'Live at Lodge Room';
      if (!title) continue;

      const isComedy = /varietopia|paul f\.?\s*tompkins|comedy|stand-?up|improv/i.test(`${title} ${obj.additionalInformation || ''}`);
      const cat = isComedy ? 'comedy' : 'live_music';
      const doorsText = obj.doors ? `Doors ${obj.doors}.` : '';
      const supportText = addlArtists.length ? ` with ${addlArtists.join(', ')}` : '';

      out.push({
        id: `lodgeroom-${obj.id || slugify(title).slice(0, 28)}`,
        slug: `lodgeroom-${slugify(title).slice(0, 38)}`,
        title,
        summary: `Live ${isComedy ? 'comedy & variety' : 'indie concert'} at Lodge Room in Highland Park${supportText}. ${doorsText} Historic 1922 Masonic temple upstairs on Figueroa.`.trim(),
        curatedNote: `${addlArtists.length ? `Support: ${addlArtists.join(', ')} · ` : ''}${doorsText || 'Highland Park live room'} · Checker Hall restaurant & patio downstairs.`,
        category: cat,
        venueName: 'Lodge Room',
        address: '104 N Ave 56, Highland Park',
        neighborhood: 'nela',
        subNeighborhood: 'Highland Park',
        lat: 34.1095,
        lng: -118.1932,
        startIso,
        priceLabel: '$20–$35 · Lodge Room',
        ageOrFormat: 'All Ages / 21+ Bar',
        lineup: [...mainArtists, ...addlArtists].slice(0, 5),
        source: 'Lodge Room',
        parentUrl: obj.link || URL_LIST,
        flyerUrl: sanitizeFlyerUrl(obj.image || ''),
        tags: ['Lodge Room', isComedy ? 'Comedy & Variety' : 'Live Music', 'Highland Park'],
        hype: scoreHype(/paul f\.? tompkins|pokey lafarge|robyn hitchcock|dead night|el vez|new year/i.test(title) ? 280 : 185, 2, false),
        realEvent: true,
      });
      if (out.length >= 10) break;
    }
    return out;
  } catch (err) {
    console.warn('[ingest] Lodge Room LA skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 13: Teragram Ballroom (teragramballroom.com — TicketWeb SSR)
// Legendary Westlake / DTLA 600-cap indie, rock & electronic concert room!
// -----------------------------------------------------------------------------
async function fetchTeragramLA() {
  const URL_LIST = 'https://www.teragramballroom.com/';
  try {
    const res = await fetch(URL_LIST, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Teragram HTTP ${res.status}`);
    const html = await res.text();
    const cards = html.split('<div class="tw-section">').slice(1);
    const nowMs = Date.now();
    const cutoffMs = nowMs - 14 * 3600 * 1000;
    const maxWindowMs = nowMs + 45 * 86400000;
    const out = [];

    for (const card of cards) {
      const nameRaw = card.match(/<div class="tw-name">([\s\S]*?)<\/div>/i)?.[1];
      const dateRaw = card.match(/<span class="tw-event-date">([^<]+)<\/span>/i)?.[1];
      if (!nameRaw || !dateRaw) continue;

      const title = decodeHtml(nameRaw).trim();
      if (/school of rock/i.test(title)) continue;
      const dm = dateRaw.trim().match(/(?:[A-Za-z]+,\s*)?([A-Za-z]+)\s+(\d{1,2})/i);
      if (!dm) continue;
      const monthNum = FULL_MONTH_MAP[dm[1].toLowerCase()];
      const dayNum = Number(dm[2]);
      if (!monthNum || !dayNum) continue;

      const timeRaw = card.match(/<span class="tw-event-time">([^<]+)<\/span>/i)?.[1] || '7:00pm';
      const { hour, min } = parseStartTimeFromText(timeRaw, 20);
      const startIso = resolveUpcomingPtIso(monthNum, dayNum, hour, min);
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs < cutoffMs || startMs > maxWindowMs) continue;

      const imgM = card.match(/<img[^>]+src="([^"]+)"/i);
      const linkM = card.match(/href="(https:\/\/www\.ticketmaster\.com[^"]+)"/i) || card.match(/href="(https?:\/\/[^"]+)"/i);
      const isDanceNight = /dance yourself clean|gimme gimme disco|dance party/i.test(title);

      out.push({
        id: `teragram-${slugify(title).slice(0, 30)}-${monthNum}${dayNum}`,
        slug: `teragram-${slugify(title).slice(0, 38)}`,
        title,
        summary: `Live concert at Teragram Ballroom in Westlake / DTLA. Doors ${timeRaw.trim()}. Historic 1913 silent-movie theater converted into one of LA's best-sounding rooms.`,
        curatedNote: `Doors ${timeRaw.trim()} · 600-cap room with full bar & patio on W 7th St.`,
        category: isDanceNight ? 'party_social' : 'live_music',
        venueName: 'Teragram Ballroom',
        address: '1234 W 7th St, Westlake',
        neighborhood: 'midcity',
        subNeighborhood: 'Westlake',
        lat: 34.0537,
        lng: -118.2696,
        startIso,
        priceLabel: '$25–$40 · Teragram',
        ageOrFormat: isDanceNight ? '21+' : 'All Ages',
        lineup: [title, 'Teragram Ballroom'],
        source: 'Teragram Ballroom',
        parentUrl: linkM ? linkM[1] : URL_LIST,
        flyerUrl: sanitizeFlyerUrl(imgM ? imgM[1] : ''),
        tags: ['Teragram', isDanceNight ? 'Dance Night' : 'Live Music', 'Westlake'],
        hype: scoreHype(/rave jesus|anna von hausswolff|dance yourself clean|sadistic intent|ajj/i.test(title) ? 265 : 190, 2, false),
        realEvent: true,
      });
      if (out.length >= 8) break;
    }
    return out;
  } catch (err) {
    console.warn('[ingest] Teragram Ballroom LA skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 14: The Bellwether (thebellwetherla.com — SSR Concert Calendar)
// Premier DTLA indie, soul, jazz & touring concert hall (Another Planet)!
// -----------------------------------------------------------------------------
async function fetchBellwetherLA() {
  const URL_LIST = 'https://thebellwetherla.com/';
  try {
    const res = await fetch(URL_LIST, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Bellwether HTTP ${res.status}`);
    const html = await res.text();
    const cards = html.split('<div class="mix detail-information">').slice(1);
    const nowMs = Date.now();
    const cutoffMs = nowMs - 14 * 3600 * 1000;
    const maxWindowMs = nowMs + 45 * 86400000;
    const out = [];

    for (const card of cards) {
      const titleRaw = card.match(/itemprop="name">([\s\S]*?)<\/h2>/i)?.[1];
      const dateRaw = card.match(/itemprop="startDate"\s+content="([^"]+)"/i)?.[1];
      if (!titleRaw || !dateRaw) continue;

      const dm = dateRaw.trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*(am|pm)/i);
      if (!dm) continue;
      const monthNum = FULL_MONTH_MAP[dm[1].toLowerCase()];
      if (!monthNum) continue;
      let hour = Number(dm[4]) % 12;
      if (dm[6].toLowerCase() === 'pm') hour += 12;
      const startIso = makePtIso(Number(dm[3]), monthNum, Number(dm[2]), hour, Number(dm[5]));
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs < cutoffMs || startMs > maxWindowMs) continue;

      const title = decodeHtml(titleRaw).trim();
      const support = decodeHtml(card.match(/<div class="support">([\s\S]*?)<\/div>/i)?.[1] || '');
      const topline = decodeHtml(card.match(/<div class="topline">([\s\S]*?)<\/div>/i)?.[1] || '');
      const doors = decodeHtml(card.match(/<span class="event__doors-open">([\s\S]*?)<\/span>/i)?.[1] || '').replace(/\|/g, '').trim();
      const imgM = card.match(/<img[^>]+src="([^"]+)"/i);
      const tixM = card.match(/href="(https:\/\/www\.ticketmaster\.com[^"]+)"/i);
      const infoM = card.match(/href="(https:\/\/thebellwetherla\.com\/events\/[^"]+)"/i);

      out.push({
        id: `bellwether-${slugify(title).slice(0, 30)}-${monthNum}${dm[2]}`,
        slug: `bellwether-${slugify(title).slice(0, 38)}`,
        title,
        summary: `${topline ? `${topline}: ` : ''}${title}${support ? ` with ${support}` : ''} live at The Bellwether in DTLA.${doors ? ` Doors ${doors}.` : ''}`,
        curatedNote: `${support ? `Support: ${support} · ` : ''}${topline || 'Another Planet Entertainment'} · Virgin Hotels-designed DTLA concert hall.`,
        category: 'live_music',
        venueName: 'The Bellwether',
        address: '333 S Boylston St, DTLA',
        neighborhood: 'dtla',
        subNeighborhood: 'DTLA',
        lat: 34.0558,
        lng: -118.2618,
        startIso,
        priceLabel: '$30–$55 · Bellwether',
        ageOrFormat: 'All Ages',
        lineup: [title, ...support.split(/,|&/).map((s) => s.trim()).filter(Boolean)].slice(0, 5),
        source: 'The Bellwether',
        parentUrl: tixM ? tixM[1] : infoM ? infoM[1] : URL_LIST,
        extraUrl: infoM ? infoM[1] : undefined,
        flyerUrl: sanitizeFlyerUrl(imgM ? imgM[1] : ''),
        tags: ['The Bellwether', 'Live Music', 'DTLA'],
        hype: scoreHype(/conan|venna|sister nancy|oakenfold|greensky|brandy clark|onerepublic/i.test(title) ? 295 : 210, 2, /kcrw|conan/i.test(`${topline} ${title}`)),
        realEvent: true,
      });
      if (out.length >= 8) break;
    }
    return out;
  } catch (err) {
    console.warn('[ingest] The Bellwether LA skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 15: The Venice West (thevenicewest.com — Schema.org Event JSON-LD)
// Westside's favorite live music & touring indie/soul club on Lincoln Blvd!
// -----------------------------------------------------------------------------
async function fetchVeniceWestLA() {
  const URL_LIST = 'https://www.thevenicewest.com/';
  try {
    const res = await fetch(URL_LIST, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Venice West HTTP ${res.status}`);
    const html = await res.text();
    const lds = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    const nowMs = Date.now();
    const cutoffMs = nowMs - 14 * 3600 * 1000;
    const maxWindowMs = nowMs + 24 * 86400000;
    const seenRecurring = new Set();
    const out = [];

    for (const m of lds) {
      let ev;
      try {
        ev = JSON.parse(m[1]);
      } catch {
        continue;
      }
      if (ev['@type'] !== 'Event' || !ev.name || !ev.startDate) continue;
      const dm = String(ev.startDate).trim().match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
      if (!dm) continue;
      const monthNum = FULL_MONTH_MAP[dm[1].toLowerCase()];
      if (!monthNum) continue;

      const title = decodeHtml(ev.name).trim();
      // Keep at most 1 upcoming occurrence of weekly recurring nights so lineup stays varied
      const recurringKey = /grateful brunch/i.test(title)
        ? 'grateful-brunch'
        : /line dancing/i.test(title)
        ? 'line-dancing'
        : null;
      if (recurringKey && seenRecurring.has(recurringKey)) continue;

      const isDaytime = /brunch|matinee|afternoon/i.test(title);
      const startIso = makePtIso(Number(dm[3]), monthNum, Number(dm[2]), isDaytime ? 11 : 20, 0);
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs < cutoffMs || startMs > maxWindowMs) continue;
      if (recurringKey) seenRecurring.add(recurringKey);

      const rawPrice = ev.offers?.price;
      const priceNum = Number(rawPrice);
      const priceLabel =
        rawPrice !== undefined && Number.isFinite(priceNum)
          ? priceNum === 0
            ? 'Free Entry'
            : `$${priceNum} · Tixr`
          : '$20–$35 · Tixr';

      const cat = /comedy|stand-?up/i.test(title)
        ? 'comedy'
        : /line dancing/i.test(title)
        ? 'party_social'
        : 'live_music';

      out.push({
        id: `venicewest-${slugify(title).slice(0, 28)}-${monthNum}${dm[2]}`,
        slug: `venicewest-${slugify(title).slice(0, 38)}`,
        title,
        summary: `Live ${cat === 'comedy' ? 'comedy' : 'music'} at The Venice West in Venice — Westside's intimate room for touring indie, funk, jazz & DJ sets with full kitchen & cocktails.`,
        curatedNote: `${priceLabel} · Intimate Westside room on Lincoln Blvd with table seating & full menu.`,
        category: cat,
        venueName: 'The Venice West',
        address: '1717 Lincoln Blvd, Venice',
        neighborhood: 'westside',
        subNeighborhood: 'Venice',
        lat: 33.9977,
        lng: -118.4627,
        startIso,
        priceLabel,
        ageOrFormat: '21+ / All Ages w/ Adult',
        lineup: [title, 'The Venice West'],
        source: 'The Venice West',
        parentUrl: ev.offers?.url || URL_LIST,
        flyerUrl: sanitizeFlyerUrl(ev.image || ''),
        tags: ['The Venice West', cat === 'live_music' ? 'Live Music' : 'Westside', 'Venice'],
        hype: scoreHype(/satin jackets|mayer hawthorne|grateful|new year|nye/i.test(title) ? 245 : 175, 2, false),
        realEvent: true,
      });
      if (out.length >= 8) break;
    }
    return out;
  } catch (err) {
    console.warn('[ingest] The Venice West LA skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 16: Dynasty Typewriter (calendar.dynastytypewriter.com — Webflow SSR)
// LA's iconic Hayworth Theatre alt-comedy, variety & secret-guest institution!
// -----------------------------------------------------------------------------
async function fetchDynastyTypewriterLA() {
  const URL_LIST = 'https://calendar.dynastytypewriter.com/';
  try {
    const res = await fetch(URL_LIST, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Dynasty Typewriter HTTP ${res.status}`);
    const html = await res.text();
    const cards = html.split('class="uui-layout88_item w-dyn-item">').slice(1);
    const nowMs = Date.now();
    const cutoffMs = nowMs - 14 * 3600 * 1000;
    const maxWindowMs = nowMs + 21 * 86400000;
    const out = [];

    for (const card of cards) {
      const titleRaw = card.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1];
      const hrefM = card.match(/href="(\/shows\/[^"]+)"/i);
      if (!titleRaw || !hrefM) continue;

      const title = decodeHtml(titleRaw).trim();
      if (/livestream/i.test(title)) continue;

      const dateBlocks = [...card.matchAll(/class="text-block-71 cal-start-date">([^<]+)<\/div>/gi)].map((m) =>
        decodeHtml(m[1]).trim()
      );
      const dateStr = dateBlocks[0] || '';
      const dm = dateStr.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
      if (!dm) continue;
      const monthNum = FULL_MONTH_MAP[dm[1].toLowerCase()];
      if (!monthNum) continue;

      const showIdx = dateBlocks.findIndex((t) => /^show:?$/i.test(t));
      const doorsIdx = dateBlocks.findIndex((t) => /^doors:?$/i.test(t));
      const showTimeStr = showIdx > -1 ? dateBlocks[showIdx + 1] : doorsIdx > -1 ? dateBlocks[doorsIdx + 1] : '8:00 pm';
      const doorsTimeStr = doorsIdx > -1 ? dateBlocks[doorsIdx + 1] : '';
      const { hour, min } = parseStartTimeFromText(showTimeStr, 20);

      const startIso = makePtIso(Number(dm[3]), monthNum, Number(dm[2]), hour, min);
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs < cutoffMs || startMs > maxWindowMs) continue;

      const imgM = card.match(/<img[^>]+src="([^"]+)"/i);

      out.push({
        id: `dynasty-${slugify(title).slice(0, 28)}-${monthNum}${dm[2]}-${hour}`,
        slug: `dynasty-${slugify(title).slice(0, 38)}`,
        title,
        summary: `Live alt-comedy & variety at Dynasty Typewriter at the historic Hayworth Theatre in Westlake.${doorsTimeStr ? ` Doors ${doorsTimeStr},` : ''} Show ${showTimeStr}.`,
        curatedNote: `Historic Hayworth Theatre · 18+ alt-comedy room with vintage theater seating & concessions.`,
        category: 'comedy',
        venueName: 'Dynasty Typewriter',
        address: '2511 Wilshire Blvd, Westlake',
        neighborhood: 'midcity',
        subNeighborhood: 'Westlake',
        lat: 34.0604,
        lng: -118.2801,
        startIso,
        priceLabel: '$20–$30 · Dynasty',
        ageOrFormat: '18+ · Alt-Comedy',
        lineup: [title, 'Dynasty Typewriter'],
        source: 'Dynasty Typewriter',
        parentUrl: `https://calendar.dynastytypewriter.com${hrefM[1]}`,
        flyerUrl: sanitizeFlyerUrl(imgM ? imgM[1] : ''),
        tags: ['Dynasty Typewriter', 'Alt-Comedy', 'Westlake'],
        hype: scoreHype(/silverman|rachel bloom|dina martina|muppet|white elephant|patton|maria bamford|tim heidecker/i.test(title) ? 295 : 210, 2, false),
        realEvent: true,
      });
      if (out.length >= 9) break;
    }
    return out;
  } catch (err) {
    console.warn('[ingest] Dynasty Typewriter LA skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 17: The Elysian Theater (calendar.elysiantheater.com — Astro SSR)
// Frogtown's beloved Eastside clowning, alt-comedy, improv & variety theater!
// -----------------------------------------------------------------------------
async function fetchElysianTheaterLA() {
  const URL_LIST = 'https://calendar.elysiantheater.com/';
  try {
    const res = await fetch(URL_LIST, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`Elysian Theater HTTP ${res.status}`);
    const html = await res.text();
    const articles = html.split('<article').slice(1);
    const nowMs = Date.now();
    const cutoffMs = nowMs - 14 * 3600 * 1000;
    const maxWindowMs = nowMs + 14 * 86400000;
    const perDay = new Map();
    const out = [];

    for (const art of articles) {
      const vh = decodeHtml(art.match(/<span class="visually-hidden"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
      if (!vh || /livestream/i.test(vh)) continue;

      const aM = art.match(/<h3 class="card__title"[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<span class="visually-hidden"/i);
      if (!aM) continue;
      const rawUrl = aM[1].trim();
      const rawTitle = decodeHtml(aM[2]).trim();
      if (!rawTitle || /livestream/i.test(rawTitle)) continue;

      const isSoldOut = /\*?sold out\*?/i.test(rawTitle);
      const title = rawTitle.replace(/^\*?sold out\*?\s*[-:]?\s*/i, '').trim();

      // e.g. "— Saturday, December 19, 2026 at 9:00 PM doors · 9:30 PM show, Main Stage"
      const dm = vh.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
      if (!dm) continue;
      const monthNum = FULL_MONTH_MAP[dm[1].toLowerCase()];
      if (!monthNum) continue;

      const showM = vh.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))\s*show/i) || vh.match(/at\s+(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
      const { hour, min } = parseStartTimeFromText(showM ? showM[1] : '8:00 PM', 20);
      const startIso = makePtIso(Number(dm[3]), monthNum, Number(dm[2]), hour, min);
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || startMs < cutoffMs || startMs > maxWindowMs) continue;

      const roomM = vh.match(/,\s*([^,]+)$/);
      const room = roomM ? roomM[1].trim() : 'Main Stage';
      const dateYmd = startIso.slice(0, 10);
      const dayCount = perDay.get(dateYmd) || 0;
      // Spread picks across the week (prefer Main Stage when capping per-day count)
      if (dayCount >= 2 && room !== 'Main Stage') continue;
      if (dayCount >= 3) continue;

      const imgM = art.match(/<img[^>]+src="([^"]+)"/i);

      out.push({
        id: `elysian-${slugify(title).slice(0, 28)}-${monthNum}${dm[2]}`,
        slug: `elysian-${slugify(title).slice(0, 38)}`,
        title,
        summary: `Eastside alt-comedy, clown & variety on ${room} at The Elysian Theater in Frogtown. Beloved neighborhood comedy stage right off the LA River.`,
        curatedNote: `${room} · 1944 Riverside Dr, Frogtown${isSoldOut ? ' · Currently Sold Out (check standby at door).' : ' · Intimate Eastside comedy theater.'}`,
        category: 'comedy',
        venueName: 'The Elysian Theater',
        address: '1944 Riverside Dr, Frogtown',
        neighborhood: 'eastside',
        subNeighborhood: 'Frogtown',
        lat: 34.1011,
        lng: -118.2485,
        startIso,
        priceLabel: isSoldOut ? '$15–$20 · Sold Out' : '$15–$20 · Elysian',
        ageOrFormat: '18+ · Alt-Comedy',
        lineup: [title, `The Elysian (${room})`],
        source: 'The Elysian Theater',
        parentUrl: rawUrl.startsWith('http') ? rawUrl : `https://calendar.elysiantheater.com${rawUrl}`,
        flyerUrl: sanitizeFlyerUrl(imgM ? imgM[1] : ''),
        tags: ['The Elysian', 'Alt-Comedy', 'Frogtown'],
        hype: scoreHype(room === 'Main Stage' || isSoldOut || /ron lynch|blair socci|clown zoo/i.test(title) ? 245 : 175, 2, false),
        realEvent: true,
      });
      perDay.set(dateYmd, dayCount + 1);
      if (out.length >= 9) break;
    }
    return out;
  } catch (err) {
    console.warn('[ingest] The Elysian Theater LA skipped:', err.message);
    return [];
  }
}

// -----------------------------------------------------------------------------
// SOURCE 10: Camber Places Weekly Things To Do (camberplaces.com/weekly-things-to-do)
// Extracts full structured weekly LA events JSON from Next.js App Router RSC payload!
// -----------------------------------------------------------------------------
async function fetchCamberPlacesWeekly() {
  const PAGE_URL = 'https://www.camberplaces.com/weekly-things-to-do';
  try {
    const res = await fetch(PAGE_URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`CamberPlaces HTTP ${res.status}`);
    const html = await res.text();
    const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)].map((m) => {
      try {
        return JSON.parse(`"${m[1]}"`);
      } catch {
        return m[1];
      }
    });
    const combinedRsc = chunks.join('\n');
    const start = combinedRsc.indexOf('{"events":[');
    if (start === -1) return [];

    // Extract balanced JSON object containing the weekly events array
    let depth = 0;
    let inStr = false;
    let escaped = false;
    let end = -1;
    for (let i = start; i < combinedRsc.length; i++) {
      const ch = combinedRsc[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    if (end === -1) return [];

    const parsed = JSON.parse(combinedRsc.slice(start, end));
    const rawEvents = Array.isArray(parsed?.events) ? parsed.events : [];
    const cutoffMs = Date.now() - 24 * 3600 * 1000;
    const maxMs = Date.now() + 14 * 86400000;

    // Sort chronologically (earliest upcoming first) so Thu/Fri/Sat/Sun/Mon are all well represented
    const valid = rawEvents
      .map((e) => ({ ...e, cleanDate: String(e.dateAt || '').replace(/^\$D/, '') }))
      .filter((e) => {
        if (!e.name || !e.cleanDate) return false;
        const ms = Date.parse(e.cleanDate);
        if (Number.isNaN(ms) || ms < cutoffMs || ms > maxMs) return false;
        const area = e.neighborhood?.name || e.location || '';
        return isInGreaterLA(null, null, `${e.name} ${area} ${e.description || ''}`);
      })
      .sort((a, b) => Date.parse(a.cleanDate) - Date.parse(b.cleanDate));

    const items = [];
    const perDay = new Map();

    for (const e of valid) {
      const dateYmd = e.cleanDate.slice(0, 10);
      const dayCount = perDay.get(dateYmd) || 0;
      if (dayCount >= 7) continue;

      const title = decodeHtml(e.name);
      const desc = decodeHtml(e.description || '');
      const hoodName = decodeHtml(e.neighborhood?.name || e.location || 'Los Angeles');
      const link = typeof e.link === 'string' && e.link.startsWith('http') ? e.link : PAGE_URL;

      // Pick realistic start hour based on daytime vs evening event cues
      const isDaytime = /flea|market|breakfast|brunch|run crew|matcha|coffee|workshop|wreath|painting|ceramic|book|cookie|boat parade|shopping|village|patty melt/i.test(
        `${title} ${desc}`
      );
      const hour = isDaytime ? 12 : 19;
      const startIso = `${dateYmd}T${String(hour).padStart(2, '0')}:00:00-08:00`;

      const geo = matchVenue(`${title} ${hoodName} ${desc}`, `${hoodName}, Los Angeles`, null, null, `${title}-${dateYmd}`);
      const cat = classifyCategory(`${title} ${desc}`, isDaytime ? 'food_drink' : 'party_social');

      // Use Camber CDN photo ONLY if it's a custom uploaded flyer (skip their repeated DEFAULT placeholder)
      const firstImg = e.images?.[0]?.s3File;
      const flyerUrl =
        firstImg?.bucketKey && firstImg?.source !== 'DEFAULT'
          ? `https://main-camber-places.b-cdn.net/${firstImg.bucketKey}`
          : '';

      const dollarM = desc.match(/\$\d+(?:\s*[-–]\s*\$?\d+)?/);
      const isPartiful = /partiful\.com/i.test(link);
      const isLuma = /luma\.com|lu\.ma/i.test(link);
      const isDice = /dice\.fm/i.test(link);
      const priceLabel = dollarM
        ? dollarM[0]
        : /\bfree\b/i.test(`${title} ${desc}`)
        ? 'Free Entry'
        : isPartiful
        ? 'Free / Partiful RSVP'
        : isLuma
        ? 'RSVP on Luma'
        : isDice
        ? 'Ticketed (DICE)'
        : 'See Link / RSVP';

      const venueDisplay = LA_VENUES[Object.keys(LA_VENUES).find((k) => `${title} ${desc}`.toLowerCase().includes(k))]
        ? title.split(/\s+at\s+|\s+@\s+/i)[1]?.trim() || hoodName
        : hoodName;

      items.push({
        id: `camberw-${e.id || slugify(title).slice(0, 28)}`,
        slug: `camber-${slugify(title).slice(0, 38)}`,
        title,
        summary: desc || `Curated LA weekly pick in ${hoodName} from Camber Places.`,
        curatedNote: `Camber Places Weekly Things To Do (${hoodName}) · Auto-synced from camberplaces.com.`,
        category: cat,
        venueName: venueDisplay,
        address: geo.address,
        neighborhood: geo.neighborhood,
        subNeighborhood: hoodName === 'All Across LA' ? geo.sub : hoodName,
        lat: geo.lat,
        lng: geo.lng,
        startIso,
        priceLabel,
        ageOrFormat: isPartiful ? 'Partiful RSVP' : isLuma ? 'Luma RSVP' : isDice ? 'DICE Tickets' : 'Camber Pick',
        lineup: ['Camber Places'],
        source: 'Camber Places',
        parentUrl: link,
        extraUrl: PAGE_URL,
        flyerUrl,
        tags: ['Camber Weekly', hoodName === 'All Across LA' ? 'LA Wide' : hoodName, isPartiful ? 'Partiful' : 'Curated'].filter(Boolean),
        hype: scoreHype(isPartiful || isDice || /rager|party|flea|parade|comedy|movie/i.test(title) ? 235 : 155, 2, isPartiful),
        realEvent: true,
      });

      perDay.set(dateYmd, dayCount + 1);
      if (items.length >= 28) break;
    }

    return items;
  } catch (err) {
    console.warn('[ingest] Camber Places Weekly fetch skipped:', err.message);
    return [];
  }
}

function attachMultiSources(ev) {
  const sources = Array.isArray(ev.sources) ? [...ev.sources] : [];
  if (!sources.some((s) => s.name === ev.source)) {
    sources.push({ name: ev.source, url: ev.parentUrl, kind: 'primary' });
  }
  if (ev.extraUrl && !sources.some((s) => s.url === ev.extraUrl)) {
    sources.push({
      name: ev.extraUrl.includes('curate.la')
        ? 'Curate LA'
        : ev.extraUrl.includes('camberplaces.com')
        ? 'Camber Places Weekly'
        : ev.extraUrl.includes('substack.com')
        ? 'Substack Issue'
        : ev.extraUrl.includes('lu.ma')
        ? 'Luma Calendar'
        : ev.extraUrl.includes('facebook')
        ? 'Facebook Event'
        : 'Event Link',
      url: ev.extraUrl,
      kind: 'aggregator',
    });
  }
  const ig = findInstagramForEvent(ev.title, ev.venueName, ev.source, ev.summary);
  if (ig && !sources.some((s) => s.kind === 'instagram')) {
    sources.push({ name: ig.label, handle: ig.handle, url: ig.url, kind: 'instagram' });
  }
  ev.sources = sources;
  if (ig) ev.instagramPost = ig;
  ev.hype.sourceMentions = Math.max(ev.hype.sourceMentions || 1, sources.length);
  delete ev.extraUrl;
  return ev;
}

async function main() {
  console.log('[ingest] Pulling 17 live LA feeds (incl. Lodge Room, Teragram, Bellwether, Venice West, Dynasty, Elysian, Largo, Camber Weekly & 9 LA Substacks) + live Open-Meteo weather...');
  const [
    weather,
    raEvents,
    hzEvents,
    lumaEvents,
    founderEvents,
    camberWeeklyEvents,
    largoEvents,
    lodgeRoomEvents,
    teragramEvents,
    bellwetherEvents,
    veniceWestEvents,
    dynastyEvents,
    elysianEvents,
    timeoutEvents,
    vidiotsEvents,
    curateEvents,
    substackResult,
  ] = await Promise.all([
    fetchLaWeather(),
    fetchResidentAdvisorLA(),
    fetch19hzLA(),
    fetchLumaLA(),
    fetchLumaFounderCalendars(),
    fetchCamberPlacesWeekly(),
    fetchLargoLA(),
    fetchLodgeRoomLA(),
    fetchTeragramLA(),
    fetchBellwetherLA(),
    fetchVeniceWestLA(),
    fetchDynastyTypewriterLA(),
    fetchElysianTheaterLA(),
    fetchTimeOutLA(),
    fetchVidiotsLA(),
    fetchCurateLA(),
    fetchLaSubstacks(),
  ]);

  const substackEvents = substackResult.events || [];
  let substackDispatches = substackResult.dispatches || [];

  // If a datacenter runner hits transient Substack 403s, keep last-known valid dispatches instead of wiping to []
  if (!substackDispatches.length && fs.existsSync(OUT_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUT_PATH, 'utf-8'));
      if (Array.isArray(prev.substackDispatches) && prev.substackDispatches.length) {
        substackDispatches = prev.substackDispatches;
        console.log(`[ingest] Preserved ${substackDispatches.length} cached Substack dispatches after transient empty fetch.`);
      }
    } catch {}
  }

  // Enrich 19hz, Substack & Camber Places Weekly events with real og:image posters from Partiful/Luma/DICE/ticket links
  await Promise.all(
    [...hzEvents, ...substackEvents, ...camberWeeklyEvents].map(async (ev) => {
      if (!ev.flyerUrl && ev.parentUrl) {
        const og = await fetchOgImage(ev.parentUrl);
        if (og) ev.flyerUrl = og;
      }
    })
  );

  let baseline = [];
  if (fs.existsSync(SEED_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(SEED_PATH, 'utf-8'));
      baseline = (Array.isArray(raw.events) ? raw.events : []).map((ev) => {
        const cat = classifyCategory(`${ev.title} ${ev.venueName} ${ev.summary} ${(ev.tags || []).join(' ')}`, 'live_music');
        // Only keep real verified external URLs; drop generic placeholder ./flyers/*.jpg so UI renders bespoke event-specific flyers
        const realFlyer = sanitizeFlyerUrl(ev.flyerUrl || '');
        return {
          ...ev,
          category: cat,
          ageOrFormat: ev.ageOrFormat || (cat === 'comedy' ? '18+ / Comedy' : cat === 'warehouse' ? '21+' : 'All Ages'),
          lineup: Array.isArray(ev.lineup) ? ev.lineup : [],
          flyerUrl: realFlyer,
        };
      });
    } catch {}
  }

  console.log(
    `[ingest] Pulled LIVE: RA=${raEvents.length}, 19hz=${hzEvents.length}, Luma=${lumaEvents.length}, Founders/Tech=${founderEvents.length}, CamberWeekly=${camberWeeklyEvents.length}, LodgeRoom=${lodgeRoomEvents.length}, Teragram=${teragramEvents.length}, Bellwether=${bellwetherEvents.length}, VeniceWest=${veniceWestEvents.length}, Largo=${largoEvents.length}, Dynasty=${dynastyEvents.length}, Elysian=${elysianEvents.length}, Substacks=${substackEvents.length} (${substackDispatches.length} pubs), TimeOut=${timeoutEvents.length}, Vidiots=${vidiotsEvents.length}, CurateLA=${curateEvents.length}, Baseline=${baseline.length}`
  );

  // Interleave sources with rich CDN flyers first, then music/comedy venues, Camber Weekly, 19hz & verified baseline
  const combined = [
    ...raEvents,
    ...lodgeRoomEvents,
    ...bellwetherEvents,
    ...teragramEvents,
    ...veniceWestEvents,
    ...largoEvents,
    ...dynastyEvents,
    ...elysianEvents,
    ...substackEvents,
    ...camberWeeklyEvents,
    ...founderEvents,
    ...curateEvents,
    ...vidiotsEvents,
    ...timeoutEvents,
    ...lumaEvents,
    ...hzEvents,
    ...baseline,
  ];

  // Keep events from today's 4am PT onward (14h lookback covers tonight's active shows!)
  const cutoffMs = Date.now() - 14 * 3600 * 1000;
  const dedup = new Map();
  const seenTitleDates = [];

  for (const rawEv of combined) {
    const startMs = Date.parse(rawEv.startIso);
    if (Number.isNaN(startMs) || startMs < cutoffMs) continue;
    rawEv.flyerUrl = sanitizeFlyerUrl(rawEv.flyerUrl || '');
    const ev = attachMultiSources(rawEv);
    const titlePrefix = slugify(ev.title).slice(0, 18);
    const key = `${ev.startIso.slice(0, 10)}::${titlePrefix}`;
    const nearMatch =
      dedup.get(key) ||
      seenTitleDates.find((s) => s.prefix === titlePrefix && Math.abs(s.startMs - startMs) <= 2 * 86400000)?.ev;

    if (nearMatch) {
      // Merge sources from duplicate listing into the primary event!
      for (const s of ev.sources) {
        if (!nearMatch.sources.some((ex) => ex.name === s.name)) {
          nearMatch.sources.push(s);
        }
      }
      if (!nearMatch.flyerUrl && ev.flyerUrl) nearMatch.flyerUrl = ev.flyerUrl;
      nearMatch.hype.sourceMentions = Math.max(nearMatch.hype.sourceMentions + 1, nearMatch.sources.length);
      nearMatch.hype.score = Math.min(99, nearMatch.hype.score + 2);
      if (nearMatch.hype.score >= 90) nearMatch.hype.tier = 'critical';
      continue;
    }
    dedup.set(key, ev);
    seenTitleDates.push({ prefix: titlePrefix, startMs, ev });
  }

  const byHypeThenDate = (a, b) => b.hype.score - a.hype.score || Date.parse(a.startIso) - Date.parse(b.startIso);
  const allDeduped = Array.from(dedup.values());

  // Protect balanced category representation so high-volume warehouse/party feeds never crowd out Live Music or Comedy
  const protectedLiveMusic = allDeduped.filter((e) => e.category === 'live_music').sort(byHypeThenDate).slice(0, 16);
  const protectedComedy = allDeduped.filter((e) => e.category === 'comedy').sort(byHypeThenDate).slice(0, 12);
  const protectedCore = allDeduped.filter(
    (e) => e.category === 'networking' || e.source === 'Verci LA' || e.source === 'Camber Places'
  );

  const protectedMap = new Map();
  for (const e of [...protectedLiveMusic, ...protectedComedy, ...protectedCore]) {
    protectedMap.set(e.id, e);
  }
  const protectedKeep = Array.from(protectedMap.values());
  const protectedIds = new Set(protectedMap.keys());

  const otherKeep = allDeduped
    .filter((e) => !protectedIds.has(e.id))
    .sort(byHypeThenDate)
    .slice(0, 88);
  const finalEvents = [...protectedKeep, ...otherKeep].sort(byHypeThenDate);

  // Sync Camber Substack dispatch count to reflect live Camber Places Weekly items mapped
  const camberDispatch = substackDispatches.find((d) => d.name === 'Camber');
  if (camberDispatch) {
    camberDispatch.eventsParsed = finalEvents.filter((e) => e.source === 'Camber Places').length;
    camberDispatch.filterSource = 'Camber Places';
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    weather,
    liveSourcesFetched: {
      residentAdvisor: raEvents.length,
      hz19: hzEvents.length,
      luma: lumaEvents.length,
      foundersTech: founderEvents.length,
      camberPlaces: camberWeeklyEvents.length,
      lodgeRoom: lodgeRoomEvents.length,
      teragram: teragramEvents.length,
      bellwether: bellwetherEvents.length,
      veniceWest: veniceWestEvents.length,
      largo: largoEvents.length,
      dynastyTypewriter: dynastyEvents.length,
      elysianTheater: elysianEvents.length,
      substacks: substackEvents.length,
      substackPubs: substackDispatches.length,
      timeOutLA: timeoutEvents.length,
      vidiots: vidiotsEvents.length,
      curateLA: curateEvents.length,
      verifiedBaseline: baseline.length,
    },
    substackDispatches,
    totalEvents: finalEvents.length,
    events: finalEvents,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2), 'utf-8');
  console.log(`[ingest] Wrote ${finalEvents.length} 100% real LA events + ${substackDispatches.length} live LA Substack dispatches to ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
