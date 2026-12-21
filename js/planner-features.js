(() => {
  'use strict';

  // ===========================================================================
  // CONSTANTS & STORAGE KEYS
  // ===========================================================================
  const LA_TZ = 'America/Los_Angeles';
  const LA_CENTER = [34.062, -118.305];
  const LA_BOUNDS = { minLat: 33.6, maxLat: 34.4, minLng: -118.8, maxLng: -117.8 };
  const DEFAULT_EVENT_DURATION_MS = 2.5 * 60 * 60 * 1000;

  const GOING_TOPIC = 'sup-tonight-la-going-v1-a8f3c';
  const GOING_MINE_KEY = 'suptonight-going-mine-v1';
  const GOING_STATE_KEY = 'suptonight-going-state-v1';
  const GOING_CLIENT_KEY = 'suptonight-going-cid-v1';
  const PAIRINGS_STORAGE_KEY = 'suptonight-plan-pairings-v1';
  const RATE_LIMIT_PREFIX = 'suptonight-rl-v1:';

  const DEFAULT_CATEGORIES = {
    warehouse:    { label: 'Warehouse & Club',      short: 'Warehouse',      icon: '⚡', color: '#FF3B30' },
    live_music:   { label: 'Live Music & Indie',    short: 'Live Music',     icon: '🎸', color: '#3B82F6' },
    comedy:       { label: 'Comedy & Variety',      short: 'Comedy',         icon: '🎭', color: '#EC4899' },
    film:         { label: '35mm & Film',           short: '35mm Film',      icon: '🎞️', color: '#F59E0B' },
    art_gallery:  { label: 'Art & Galleries',       short: 'Galleries',      icon: '🖼️', color: '#06B6D4' },
    food_drink:   { label: 'Food, Wine & Markets',  short: 'Food & Wine',    icon: '🍷', color: '#F97316' },
    party_social: { label: 'Parties & Mixers',      short: 'Parties',        icon: '🪩', color: '#A3E635' },
    outdoors:     { label: 'Daytime & Outdoors',    short: 'Outdoors',       icon: '🌴', color: '#10B981' },
    networking:   { label: 'Founders & Networking', short: 'Founders & Net', icon: '🤝', color: '#A855F7' },
  };

  const DEFAULT_HYPE_META = {
    critical: { label: 'CRITICAL / PACKED', short: 'CRIT',  code: 'LVL-5', color: '#EF4444', bars: 5 },
    high:     { label: 'HIGH SIGNAL / HOT', short: 'HOT',   code: 'LVL-4', color: '#F97316', bars: 4 },
    elevated: { label: 'ELEVATED / SOLID',  short: 'WARM',  code: 'LVL-3', color: '#EAB308', bars: 3 },
    lowkey:   { label: 'LOW-KEY / CHILL',   short: 'CHILL', code: 'LVL-2', color: '#22C55E', bars: 2 },
  };

  // ===========================================================================
  // INTERNAL HELPERS (DATE, ESCAPING, FALLBACK CSS, MODAL LIFECYCLE)
  // ===========================================================================
  const laDayFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: LA_TZ, weekday: 'short', month: 'short', day: 'numeric',
  });
  const laTimeFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: LA_TZ, hour: 'numeric', minute: '2-digit', hour12: true,
  });
  const laPartsFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: LA_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  });

  function defaultEsc(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeHttpUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return '';
  }

  function toValidDate(input) {
    if (!input) return null;
    if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function defaultFmtDay(dt) {
    const d = toValidDate(dt);
    return d ? laDayFmt.format(d).replace(',', '') : 'Upcoming';
  }

  function defaultFmtTime(dt) {
    const d = toValidDate(dt);
    return d ? laTimeFmt.format(d).replace(':00 ', ' ') : '';
  }

  function computeDayKey(dt) {
    const d = toValidDate(dt);
    if (!d) return '9999-99-99';
    const shifted = new Date(d.getTime() - 4 * 3600 * 1000);
    const parts = laPartsFmt.formatToParts(shifted);
    let y = '0000', m = '01', day = '01';
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].type === 'year') y = parts[i].value;
      else if (parts[i].type === 'month') m = parts[i].value;
      else if (parts[i].type === 'day') day = parts[i].value;
    }
    return `${y}-${m}-${day}`;
  }

  function getAppBaseUrl() {
    if (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null') {
      return `${window.location.origin}${window.location.pathname}`;
    }
    return 'https://ericzawo.github.io/sup-tonight-la-preview/';
  }

  function getEventMapUrl(ev) {
    const key = ev?.slug || ev?.id || '';
    return `${getAppBaseUrl()}#event=${encodeURIComponent(key)}`;
  }

  function slugifyFilename(str = 'sup-tonight-la') {
    const cleaned = String(str)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    return cleaned || 'sup-tonight-la';
  }

  function buildFlyerOnError(ev, escFn) {
    const id = escFn(ev?.id || '');
    const cat = escFn(ev?.category || 'warehouse');
    return `if(window.__fbFlyer){window.__fbFlyer(this,'${id}','${cat}');}else{this.onerror=null;this.style.visibility='hidden';}`;
  }

  let activeEscHandler = null;
  function attachModalEscape(closeFn) {
    if (typeof document === 'undefined') return;
    if (activeEscHandler) {
      document.removeEventListener('keydown', activeEscHandler);
      activeEscHandler = null;
    }
    activeEscHandler = (e) => {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', activeEscHandler);
        activeEscHandler = null;
        closeFn();
      }
    };
    document.addEventListener('keydown', activeEscHandler);
  }

  function detachModalEscape() {
    if (typeof document !== 'undefined' && activeEscHandler) {
      document.removeEventListener('keydown', activeEscHandler);
      activeEscHandler = null;
    }
  }

  function ensureBaseStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('sup-planner-v2-base-styles')) return;
    const style = document.createElement('style');
    style.id = 'sup-planner-v2-base-styles';
    style.textContent = `
      .timeline-day-group { display: flex; flex-direction: column; gap: 0; }
      .timeline-day-head {
        display: flex; align-items: center; gap: 8px;
        padding: 4px 0 8px;
        font-family: var(--font-mono); font-size: 10.5px; font-weight: 800;
        letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-sun, #F4C430);
      }
      .timeline-day-head::after {
        content: ''; flex: 1; height: 1px; background: var(--border-strong, #323946);
      }
      .sup-stack-row {
        display: grid; grid-template-columns: 54px minmax(0, 1fr); gap: 10px;
        padding: 10px; background: var(--bg-panel-alt, #181B23);
        border: 1px solid var(--border-strong, #323946); border-radius: 3px;
        cursor: pointer; transition: border-color 0.12s, background 0.12s;
      }
      .sup-stack-row:hover {
        background: var(--bg-panel-hover, #1E222D);
        border-color: var(--accent-sun, #F4C430);
      }
    `;
    document.head.insertBefore(style, document.head.firstChild);
  }

  // ===========================================================================
  // 1. ◎ NEAR ME — GEOLOCATION + DISTANCE UTILITIES
  // ===========================================================================
  let userLocation = null;
  let userLocationMarker = null;
  let geoRequestInFlight = false;

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  /**
   * Computes great-circle distance in statute miles between two lat/lng points.
   */
  function haversineMiles(lat1, lng1, lat2, lng2) {
    const a1 = Number(lat1);
    const o1 = Number(lng1);
    const a2 = Number(lat2);
    const o2 = Number(lng2);
    if (!Number.isFinite(a1) || !Number.isFinite(o1) || !Number.isFinite(a2) || !Number.isFinite(o2)) {
      return NaN;
    }
    const R = 3958.7613;
    const dLat = toRad(a2 - a1);
    const dLng = toRad(o2 - o1);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * sinLng * sinLng;
    return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  }

  /**
   * Compact human-readable distance string, e.g. '0.4 mi', '3.2 mi', '12 mi'.
   */
  function formatDistance(miles) {
    const n = Number(miles);
    if (!Number.isFinite(n) || n < 0) return '';
    if (n < 0.1) return '<0.1 mi';
    if (n < 10) return `${n.toFixed(1)} mi`;
    return `${Math.round(n)} mi`;
  }

  /**
   * Rough LA city drive-time estimate, e.g. '~9 min'.
   */
  function estimateDriveMin(miles) {
    const n = Number(miles);
    if (!Number.isFinite(n) || n < 0) return '';
    const mins = Math.max(2, Math.round(n * 2.8 + 2));
    return `~${mins} min`;
  }

  function getUserLocation() {
    return userLocation ? { ...userLocation } : null;
  }

  function distanceFromUser(evOrLat, maybeLng) {
    if (!userLocation) return null;
    const lat = typeof evOrLat === 'object' && evOrLat !== null ? evOrLat.lat : evOrLat;
    const lng = typeof evOrLat === 'object' && evOrLat !== null ? evOrLat.lng : maybeLng;
    const miles = haversineMiles(userLocation.lat, userLocation.lng, lat, lng);
    return Number.isFinite(miles) ? miles : null;
  }

  function clearUserLocationMarker(map) {
    if (!userLocationMarker) return;
    try {
      if (map && typeof map.removeLayer === 'function') {
        map.removeLayer(userLocationMarker);
      } else if (typeof userLocationMarker.remove === 'function') {
        userLocationMarker.remove();
      }
    } catch {}
    userLocationMarker = null;
  }

  function plotUserLocationMarker(map, lat, lng) {
    if (!map || typeof window === 'undefined' || typeof window.L === 'undefined') return;
    ensureBaseStyles();
    clearUserLocationMarker(map);
    try {
      const icon = window.L.divIcon({
        className: 'user-loc-wrapper',
        html: '<div class="user-loc-dot" title="Your location"><div class="user-loc-pulse" aria-hidden="true"></div></div>',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      userLocationMarker = window.L.marker([lat, lng], {
        icon,
        interactive: false,
        keyboard: false,
        zIndexOffset: 1200,
      }).addTo(map);
    } catch {}
  }

  function isWithinGreaterLA(lat, lng) {
    return (
      lat >= LA_BOUNDS.minLat &&
      lat <= LA_BOUNDS.maxLat &&
      lng >= LA_BOUNDS.minLng &&
      lng <= LA_BOUNDS.maxLng
    );
  }

  /**
   * Requests client-side browser geolocation (7s timeout, zero server tracking),
   * plots glowing blue user marker on `map`, and toggles OFF if already active.
   */
  function requestUserLocation({ map, onUpdate, showToast } = {}) {
    const notify = typeof showToast === 'function' ? showToast : () => {};
    const emit = typeof onUpdate === 'function' ? onUpdate : () => {};

    // Toggle OFF if already active
    if (userLocation) {
      userLocation = null;
      clearUserLocationMarker(map);
      emit(null);
      notify('Near Me turned off');
      return Promise.resolve(null);
    }

    if (geoRequestInFlight) {
      return Promise.resolve(null);
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      notify('Location is not available in this browser');
      emit(null);
      return Promise.resolve(null);
    }

    geoRequestInFlight = true;

    return new Promise((resolve) => {
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            geoRequestInFlight = false;
            const lat = Number(pos?.coords?.latitude);
            const lng = Number(pos?.coords?.longitude);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
              notify('Could not read your coordinates right now');
              emit(null);
              resolve(null);
              return;
            }
            const inLA = isWithinGreaterLA(lat, lng);
            userLocation = {
              lat,
              lng,
              label: inLA ? 'Near You' : 'Your Location',
            };
            plotUserLocationMarker(map, lat, lng);
            if (inLA) {
              if (map && typeof map.flyTo === 'function') {
                map.flyTo([lat, lng], 13, { duration: 0.85 });
              }
              notify('◎ Near Me active — showing distances from you');
            } else {
              if (map && typeof map.flyTo === 'function') {
                map.flyTo(LA_CENTER, 12, { duration: 0.85 });
              }
              notify('Using your distance — flying to Central LA');
            }
            const snapshot = { ...userLocation };
            emit(snapshot);
            resolve(snapshot);
          },
          (err) => {
            geoRequestInFlight = false;
            const code = err && typeof err.code === 'number' ? err.code : 0;
            if (code === 1) {
              notify('Location permission wasn\'t enabled — enable location access to use Near Me');
            } else if (code === 3) {
              notify('Location lookup timed out — try Near Me again');
            } else {
              notify('Location isn\'t available right now — browse by neighborhood instead');
            }
            emit(null);
            resolve(null);
          },
          {
            enableHighAccuracy: false,
            timeout: 7000,
            maximumAge: 180000,
          }
        );
      } catch {
        geoRequestInFlight = false;
        notify('Location wasn\'t enabled in this browser');
        emit(null);
        resolve(null);
      }
    });
  }

  // ===========================================================================
  // 2. 1-TAP CALENDAR EXPORT (.ics RFC 5545 + GOOGLE CALENDAR)
  // ===========================================================================
  function formatUtcTimestamp(date) {
    const d = toValidDate(date);
    if (!d) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return (
      d.getUTCFullYear() +
      pad(d.getUTCMonth() + 1) +
      pad(d.getUTCDate()) +
      'T' +
      pad(d.getUTCHours()) +
      pad(d.getUTCMinutes()) +
      pad(d.getUTCSeconds()) +
      'Z'
    );
  }

  function resolveEventWindow(ev) {
    const start = toValidDate(ev?.start || ev?.startIso);
    if (!start) return null;
    const rawEnd = toValidDate(ev?.end || ev?.endIso);
    const end = rawEnd && rawEnd.getTime() > start.getTime()
      ? rawEnd
      : new Date(start.getTime() + DEFAULT_EVENT_DURATION_MS);
    return { start, end };
  }

  function buildEventLocation(ev) {
    const venue = String(ev?.venueName || '').trim();
    const addr = String(ev?.address || '').trim();
    if (venue && addr) {
      if (addr.toLowerCase().includes(venue.toLowerCase())) return addr;
      return `${venue}, ${addr}`;
    }
    return venue || addr || (ev?.subNeighborhood ? `${ev.subNeighborhood}, Los Angeles, CA` : 'Los Angeles, CA');
  }

  function buildEventDescription(ev) {
    const lines = [];
    if (ev?.summary) lines.push(String(ev.summary).trim());
    if (ev?.priceLabel) lines.push(`Cover / Tickets: ${ev.priceLabel}`);
    if (ev?.subNeighborhood) lines.push(`Area: ${ev.subNeighborhood}`);
    const mapUrl = getEventMapUrl(ev);
    lines.push(`Sup Tonight LA Map: ${mapUrl}`);
    const ticketUrl = safeHttpUrl(ev?.parentUrl);
    if (ticketUrl) lines.push(`Tickets / Source: ${ticketUrl}`);
    return lines.join('\n');
  }

  /**
   * Returns a valid Google Calendar template URL for an event.
   */
  function buildGoogleCalUrl(ev) {
    if (!ev) return 'https://calendar.google.com/calendar/render?action=TEMPLATE';
    const win = resolveEventWindow(ev);
    const params = new URLSearchParams();
    params.set('action', 'TEMPLATE');
    params.set('text', String(ev.title || 'Sup Tonight LA Event'));
    if (win) {
      params.set('dates', `${formatUtcTimestamp(win.start)}/${formatUtcTimestamp(win.end)}`);
    }
    params.set('location', buildEventLocation(ev));
    params.set('details', buildEventDescription(ev));
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  function escapeIcsText(str = '') {
    return String(str)
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  /**
   * Folds a single RFC 5545 content line to <= 75 UTF-8 octets per line.
   */
  function foldIcsLine(line) {
    const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
    const byteLen = (s) => (encoder ? encoder.encode(s).length : s.length);
    if (byteLen(line) <= 75) return line;

    const out = [];
    let current = '';
    let maxBytes = 75;
    for (const ch of line) {
      const next = current + ch;
      if (byteLen(next) > maxBytes && current.length > 0) {
        out.push(current);
        current = ch;
        maxBytes = 74; // Account for leading single space on continuation lines
      } else {
        current = next;
      }
    }
    if (current) out.push(current);
    return out.join('\r\n ');
  }

  function buildVEventLines(ev, dtstamp, uidSuffix = '') {
    const win = resolveEventWindow(ev);
    if (!win) return [];
    const uidBase = slugifyFilename(ev.slug || ev.id || ev.title || 'event');
    const lines = [
      'BEGIN:VEVENT',
      `UID:${uidBase}${uidSuffix}@suptonight.la`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${formatUtcTimestamp(win.start)}`,
      `DTEND:${formatUtcTimestamp(win.end)}`,
      `SUMMARY:${escapeIcsText(ev.title || 'Sup Tonight LA Event')}`,
      `LOCATION:${escapeIcsText(buildEventLocation(ev))}`,
      `DESCRIPTION:${escapeIcsText(buildEventDescription(ev))}`,
    ];
    const url = safeHttpUrl(ev.parentUrl) || getEventMapUrl(ev);
    if (url) lines.push(`URL:${url}`);
    if (Number.isFinite(Number(ev.lat)) && Number.isFinite(Number(ev.lng))) {
      lines.push(`GEO:${Number(ev.lat).toFixed(5)};${Number(ev.lng).toFixed(5)}`);
    }
    lines.push('END:VEVENT');
    return lines;
  }

  function buildIcsContent(eventsList, calName = 'Sup Tonight LA') {
    const list = Array.isArray(eventsList) ? eventsList.filter(Boolean) : [];
    const dtstamp = formatUtcTimestamp(new Date());
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Sup Tonight LA//Event Radar V2//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${escapeIcsText(calName)}`,
    ];
    list.forEach((ev, idx) => {
      const vevent = buildVEventLines(ev, dtstamp, list.length > 1 ? `-${idx + 1}` : '');
      if (vevent.length) lines.push(...vevent);
    });
    lines.push('END:VCALENDAR');
    return lines.map(foldIcsLine).join('\r\n') + '\r\n';
  }

  function triggerIcsDownload(icsContent, filename) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return false;
    }
    try {
      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try { document.body.removeChild(a); } catch {}
        try { URL.revokeObjectURL(url); } catch {}
      }, 250);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Generates a valid RFC 5545 .ics file for a single event and triggers download.
   */
  function downloadIcs(ev) {
    if (!ev) return '';
    const ics = buildIcsContent([ev], ev.title || 'Sup Tonight LA');
    const filename = `${slugifyFilename(ev.slug || ev.title || 'sup-tonight-event')}.ics`;
    triggerIcsDownload(ics, filename);
    return ics;
  }

  /**
   * Bundles all events in a Weekend Plan (plus optional paired evening spots)
   * into one multi-VEVENT .ics calendar download.
   */
  function downloadPlanIcs(planTitle, picks, options = {}) {
    const title = String(planTitle || 'Sup Tonight LA Weekend Plan').trim();
    const list = Array.isArray(picks) ? picks.filter(Boolean) : [];
    const sorted = [...list].sort((a, b) => {
      const da = toValidDate(a.start || a.startIso)?.getTime() || 0;
      const db = toValidDate(b.start || b.startIso)?.getTime() || 0;
      return da - db;
    });

    const calendarEntries = [];
    const spotsById = new Map(
      (Array.isArray(options.spots) ? options.spots : []).map((s) => [s.id, s])
    );
    const pairings = options.pairings && typeof options.pairings === 'object' ? options.pairings : null;

    sorted.forEach((ev) => {
      const win = resolveEventWindow(ev);
      const pair = pairings && ev.slug ? pairings[ev.slug] : null;
      if (win && pair && pair.pre && spotsById.has(pair.pre)) {
        const sp = spotsById.get(pair.pre);
        const preStart = new Date(win.start.getTime() - 90 * 60 * 1000);
        calendarEntries.push({
          slug: `${ev.slug}-pre-${sp.id}`,
          title: `${sp.icon || '🍸'} Pre-Stop: ${sp.name} (before ${ev.title})`,
          venueName: sp.name,
          address: sp.address,
          subNeighborhood: sp.sub,
          lat: sp.lat,
          lng: sp.lng,
          start: preStart,
          end: win.start,
          summary: `${sp.vibe || ''} (${sp.hours || ''})`.trim(),
          priceLabel: sp.price || '',
          parentUrl: getEventMapUrl(ev),
        });
      }

      calendarEntries.push(ev);

      if (win && pair && pair.post && spotsById.has(pair.post)) {
        const sp = spotsById.get(pair.post);
        const postStart = win.end;
        const postEnd = new Date(postStart.getTime() + 90 * 60 * 1000);
        calendarEntries.push({
          slug: `${ev.slug}-post-${sp.id}`,
          title: `${sp.icon || '🍸'} Late Stop: ${sp.name} (after ${ev.title})`,
          venueName: sp.name,
          address: sp.address,
          subNeighborhood: sp.sub,
          lat: sp.lat,
          lng: sp.lng,
          start: postStart,
          end: postEnd,
          summary: `${sp.vibe || ''} (${sp.hours || ''})`.trim(),
          priceLabel: sp.price || '',
          parentUrl: getEventMapUrl(ev),
        });
      }
    });

    const ics = buildIcsContent(calendarEntries, title);
    const filename = `${slugifyFilename(title)}.ics`;
    triggerIcsDownload(ics, filename);
    return ics;
  }

  // ===========================================================================
  // 3. "✦ TOP 5 PICKS" QUICK EDITORIAL DIGEST
  // ===========================================================================
  const TOP5_LANES = [
    {
      id: 'party_warehouse',
      icon: '🔥',
      label: 'Best Party / Warehouse',
      accent: '#FF3B30',
      match: (ev) => ev.category === 'warehouse' || ev.category === 'party_social',
      bonus: (ev) => (ev.category === 'warehouse' ? 2 : 0),
    },
    {
      id: 'live_show',
      icon: '🎸',
      label: 'Best Live Show',
      accent: '#3B82F6',
      match: (ev) => ev.category === 'live_music',
      bonus: () => 0,
    },
    {
      id: 'comedy',
      icon: '🎭',
      label: 'Best Comedy / Variety',
      accent: '#EC4899',
      match: (ev) => ev.category === 'comedy',
      bonus: () => 0,
    },
    {
      id: 'film_art',
      icon: '🎞️',
      label: 'Best 35mm / Art Opening',
      accent: '#F59E0B',
      match: (ev) => ev.category === 'film' || ev.category === 'art_gallery',
      bonus: (ev) => (ev.category === 'film' ? 1 : 0),
    },
    {
      id: 'free_daytime',
      icon: '🎟',
      label: 'Best Free / Daytime Move',
      accent: '#10B981',
      match: (ev) =>
        /^free/i.test(String(ev.priceLabel || '')) ||
        ev.category === 'food_drink' ||
        ev.category === 'outdoors',
      bonus: (ev) => {
        const isFree = /^free/i.test(String(ev.priceLabel || ''));
        const isDaytimeCat = ev.category === 'food_drink' || ev.category === 'outdoors';
        return (isDaytimeCat ? 6 : 0) + (isFree ? 4 : 0);
      },
      preferDistinctCategory: true,
    },
  ];

  function eventDedupKey(ev) {
    const title = String(ev?.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const venue = String(ev?.venueName || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return `${title}@@${venue}`;
  }

  function rankEventsDeterministic(list, extraBonusFn) {
    return [...list].sort((a, b) => {
      const scoreA = (Number(a.hype?.score) || 0) + (a.isTonight ? 10 : 0) + (extraBonusFn ? extraBonusFn(a) : 0);
      const scoreB = (Number(b.hype?.score) || 0) + (b.isTonight ? 10 : 0) + (extraBonusFn ? extraBonusFn(b) : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      const rsvpDiff = (Number(b.hype?.rsvpCount) || 0) - (Number(a.hype?.rsvpCount) || 0);
      if (rsvpDiff !== 0) return rsvpDiff;
      const tA = toValidDate(a.start || a.startIso)?.getTime() || 0;
      const tB = toValidDate(b.start || b.startIso)?.getTime() || 0;
      if (tA !== tB) return tA - tB;
      return String(a.slug || a.id || '').localeCompare(String(b.slug || b.id || ''));
    });
  }

  /**
   * Deterministically picks up to 5 standout, non-duplicate LA picks across 5 distinct lanes,
   * gracefully filling remaining slots with highest-hype distinct-category events.
   */
  function getTop5Picks(events, activeDayMatcher) {
    const allEvents = Array.isArray(events) ? events.filter(Boolean) : [];
    if (!allEvents.length) return [];

    const matched = typeof activeDayMatcher === 'function'
      ? allEvents.filter((ev) => {
          try { return Boolean(activeDayMatcher(ev)); } catch { return true; }
        })
      : allEvents;
    const primaryPool = matched.length ? matched : allEvents;

    const picks = [];
    const usedIds = new Set();
    const usedKeys = new Set();
    const usedCats = new Set();

    function canUse(ev) {
      const id = ev.id || ev.slug;
      const key = eventDedupKey(ev);
      if (id && usedIds.has(id)) return false;
      if (usedKeys.has(key)) return false;
      return true;
    }

    function take(ev, lane) {
      const id = ev.id || ev.slug;
      if (id) usedIds.add(id);
      usedKeys.add(eventDedupKey(ev));
      if (ev.category) usedCats.add(ev.category);
      picks.push({
        ...ev,
        event: ev,
        lane: {
          id: lane.id,
          icon: lane.icon,
          label: lane.label,
          accent: lane.accent,
        },
        laneLabel: `${lane.icon} ${lane.label}`,
      });
    }

    // Pass 1: Fill each of the 5 editorial lanes from primaryPool
    TOP5_LANES.forEach((lane) => {
      let candidates = primaryPool.filter((ev) => canUse(ev) && lane.match(ev));
      if (lane.preferDistinctCategory && candidates.length) {
        const distinctCat = candidates.filter((ev) => !ev.category || !usedCats.has(ev.category));
        if (distinctCat.length) candidates = distinctCat;
      }
      if (candidates.length) {
        const winner = rankEventsDeterministic(candidates, lane.bonus)[0];
        if (winner) take(winner, lane);
      }
    });

    // Pass 2: Backfill remaining slots with highest-hype distinct-category events
    if (picks.length < 5) {
      const rankedPrimary = rankEventsDeterministic(primaryPool);
      for (const ev of rankedPrimary) {
        if (picks.length >= 5) break;
        if (!canUse(ev)) continue;
        if (ev.category && usedCats.has(ev.category)) continue;
        const catMeta = DEFAULT_CATEGORIES[ev.category] || { icon: '✦', short: 'LA Move', color: '#F4C430' };
        take(ev, {
          id: `standout_${ev.category || picks.length}`,
          icon: catMeta.icon,
          label: `Top ${catMeta.short} Pick`,
          accent: catMeta.color,
        });
      }
    }

    // Pass 3: If still under 5, backfill with any remaining highest-hype from primaryPool, then allEvents
    if (picks.length < 5) {
      const fallbackPools = [rankEventsDeterministic(primaryPool), rankEventsDeterministic(allEvents)];
      for (const pool of fallbackPools) {
        for (const ev of pool) {
          if (picks.length >= 5) break;
          if (!canUse(ev)) continue;
          const catMeta = DEFAULT_CATEGORIES[ev.category] || { icon: '✦', short: 'LA Move', color: '#F4C430' };
          take(ev, {
            id: `editor_${picks.length}`,
            icon: '✦',
            label: `Editor Standout · ${catMeta.short}`,
            accent: catMeta.color,
          });
        }
      }
    }

    return picks.slice(0, 5);
  }

  /**
   * Renders the sleek dark editorial "✦ Top 5 Picks" modal / bottom-sheet.
   */
  function openTop5Modal({
    modal,
    events = [],
    matchesDay,
    CATEGORIES = DEFAULT_CATEGORIES,
    HYPE_META = DEFAULT_HYPE_META,
    esc = defaultEsc,
    selectEvent,
    togglePlan,
    state = { plannedSlugs: [] },
    closeModal,
    formatDistance: fmtDist = formatDistance,
  } = {}) {
    ensureBaseStyles();
    const modalEl = modal || (typeof document !== 'undefined' ? document.getElementById('modal-root') : null);
    if (!modalEl) return;

    const doClose = () => {
      detachModalEscape();
      if (typeof closeModal === 'function') {
        closeModal();
      } else {
        modalEl.classList.add('hidden');
        modalEl.innerHTML = '';
      }
    };

    const picks = getTop5Picks(events, matchesDay);
    const loc = getUserLocation();

    modalEl.classList.remove('hidden');

    function draw() {
      const planned = new Set(Array.isArray(state?.plannedSlugs) ? state.plannedSlugs : []);
      modalEl.innerHTML = `
        <div id="top5-box" class="modal-window" role="dialog" aria-modal="true" aria-label="Top 5 LA Picks" style="width:min(680px,100%);">
          <div class="sheet-handle" aria-hidden="true"></div>
          <div class="window-titlebar">
            <span>✦ TOP ${picks.length} LA PICKS · EDITORIAL DIGEST</span>
            <button id="top5-close" type="button" class="window-close" aria-label="Close Top 5 Picks">✕</button>
          </div>
          <div class="modal-body" style="gap:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;background:var(--bg-panel-alt,#181B23);border:1px solid var(--border-strong,#323946);border-left:4px solid var(--accent-sun,#F4C430);">
              <div>
                <div style="font-size:14px;font-weight:700;color:#FFF;">Tonight &amp; Weekend Standouts Across 5 LA Lanes</div>
                <div class="mono" style="font-size:10px;color:var(--ink-secondary,#A9B1C0);margin-top:2px;">
                  Party · Live Music · Comedy · 35mm / Art · Free / Daytime${loc ? ' · ◎ Distances from you active' : ''}
                </div>
              </div>
              <span class="mono" style="font-size:10px;color:var(--accent-sun,#F4C430);font-weight:700;">5 CURATED LANES</span>
            </div>
            ${!picks.length ? `
              <div style="padding:28px 16px;text-align:center;color:var(--ink-secondary,#A9B1C0);" class="mono">
                No LA events loaded yet.
              </div>
            ` : `<div class="top5-grid">${picks.map((pick, idx) => {
              const ev = pick.event || pick;
              const cat = CATEGORIES[ev.category] || DEFAULT_CATEGORIES[ev.category] || DEFAULT_CATEGORIES.warehouse;
              const hype = HYPE_META[ev.hype?.tier] || DEFAULT_HYPE_META.elevated;
              const inPlan = planned.has(ev.slug);
              const isFree = /^free/i.test(String(ev.priceLabel || ''));
              const distMiles = loc ? distanceFromUser(ev) : null;
              const distLabel = distMiles !== null ? fmtDist(distMiles) : '';
              const driveLabel = distMiles !== null ? estimateDriveMin(distMiles) : '';
              const goingN = getGoingCount(ev);
              const dayStr = ev.fmtDay || defaultFmtDay(ev.start || ev.startIso);
              const timeStr = ev.fmtTime || defaultFmtTime(ev.start || ev.startIso);
              const fbOnErr = buildFlyerOnError(ev, esc);
              const whyText = String(ev.curatedNote || ev.summary || '').trim();
              return `
                <div class="top5-card" data-top5-card="${esc(ev.id)}" style="--cat-color:${esc(pick.lane?.accent || cat.color)};">
                  <div class="top5-rank">#${idx + 1}</div>
                  <img src="${esc(ev.flyerUrl || '')}" onerror="${fbOnErr}" alt="${esc(ev.title)}" class="top5-thumb" />
                  <div style="min-width:0;display:flex;flex-direction:column;gap:4px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                      <span class="mono" style="font-size:10px;font-weight:800;letter-spacing:0.03em;color:${esc(pick.lane?.accent || cat.color)};text-transform:uppercase;">${esc(pick.laneLabel)}</span>
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                        <span class="tag-pill" style="background:${esc(cat.color)};color:#08090C;">${cat.icon} ${esc(cat.short)}</span>
                        <span class="mono" style="font-size:9.5px;font-weight:700;color:${esc(hype.color)};">[${Number(ev.hype?.score) || 70}]</span>
                      </div>
                    </div>
                    <div class="top5-title">${esc(ev.title)}</div>
                    <div class="top5-meta">
                      ${ev.isTonight ? `<span style="color:#FF6B6B;font-weight:800;">● TONIGHT</span> · ` : ''}${esc(dayStr)}${timeStr ? ` · ${esc(timeStr)}` : ''} · <strong style="color:#F2EFE9;">${esc(ev.venueName || '')}</strong>${ev.subNeighborhood ? ` (${esc(ev.subNeighborhood)})` : ''}
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:1px;" class="mono">
                      <span style="font-size:10px;font-weight:700;color:${isFree ? '#4ADE80' : '#F4C430'};">🎟 ${esc(ev.priceLabel || 'See listing')}</span>
                      ${distLabel ? `<span class="dist-badge">◎ ${esc(distLabel)}${driveLabel ? ` · ${esc(driveLabel)}` : ''}</span>` : ''}
                      ${goingN > 0 ? `<span style="font-size:10px;color:#FB923C;font-weight:700;">🔥 ${goingN} going</span>` : ''}
                    </div>
                    ${whyText ? `<div class="top5-why" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(whyText)}</div>` : ''}
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;">
                      <button type="button" data-top5-map="${esc(ev.id)}" class="r-btn r-btn-sm r-btn-sun">View on Map →</button>
                      <button type="button" data-top5-plan="${esc(ev.slug)}" class="r-btn r-btn-sm ${inPlan ? 'r-btn-active' : ''}">${inPlan ? '✓ In Plan' : '+ Plan'}</button>
                      <a href="${esc(buildGoogleCalUrl(ev))}" target="_blank" rel="noopener noreferrer" class="r-btn r-btn-sm" title="Add to Google Calendar">+ GCal</a>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}</div>`}
          </div>
        </div>
      `;

      const box = document.getElementById('top5-box');
      if (box) box.onclick = (e) => e.stopPropagation();
      const closeBtn = document.getElementById('top5-close');
      if (closeBtn) closeBtn.onclick = doClose;

      modalEl.querySelectorAll('[data-top5-card]').forEach((card) => {
        card.onclick = (e) => {
          if (e.target && e.target.closest && e.target.closest('button, a')) return;
          const id = card.getAttribute('data-top5-card');
          doClose();
          if (typeof selectEvent === 'function') selectEvent(id, true);
        };
      });

      modalEl.querySelectorAll('[data-top5-map]').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-top5-map');
          doClose();
          if (typeof selectEvent === 'function') selectEvent(id, true);
        };
      });

      modalEl.querySelectorAll('[data-top5-plan]').forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute('data-top5-plan');
          if (typeof togglePlan === 'function') {
            togglePlan(slug);
          } else if (state && Array.isArray(state.plannedSlugs)) {
            if (state.plannedSlugs.includes(slug)) {
              state.plannedSlugs = state.plannedSlugs.filter((s) => s !== slug);
            } else {
              state.plannedSlugs = [...state.plannedSlugs, slug];
            }
          }
          draw();
        };
      });
    }

    modalEl.onclick = doClose;
    attachModalEscape(doClose);
    draw();
  }

  // ===========================================================================
  // 4. UPGRADED CHRONOLOGICAL NIGHT-OUT TIMELINE BUILDER
  // ===========================================================================
  function loadPlanPairings() {
    try {
      const raw = JSON.parse(localStorage.getItem(PAIRINGS_STORAGE_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function savePlanPairings(mapObj) {
    try {
      localStorage.setItem(PAIRINGS_STORAGE_KEY, JSON.stringify(mapObj || {}));
    } catch {}
  }

  /**
   * Computes closest evening spots from LA_EVENING_SPOTS to an event via haversineMiles.
   */
  function findClosestSpots(ev, spots = [], limit = 3, opts = {}) {
    if (!ev || !Array.isArray(spots) || !spots.length) return [];
    const exclude = new Set(Array.isArray(opts.excludeIds) ? opts.excludeIds : []);
    const kindFilter = opts.kind || null;
    const scored = [];
    for (let i = 0; i < spots.length; i++) {
      const spot = spots[i];
      if (!spot || exclude.has(spot.id)) continue;
      if (kindFilter && spot.kind !== kindFilter) continue;
      const miles = haversineMiles(ev.lat, ev.lng, spot.lat, spot.lng);
      if (!Number.isFinite(miles)) continue;
      scored.push({ spot, miles });
    }
    scored.sort((a, b) => a.miles - b.miles);
    return scored.slice(0, limit);
  }

  function spotPairingVerb(spot, slot = 'pre') {
    if (slot === 'post') return spot?.kind === 'cafe' ? 'Late Coffee / Bites' : 'Late Drinks';
    if (spot?.kind === 'dinner') return 'Pre-Dinner';
    if (spot?.kind === 'cafe') return 'Pre-Coffee / Hang';
    return 'Pre-Drinks';
  }

  function buildSpotGoogleMapsUrl(spot) {
    const q = [spot?.name, spot?.address || spot?.sub, 'Los Angeles'].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }

  /**
   * Chronological Night-Out Timeline Builder modal.
   * Supports both `openNightOutPlanModal({ modal, planObj, events, LA_EVENING_SPOTS, ... })`
   * and `openNightOutPlanModal(planObj, { modal, events, LA_EVENING_SPOTS, ... })`.
   */
  function openNightOutPlanModal(arg1 = {}, arg2 = {}) {
    ensureBaseStyles();
    const isPositional = arg1 && Array.isArray(arg1.eventSlugs) && !arg1.planObj;
    const opts = isPositional ? { ...arg2, planObj: arg1 } : (arg1 || {});

    const {
      modal,
      planObj = { title: 'My LA Moves', creatorName: 'You', note: '', eventSlugs: [], rsvps: [] },
      events = [],
      LA_EVENING_SPOTS = [],
      CATEGORIES = DEFAULT_CATEGORIES,
      HYPE_META = DEFAULT_HYPE_META,
      esc = defaultEsc,
      selectEvent,
      togglePlan,
      closeModal,
      showToast = () => {},
      formatDistance: fmtDist = formatDistance,
      fmtDay = defaultFmtDay,
      fmtTime = defaultFmtTime,
    } = opts;

    const modalEl = modal || (typeof document !== 'undefined' ? document.getElementById('modal-root') : null);
    if (!modalEl) return;

    if (!Array.isArray(planObj.rsvps)) planObj.rsvps = [];
    const spotsById = new Map(
      (Array.isArray(LA_EVENING_SPOTS) ? LA_EVENING_SPOTS : []).map((s) => [s.id, s])
    );
    let pairings = loadPlanPairings();

    const doClose = () => {
      detachModalEscape();
      if (typeof closeModal === 'function') {
        closeModal();
      } else {
        modalEl.classList.add('hidden');
        modalEl.innerHTML = '';
      }
    };

    modalEl.classList.remove('hidden');

    function getSortedPicks() {
      const slugs = Array.isArray(planObj.eventSlugs) ? planObj.eventSlugs : [];
      const seen = new Set();
      const resolved = [];
      slugs.forEach((slug) => {
        if (!slug || seen.has(slug)) return;
        const ev = events.find((e) => e.slug === slug || e.id === slug);
        if (ev) {
          seen.add(ev.slug);
          resolved.push(ev);
        }
      });
      resolved.sort((a, b) => {
        const ta = toValidDate(a.start || a.startIso)?.getTime() || 0;
        const tb = toValidDate(b.start || b.startIso)?.getTime() || 0;
        return ta - tb;
      });
      return resolved;
    }

    function renderPairedSpotCard(ev, spot, slot) {
      const miles = haversineMiles(ev.lat, ev.lng, spot.lat, spot.lng);
      const distStr = fmtDist(miles);
      const driveStr = estimateDriveMin(miles);
      const label = slot === 'pre' ? spotPairingVerb(spot, 'pre') : spotPairingVerb(spot, 'post');
      const flipLabel = slot === 'pre' ? 'Move After ↓' : 'Move Before ↑';
      return `
        <div class="timeline-step" style="--cat-color:#D97706;background:rgba(217,119,6,0.09);border-style:dashed;border-color:rgba(245,158,11,0.55);border-left-style:solid;border-left-color:#D97706;">
          <div class="timeline-step-time" style="color:#FBBF24;">
            <span>${esc(spot.icon || '🍸')} ${slot === 'pre' ? 'BEFORE' : 'AFTER'}</span>
            <span style="font-size:9px;color:#4ADE80;font-weight:700;">${esc(spot.hours || 'Evening')}</span>
          </div>
          <div class="timeline-step-body">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
              <span class="mono" style="font-size:10px;font-weight:800;color:#FBBF24;text-transform:uppercase;">${esc(label)}</span>
              <span class="dist-badge">◎ ${esc(distStr)}${driveStr ? ` · ${esc(driveStr)}` : ''}</span>
            </div>
            <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
              <strong style="font-size:13.5px;color:#FFF;">${esc(spot.name)}</strong>
              <span class="mono" style="font-size:10px;color:#FDE68A;">${esc(spot.price || '')}</span>
              <span class="mono" style="font-size:10px;color:var(--ink-secondary,#A9B1C0);">${esc(spot.sub || '')} · ${esc(spot.address || '')}</span>
            </div>
            ${spot.vibe ? `<div style="font-size:11.5px;color:#E2E8F0;line-height:1.35;">${esc(spot.vibe)}</div>` : ''}
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px;">
              <a href="${esc(buildSpotGoogleMapsUrl(spot))}" target="_blank" rel="noopener noreferrer" class="r-btn r-btn-sm">Directions ↗</a>
              <button type="button" data-pair-flip="${esc(ev.slug)}" data-pair-slot="${esc(slot)}" class="r-btn r-btn-sm">${flipLabel}</button>
              <button type="button" data-pair-remove="${esc(ev.slug)}" data-pair-slot="${esc(slot)}" class="r-btn r-btn-sm" style="color:#FCA5A5;">✕ Remove</button>
            </div>
          </div>
        </div>
      `;
    }

    function renderConnector(fromLat, fromLng, toLat, toLng, label) {
      const miles = haversineMiles(fromLat, fromLng, toLat, toLng);
      const distStr = fmtDist(miles);
      const driveStr = estimateDriveMin(miles);
      const travel = distStr ? `${distStr}${driveStr ? ` · ${driveStr}` : ''}` : '';
      return `<div class="timeline-connector">${esc(label)}${travel ? ` · <span style="color:#93C5FD;">${esc(travel)}</span>` : ''}</div>`;
    }

    function draw() {
      const picks = getSortedPicks();
      const shareSlugs = picks.map((e) => e.slug);
      const shareLink = `${getAppBaseUrl()}#plan=${encodeURIComponent(shareSlugs.join(','))}`;

      // Group chronologically sorted picks by Pacific day
      const groups = [];
      const groupByKey = new Map();
      picks.forEach((ev) => {
        const dk = ev.dayKey || computeDayKey(ev.start || ev.startIso);
        if (!groupByKey.has(dk)) {
          const g = {
            dayKey: dk,
            label: `${ev.isTonight ? '● TONIGHT · ' : ''}${ev.fmtDay || fmtDay(ev.start || ev.startIso)}`,
            items: [],
          };
          groupByKey.set(dk, g);
          groups.push(g);
        }
        groupByKey.get(dk).items.push(ev);
      });

      const pairedCount = picks.reduce((acc, ev) => {
        const p = pairings[ev.slug];
        return acc + (p?.pre && spotsById.has(p.pre) ? 1 : 0) + (p?.post && spotsById.has(p.post) ? 1 : 0);
      }, 0);

      modalEl.innerHTML = `
        <div id="plan-box" class="modal-window" role="dialog" aria-modal="true" aria-label="Night-Out Itinerary Builder" style="width:min(720px,100%);">
          <div class="sheet-handle" aria-hidden="true"></div>
          <div class="window-titlebar">
            <span>NIGHT-OUT ITINERARY BY ${esc(planObj.creatorName || 'You').toUpperCase()} (${picks.length} ${picks.length === 1 ? 'STOP' : 'STOPS'}${pairedCount ? ` + ${pairedCount} PAIRED` : ''})</span>
            <button id="p-close" type="button" class="window-close" aria-label="Close Plan">✕</button>
          </div>
          <div class="modal-body" style="gap:12px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
              <div>
                <h2 style="font-size:19px;font-weight:700;color:#FFF;line-height:1.2;">${esc(planObj.title || 'My LA Night-Out Plan')}</h2>
                ${planObj.note ? `<p style="font-size:12px;color:var(--ink-secondary,#A9B1C0);margin-top:2px;">"${esc(planObj.note)}"</p>` : ''}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button id="p-copy-url" type="button" class="r-btn r-btn-sun r-btn-sm">Copy Share Link</button>
                <button id="p-copy-txt" type="button" class="r-btn r-btn-sm">Copy Group Text</button>
                <button id="p-export-ics" type="button" class="r-btn r-btn-sm" ${!picks.length ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>📅 Export Plan (.ics)</button>
              </div>
            </div>

            <div style="padding:8px 10px;background:var(--bg-panel-alt,#181B23);border:1px solid var(--border-strong,#323946);display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
              <label for="vote-name" class="mono" style="font-size:10.5px;font-weight:700;">YOUR NAME TO VOTE:</label>
              <input id="vote-name" class="form-input" style="width:170px;padding:4px 8px;" placeholder="e.g. Jordan" value="${esc(typeof window !== 'undefined' ? (window.__voterName || '') : '')}" />
              <span class="mono" style="font-size:10px;color:var(--ink-muted,#70798A);">Zero login · Pair nearby bars &amp; dinners below</span>
            </div>

            ${!picks.length ? `
              <div style="padding:28px 16px;text-align:center;background:var(--bg-panel-alt,#181B23);border:1px dashed var(--border-bright,#4D5668);border-radius:3px;">
                <div style="font-size:14px;font-weight:700;color:#FFF;margin-bottom:5px;">Your LA Night-Out Timeline is empty</div>
                <p class="mono" style="font-size:11px;color:var(--ink-secondary,#A9B1C0);">Tap <strong>+ Plan</strong> on any event to build a chronological Dinner → Show → Late Drinks itinerary.</p>
              </div>
            ` : groups.map((grp) => `
              <div class="timeline-day-group">
                <div class="timeline-day-head">${esc(grp.label)}</div>
                ${grp.items.map((ev, itemIdx) => {
                  const cat = CATEGORIES[ev.category] || DEFAULT_CATEGORIES[ev.category] || DEFAULT_CATEGORIES.warehouse;
                  const hype = HYPE_META[ev.hype?.tier] || DEFAULT_HYPE_META.elevated;
                  const votes = planObj.rsvps.filter((r) => r.eventSlug === ev.slug);
                  const pair = pairings[ev.slug] || {};
                  const preSpot = pair.pre ? spotsById.get(pair.pre) : null;
                  const postSpot = pair.post ? spotsById.get(pair.post) : null;
                  const prevEv = itemIdx > 0 ? grp.items[itemIdx - 1] : null;
                  const prevPair = prevEv ? (pairings[prevEv.slug] || {}) : {};
                  const prevEndNode = prevPair.post && spotsById.has(prevPair.post) ? spotsById.get(prevPair.post) : prevEv;

                  // Closest suggestion for Pre-Dinner / Drinks (if no preSpot paired yet)
                  const excludeIds = [preSpot?.id, postSpot?.id].filter(Boolean);
                  const closestAny = !preSpot ? findClosestSpots(ev, LA_EVENING_SPOTS, 1, { excludeIds })[0] : null;
                  // Optional Late Drinks bar suggestion if a preSpot is already paired and no postSpot yet
                  const closestLateBar = preSpot && !postSpot
                    ? (findClosestSpots(ev, LA_EVENING_SPOTS, 1, { excludeIds, kind: 'bar' })[0] ||
                       findClosestSpots(ev, LA_EVENING_SPOTS, 1, { excludeIds })[0])
                    : null;

                  const timeStr = ev.fmtTime || fmtTime(ev.start || ev.startIso);
                  const endStr = ev.fmtEndTime || (ev.end ? fmtTime(ev.end) : '');
                  const fbOnErr = buildFlyerOnError(ev, esc);
                  const ticketUrl = safeHttpUrl(ev.parentUrl);

                  return `
                    ${prevEndNode ? renderConnector(prevEndNode.lat, prevEndNode.lng, preSpot ? preSpot.lat : ev.lat, preSpot ? preSpot.lng : ev.lng, 'Next stop') : ''}
                    ${preSpot ? renderPairedSpotCard(ev, preSpot, 'pre') : ''}
                    ${preSpot ? renderConnector(preSpot.lat, preSpot.lng, ev.lat, ev.lng, 'Head to event') : ''}
                    <div class="timeline-step" style="--cat-color:${esc(cat.color)};">
                      <div class="timeline-step-time">
                        <span>${esc(timeStr || 'TBD')}</span>
                        ${endStr ? `<span style="font-size:9px;color:var(--ink-muted,#70798A);font-weight:600;">to ${esc(endStr)}</span>` : ''}
                        <span class="tag-pill" style="background:${esc(cat.color)};color:#08090C;margin-top:2px;">${cat.icon}</span>
                      </div>
                      <div class="timeline-step-body">
                        <div style="display:grid;grid-template-columns:52px minmax(0,1fr);gap:10px;align-items:start;">
                          <img src="${esc(ev.flyerUrl || '')}" onerror="${fbOnErr}" alt="${esc(ev.title)}" style="width:52px;height:68px;object-fit:cover;border:1px solid var(--border-bright,#4D5668);border-radius:2px;background:#0B0D12;" />
                          <div style="min-width:0;">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                              <div class="mono" style="font-size:10px;color:${esc(cat.color)};font-weight:700;">
                                ${esc(cat.short)} · ${esc(ev.subNeighborhood || 'LA')}
                              </div>
                              <span class="mono" style="font-size:9.5px;color:${esc(hype.color)};font-weight:700;">[${Number(ev.hype?.score) || 70}]</span>
                            </div>
                            <div style="font-size:14.5px;font-weight:700;color:#FFF;margin:2px 0;line-height:1.25;">${esc(ev.title)}</div>
                            <div class="mono" style="font-size:10px;color:var(--ink-secondary,#A9B1C0);">
                              <strong style="color:#F2EFE9;">${esc(ev.venueName || '')}</strong>${ev.priceLabel ? ` · <span style="color:${/^free/i.test(ev.priceLabel) ? '#4ADE80' : '#F4C430'};">${esc(ev.priceLabel)}</span>` : ''}
                            </div>
                          </div>
                        </div>

                        ${closestAny ? `
                          <div style="margin-top:5px;">
                            <button type="button" data-pair-add="${esc(ev.slug)}" data-pair-spot="${esc(closestAny.spot.id)}" data-pair-slot="pre" class="r-btn r-btn-sm" style="background:rgba(217,119,6,0.16);border-color:#D97706;color:#FDE68A;white-space:normal;text-align:left;">
                              + Pair ${esc(spotPairingVerb(closestAny.spot, 'pre'))}: ${esc(closestAny.spot.name)} (${esc(fmtDist(closestAny.miles))})
                            </button>
                          </div>
                        ` : ''}

                        ${closestLateBar && closestLateBar.miles <= 4.5 ? `
                          <div style="margin-top:4px;">
                            <button type="button" data-pair-add="${esc(ev.slug)}" data-pair-spot="${esc(closestLateBar.spot.id)}" data-pair-slot="post" class="r-btn r-btn-sm" style="background:rgba(217,119,6,0.12);border-color:#B45309;color:#FDE68A;white-space:normal;text-align:left;">
                              + Pair Late Drinks: ${esc(closestLateBar.spot.name)} (${esc(fmtDist(closestLateBar.miles))})
                            </button>
                          </div>
                        ` : ''}

                        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;">
                          <button type="button" data-vs="${esc(ev.slug)}" data-st="in" class="r-btn r-btn-sm">I'm in</button>
                          <button type="button" data-vs="${esc(ev.slug)}" data-st="maybe" class="r-btn r-btn-sm">Maybe</button>
                          <button type="button" data-plan-map="${esc(ev.id)}" class="r-btn r-btn-sm">Map →</button>
                          <button type="button" data-plan-ics-one="${esc(ev.slug)}" class="r-btn r-btn-sm" title="Download .ics">.ics</button>
                          ${ticketUrl ? `<a href="${esc(ticketUrl)}" target="_blank" rel="noopener noreferrer" class="r-btn r-btn-sm">${esc(ev.source || 'Tickets')} ↗</a>` : ''}
                          ${typeof togglePlan === 'function' ? `<button type="button" data-plan-rm="${esc(ev.slug)}" class="r-btn r-btn-sm" style="color:#FCA5A5;" title="Remove from plan">✕</button>` : ''}
                        </div>

                        ${votes.length ? `
                          <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:5px;">
                            ${votes.map((v) => `<span class="mono" style="font-size:10px;padding:2px 6px;border:1px solid #000;background:${v.status === 'in' ? '#166534' : '#854D0E'};color:#FFF;">${esc(v.name)}: ${v.status === 'in' ? "I'm in" : 'Maybe'}</span>`).join('')}
                          </div>
                        ` : ''}
                      </div>
                    </div>
                    ${postSpot ? renderConnector(ev.lat, ev.lng, postSpot.lat, postSpot.lng, 'After-hours move') : ''}
                    ${postSpot ? renderPairedSpotCard(ev, postSpot, 'post') : ''}
                  `;
                }).join('')}
              </div>
            `).join('')}
          </div>
        </div>
      `;

      const box = document.getElementById('plan-box');
      if (box) box.onclick = (e) => e.stopPropagation();
      const closeBtn = document.getElementById('p-close');
      if (closeBtn) closeBtn.onclick = doClose;

      const voteInput = document.getElementById('vote-name');
      if (voteInput) {
        voteInput.oninput = (e) => {
          if (typeof window !== 'undefined') window.__voterName = e.target.value;
        };
      }

      const copyUrlBtn = document.getElementById('p-copy-url');
      if (copyUrlBtn) {
        copyUrlBtn.onclick = () => {
          navigator.clipboard?.writeText(shareLink).catch(() => {});
          showToast('Copied shareable Weekend Plan URL!');
        };
      }

      const copyTxtBtn = document.getElementById('p-copy-txt');
      if (copyTxtBtn) {
        copyTxtBtn.onclick = () => {
          const textLines = [planObj.title || 'Sup Tonight LA Night-Out Plan'];
          groups.forEach((grp) => {
            textLines.push('', grp.label.toUpperCase());
            grp.items.forEach((ev) => {
              const pair = pairings[ev.slug] || {};
              const preSpot = pair.pre ? spotsById.get(pair.pre) : null;
              const postSpot = pair.post ? spotsById.get(pair.post) : null;
              if (preSpot) {
                const dm = fmtDist(haversineMiles(ev.lat, ev.lng, preSpot.lat, preSpot.lng));
                textLines.push(`  ${preSpot.icon || '🍸'} ${spotPairingVerb(preSpot, 'pre')}: ${preSpot.name} (${dm} · ${preSpot.hours || ''})`);
              }
              const t = ev.fmtTime || fmtTime(ev.start || ev.startIso);
              textLines.push(`  • ${t} — ${ev.title} @ ${ev.venueName} (${ev.subNeighborhood || 'LA'}) [${ev.priceLabel || 'See listing'}]`);
              if (postSpot) {
                const dm = fmtDist(haversineMiles(ev.lat, ev.lng, postSpot.lat, postSpot.lng));
                textLines.push(`  ${postSpot.icon || '🍸'} Late Drinks: ${postSpot.name} (${dm} · ${postSpot.hours || ''})`);
              }
            });
          });
          textLines.push('', shareLink);
          navigator.clipboard?.writeText(textLines.join('\n')).catch(() => {});
          showToast('Copied Night-Out timeline for the group chat!');
        };
      }

      const exportIcsBtn = document.getElementById('p-export-ics');
      if (exportIcsBtn) {
        exportIcsBtn.onclick = () => {
          if (!picks.length) return;
          downloadPlanIcs(planObj.title || 'Sup Tonight LA Plan', picks, {
            spots: LA_EVENING_SPOTS,
            pairings,
          });
          showToast(`Exported ${picks.length} ${picks.length === 1 ? 'event' : 'events'} to .ics calendar!`);
        };
      }

      modalEl.querySelectorAll('[data-pair-add]').forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute('data-pair-add');
          const spotId = btn.getAttribute('data-pair-spot');
          const slot = btn.getAttribute('data-pair-slot') || 'pre';
          const sp = spotsById.get(spotId);
          pairings = {
            ...pairings,
            [slug]: { ...(pairings[slug] || {}), [slot]: spotId },
          };
          savePlanPairings(pairings);
          showToast(`Paired ${sp ? sp.name : 'spot'} into your timeline!`);
          draw();
        };
      });

      modalEl.querySelectorAll('[data-pair-flip]').forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute('data-pair-flip');
          const fromSlot = btn.getAttribute('data-pair-slot');
          const toSlot = fromSlot === 'pre' ? 'post' : 'pre';
          const cur = { ...(pairings[slug] || {}) };
          const movingId = cur[fromSlot];
          if (!movingId) return;
          const existingOther = cur[toSlot];
          cur[toSlot] = movingId;
          if (existingOther) cur[fromSlot] = existingOther;
          else delete cur[fromSlot];
          pairings = { ...pairings, [slug]: cur };
          savePlanPairings(pairings);
          draw();
        };
      });

      modalEl.querySelectorAll('[data-pair-remove]').forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute('data-pair-remove');
          const slot = btn.getAttribute('data-pair-slot');
          const cur = { ...(pairings[slug] || {}) };
          delete cur[slot];
          if (!cur.pre && !cur.post) {
            const next = { ...pairings };
            delete next[slug];
            pairings = next;
          } else {
            pairings = { ...pairings, [slug]: cur };
          }
          savePlanPairings(pairings);
          showToast('Removed paired spot from timeline');
          draw();
        };
      });

      modalEl.querySelectorAll('[data-plan-map]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.getAttribute('data-plan-map');
          doClose();
          if (typeof selectEvent === 'function') selectEvent(id, true);
        };
      });

      modalEl.querySelectorAll('[data-plan-ics-one]').forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute('data-plan-ics-one');
          const ev = picks.find((e) => e.slug === slug);
          if (ev) {
            downloadIcs(ev);
            showToast(`Downloaded .ics for ${ev.title}`);
          }
        };
      });

      modalEl.querySelectorAll('[data-plan-rm]').forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute('data-plan-rm');
          planObj.eventSlugs = (planObj.eventSlugs || []).filter((s) => s !== slug);
          if (typeof togglePlan === 'function') togglePlan(slug);
          draw();
        };
      });

      modalEl.querySelectorAll('[data-vs]').forEach((btn) => {
        btn.onclick = () => {
          const rawName = (document.getElementById('vote-name')?.value || '').trim();
          const name = sanitizeUserText(rawName, 32);
          if (!name) {
            showToast('Enter your name first!');
            document.getElementById('vote-name')?.focus();
            return;
          }
          const slug = btn.getAttribute('data-vs');
          const status = btn.getAttribute('data-st');
          planObj.rsvps = planObj.rsvps.filter(
            (r) => !(r.eventSlug === slug && r.name.toLowerCase() === name.toLowerCase())
          );
          planObj.rsvps.push({ name, eventSlug: slug, status });
          showToast(`${name} marked "${status === 'in' ? "I'm in" : 'Maybe'}"!`);
          draw();
        };
      });
    }

    modalEl.onclick = doClose;
    attachModalEscape(doClose);
    draw();
  }

  // ===========================================================================
  // 5. COMMUNITY GUARDRAILS + "🔥 GOING" COUNTER + VENUE STACK MODAL
  // ===========================================================================
  const rateLimitMemory = new Map();

  /**
   * Client-side rate limiter per bucket (e.g. 'chat' 4000ms, 'drop' 15000ms).
   * Returns { ok: boolean, waitSec: number }.
   */
  function checkRateLimit(bucket = 'default', cooldownMs) {
    const key = String(bucket || 'default');
    const ms = Number.isFinite(Number(cooldownMs))
      ? Math.max(0, Number(cooldownMs))
      : key === 'drop' ? 15000 : 4000;
    const nowMs = Date.now();
    let lastMs = rateLimitMemory.get(key) || 0;

    try {
      const stored = Number(sessionStorage.getItem(RATE_LIMIT_PREFIX + key) || 0);
      if (stored > lastMs) lastMs = stored;
    } catch {}

    const elapsed = nowMs - lastMs;
    if (lastMs > 0 && elapsed < ms) {
      return { ok: false, waitSec: Math.max(1, Math.ceil((ms - elapsed) / 1000)) };
    }

    rateLimitMemory.set(key, nowMs);
    try {
      sessionStorage.setItem(RATE_LIMIT_PREFIX + key, String(nowMs));
    } catch {}
    return { ok: true, waitSec: 0 };
  }

  /**
   * Strips control characters, excessive newlines, and spammy repeated characters.
   */
  function sanitizeUserText(str, maxLen = 280) {
    if (str === null || str === undefined) return '';
    let s = String(str);
    // Strip control chars and zero-width/bidi spoofing characters (preserve \n and \t)
    s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\uFEFF]/g, '');
    // Normalize newlines and collapse > 2 consecutive newlines
    s = s.replace(/\r\n|\r/g, '\n').replace(/\n{3,}/g, '\n\n');
    // Collapse excessive horizontal whitespace
    s = s.replace(/[ \t]{3,}/g, ' ');
    // Collapse spammy runs of 5+ identical characters down to 3
    s = s.replace(/(.)\1{4,}/gu, '$1$1$1');
    s = s.trim();
    const limit = Number(maxLen);
    if (Number.isFinite(limit) && limit > 0 && s.length > limit) {
      s = s.slice(0, limit).trim();
    }
    return s;
  }

  // --- Lightweight "🔥 Going" Reaction Counter (localStorage + ntfy.sh) ---
  let goingClientId = null;
  let goingMine = null; // Set<slug>
  let goingVotersBySlug = null; // Map<slug, Set<cid>>
  let goingSynced = false;
  let goingEventSource = null;
  const goingListeners = new Set();

  function resolveSlug(evOrSlug) {
    if (!evOrSlug) return '';
    if (typeof evOrSlug === 'string') return evOrSlug.trim();
    return String(evOrSlug.slug || evOrSlug.id || '').trim();
  }

  function getGoingClientId() {
    if (goingClientId) return goingClientId;
    try {
      const saved = localStorage.getItem(GOING_CLIENT_KEY);
      if (saved) {
        goingClientId = saved;
        return goingClientId;
      }
    } catch {}
    goingClientId = `la-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    try { localStorage.setItem(GOING_CLIENT_KEY, goingClientId); } catch {}
    return goingClientId;
  }

  function initGoingStore() {
    if (goingMine && goingVotersBySlug) return;
    goingMine = new Set();
    goingVotersBySlug = new Map();
    const cid = getGoingClientId();

    try {
      const savedMine = JSON.parse(localStorage.getItem(GOING_MINE_KEY) || '[]');
      if (Array.isArray(savedMine)) {
        savedMine.forEach((slug) => {
          if (typeof slug === 'string' && slug) goingMine.add(slug);
        });
      }
    } catch {}

    try {
      const savedState = JSON.parse(localStorage.getItem(GOING_STATE_KEY) || '{}');
      if (savedState && typeof savedState === 'object') {
        Object.entries(savedState).forEach(([slug, cids]) => {
          if (Array.isArray(cids)) {
            goingVotersBySlug.set(slug, new Set(cids.filter((x) => typeof x === 'string')));
          }
        });
      }
    } catch {}

    // Ensure local user's selections are reflected in voter sets
    goingMine.forEach((slug) => {
      if (!goingVotersBySlug.has(slug)) goingVotersBySlug.set(slug, new Set());
      goingVotersBySlug.get(slug).add(cid);
    });
  }

  function persistGoingStore() {
    initGoingStore();
    try {
      localStorage.setItem(GOING_MINE_KEY, JSON.stringify([...goingMine]));
    } catch {}
    try {
      const obj = {};
      goingVotersBySlug.forEach((set, slug) => {
        if (set.size > 0) obj[slug] = [...set].slice(-200);
      });
      localStorage.setItem(GOING_STATE_KEY, JSON.stringify(obj));
    } catch {}
  }

  function applyGoingMessage(payload) {
    if (!payload || typeof payload !== 'object') return false;
    const slug = resolveSlug(payload.slug);
    const cid = typeof payload.cid === 'string' ? payload.cid.trim() : '';
    const action = payload.action === 'off' ? 'off' : 'on';
    if (!slug || !cid) return false;
    initGoingStore();
    if (!goingVotersBySlug.has(slug)) goingVotersBySlug.set(slug, new Set());
    const set = goingVotersBySlug.get(slug);
    const had = set.has(cid);
    if (action === 'on') set.add(cid);
    else set.delete(cid);
    return had !== set.has(cid);
  }

  function notifyGoingListeners(detail) {
    goingListeners.forEach((fn) => {
      try { fn(detail); } catch {}
    });
  }

  function syncGoingCounts(onUpdate) {
    initGoingStore();
    if (typeof onUpdate === 'function') goingListeners.add(onUpdate);
    if (goingSynced || typeof fetch === 'undefined') return Promise.resolve();
    goingSynced = true;

    const pollPromise = fetch(`https://ntfy.sh/${GOING_TOPIC}/json?poll=1&since=72h`)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!text) return;
        let changed = false;
        text.trim().split('\n').forEach((line) => {
          if (!line) return;
          try {
            const env = JSON.parse(line);
            if (env.event === 'message' && env.message) {
              const payload = JSON.parse(env.message);
              if (applyGoingMessage(payload)) changed = true;
            }
          } catch {}
        });
        if (changed) {
          persistGoingStore();
          notifyGoingListeners({ synced: true });
        }
      })
      .catch(() => {});

    // Live SSE listener for friend-group updates
    if (typeof EventSource !== 'undefined' && !goingEventSource) {
      try {
        goingEventSource = new EventSource(`https://ntfy.sh/${GOING_TOPIC}/sse`);
        goingEventSource.onmessage = (evt) => {
          try {
            const env = JSON.parse(evt.data);
            if (env.event === 'message' && env.message) {
              const payload = JSON.parse(env.message);
              if (applyGoingMessage(payload)) {
                persistGoingStore();
                const slug = resolveSlug(payload.slug);
                notifyGoingListeners({
                  slug,
                  going: isUserGoing(slug),
                  count: getGoingCount(slug),
                  remote: true,
                });
              }
            }
          } catch {}
        };
        goingEventSource.onerror = () => {
          // Stay silent if offline or blocked
        };
      } catch {}
    }

    return pollPromise;
  }

  function onGoingChange(listener) {
    if (typeof listener !== 'function') return () => {};
    goingListeners.add(listener);
    return () => { goingListeners.delete(listener); };
  }

  function getGoingCount(ev) {
    initGoingStore();
    const slug = resolveSlug(ev);
    if (!slug) return 0;
    const set = goingVotersBySlug.get(slug);
    const count = set ? set.size : 0;
    if (goingMine.has(slug) && count === 0) return 1;
    return count;
  }

  function isUserGoing(slugOrEv) {
    initGoingStore();
    const slug = resolveSlug(slugOrEv);
    return Boolean(slug && goingMine.has(slug));
  }

  function toggleGoing(ev, onUpdate) {
    initGoingStore();
    const slug = resolveSlug(ev);
    if (!slug) return { slug: '', going: false, count: 0 };
    const cid = getGoingClientId();

    const wasGoing = goingMine.has(slug);
    const nowGoing = !wasGoing;
    if (!goingVotersBySlug.has(slug)) goingVotersBySlug.set(slug, new Set());
    const set = goingVotersBySlug.get(slug);

    if (nowGoing) {
      goingMine.add(slug);
      set.add(cid);
    } else {
      goingMine.delete(slug);
      set.delete(cid);
    }
    persistGoingStore();

    // Broadcast live reaction via shared ntfy.sh topic
    if (typeof fetch !== 'undefined') {
      try {
        fetch(`https://ntfy.sh/${GOING_TOPIC}`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({
            slug,
            cid,
            action: nowGoing ? 'on' : 'off',
            ts: Date.now(),
          }),
        }).catch(() => {});
      } catch {}
    }

    // Lazily ensure background sync is connected
    if (!goingSynced && typeof window !== 'undefined') {
      syncGoingCounts();
    }

    const result = { slug, going: nowGoing, count: getGoingCount(slug) };
    if (typeof onUpdate === 'function') {
      try { onUpdate(result); } catch {}
    }
    notifyGoingListeners(result);
    return result;
  }

  // --- Venue Stack Modal (multi-event venue picker) ---
  /**
   * Opens a clean, thumb-friendly modal/sheet listing all stacked events at a single venue,
   * sorted chronologically with flyers, times, cover prices, and 1-tap selection.
   */
  function openVenueStackModal({
    modal,
    group,
    CATEGORIES = DEFAULT_CATEGORIES,
    HYPE_META = DEFAULT_HYPE_META,
    esc = defaultEsc,
    selectEvent,
    closeModal,
    formatDistance: fmtDist = formatDistance,
    togglePlan,
    state,
  } = {}) {
    ensureBaseStyles();
    const modalEl = modal || (typeof document !== 'undefined' ? document.getElementById('modal-root') : null);
    if (!modalEl) return;

    const rawEvents = Array.isArray(group)
      ? group
      : Array.isArray(group?.events)
      ? group.events
      : Array.isArray(group?.items)
      ? group.items
      : [];

    const sorted = [...rawEvents].filter(Boolean).sort((a, b) => {
      const ta = toValidDate(a.start || a.startIso)?.getTime() || 0;
      const tb = toValidDate(b.start || b.startIso)?.getTime() || 0;
      if (ta !== tb) return ta - tb;
      return (Number(b.hype?.score) || 0) - (Number(a.hype?.score) || 0);
    });

    const first = sorted[0] || {};
    const venueName = (group && !Array.isArray(group) && (group.venueName || group.venue)) || first.venueName || 'LA Venue';
    const subHood = (group && !Array.isArray(group) && group.subNeighborhood) || first.subNeighborhood || 'Los Angeles';
    const address = (group && !Array.isArray(group) && group.address) || first.address || '';
    const lat = (group && !Array.isArray(group) && Number.isFinite(Number(group.lat))) ? Number(group.lat) : first.lat;
    const lng = (group && !Array.isArray(group) && Number.isFinite(Number(group.lng))) ? Number(group.lng) : first.lng;

    const loc = getUserLocation();
    const distMiles = loc ? distanceFromUser(lat, lng) : null;
    const distLabel = distMiles !== null ? fmtDist(distMiles) : '';
    const driveLabel = distMiles !== null ? estimateDriveMin(distMiles) : '';

    const doClose = () => {
      detachModalEscape();
      if (typeof closeModal === 'function') {
        closeModal();
      } else {
        modalEl.classList.add('hidden');
        modalEl.innerHTML = '';
      }
    };

    modalEl.classList.remove('hidden');

    function draw() {
      const planned = new Set(Array.isArray(state?.plannedSlugs) ? state.plannedSlugs : []);
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([venueName, address || subHood, 'Los Angeles'].filter(Boolean).join(', '))}`;

      modalEl.innerHTML = `
        <div id="venue-stack-box" class="modal-window" role="dialog" aria-modal="true" aria-label="${esc(venueName)} events" style="width:min(620px,100%);">
          <div class="sheet-handle" aria-hidden="true"></div>
          <div class="window-titlebar">
            <span>📍 ${esc(venueName).toUpperCase()} · ${sorted.length} ${sorted.length === 1 ? 'EVENT' : 'EVENTS'}</span>
            <button id="vs-close" type="button" class="window-close" aria-label="Close venue events">✕</button>
          </div>
          <div class="modal-body" style="gap:9px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 10px;background:var(--bg-panel-alt,#181B23);border:1px solid var(--border-strong,#323946);">
              <div style="min-width:0;">
                <div style="font-size:15px;font-weight:700;color:#FFF;">${esc(venueName)}</div>
                <div class="mono" style="font-size:10.5px;color:var(--ink-secondary,#A9B1C0);margin-top:2px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span>${esc(subHood)}${address && address !== subHood ? ` · ${esc(address)}` : ''}</span>
                  ${distLabel ? `<span class="dist-badge">◎ ${esc(distLabel)}${driveLabel ? ` · ${esc(driveLabel)}` : ''}</span>` : ''}
                </div>
              </div>
              <a href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="r-btn r-btn-sm">Google Maps ↗</a>
            </div>

            ${!sorted.length ? `
              <div class="mono" style="padding:24px 12px;text-align:center;color:var(--ink-secondary,#A9B1C0);">
                No upcoming events at this venue right now.
              </div>
            ` : sorted.map((ev) => {
              const cat = CATEGORIES[ev.category] || DEFAULT_CATEGORIES[ev.category] || DEFAULT_CATEGORIES.warehouse;
              const hype = HYPE_META[ev.hype?.tier] || DEFAULT_HYPE_META.elevated;
              const dayStr = ev.fmtDay || defaultFmtDay(ev.start || ev.startIso);
              const timeStr = ev.fmtTime || defaultFmtTime(ev.start || ev.startIso);
              const isFree = /^free/i.test(String(ev.priceLabel || ''));
              const goingN = getGoingCount(ev);
              const inPlan = planned.has(ev.slug);
              const fbOnErr = buildFlyerOnError(ev, esc);

              return `
                <div class="sup-stack-row" data-vs-pick="${esc(ev.id)}" role="button" tabindex="0">
                  <img src="${esc(ev.flyerUrl || '')}" onerror="${fbOnErr}" alt="${esc(ev.title)}" style="width:54px;height:72px;object-fit:cover;border:1px solid var(--border-bright,#4D5668);border-radius:2px;display:block;background:#0B0D12;" />
                  <div style="min-width:0;display:flex;flex-direction:column;gap:4px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                        ${ev.isTonight ? `<span class="tag-pill" style="background:#FF3B30;color:#FFF;">● TONIGHT</span>` : ''}
                        <span class="tag-pill" style="background:${esc(cat.color)};color:#08090C;">${cat.icon} ${esc(cat.short)}</span>
                        <span class="mono" style="font-size:10.5px;color:#F2EFE9;font-weight:700;">${esc(dayStr)}${timeStr ? ` · ${esc(timeStr)}` : ''}</span>
                      </div>
                      <span class="mono" style="font-size:9.5px;font-weight:700;color:${esc(hype.color)};">[${Number(ev.hype?.score) || 70}]</span>
                    </div>
                    <div style="font-size:14px;font-weight:700;color:#FFF;line-height:1.22;">${esc(ev.title)}</div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:2px;">
                      <div class="mono" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:10px;">
                        <span style="font-weight:700;color:${isFree ? '#4ADE80' : '#F4C430'};">🎟 ${esc(ev.priceLabel || 'See listing')}</span>
                        ${ev.ageOrFormat ? `<span style="color:var(--ink-secondary,#A9B1C0);">${esc(ev.ageOrFormat)}</span>` : ''}
                        ${goingN > 0 ? `<span style="color:#FB923C;font-weight:700;">🔥 ${goingN} going</span>` : ''}
                      </div>
                      <div style="display:flex;align-items:center;gap:5px;">
                        ${typeof togglePlan === 'function' ? `<button type="button" data-vs-plan="${esc(ev.slug)}" class="r-btn r-btn-sm ${inPlan ? 'r-btn-active' : ''}">${inPlan ? '✓ Plan' : '+ Plan'}</button>` : ''}
                        <span class="mono" style="font-size:10px;color:var(--accent-sun,#F4C430);font-weight:700;">Open →</span>
                      </div>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;

      const box = document.getElementById('venue-stack-box');
      if (box) box.onclick = (e) => e.stopPropagation();
      const closeBtn = document.getElementById('vs-close');
      if (closeBtn) closeBtn.onclick = doClose;

      modalEl.querySelectorAll('[data-vs-plan]').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          const slug = btn.getAttribute('data-vs-plan');
          if (typeof togglePlan === 'function') togglePlan(slug);
          draw();
        };
      });

      modalEl.querySelectorAll('[data-vs-pick]').forEach((row) => {
        const pick = () => {
          const id = row.getAttribute('data-vs-pick');
          doClose();
          if (typeof selectEvent === 'function') selectEvent(id, true);
        };
        row.onclick = pick;
        row.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pick();
          }
        };
      });
    }

    modalEl.onclick = doClose;
    attachModalEscape(doClose);
    draw();
  }

  // Auto-kick off passive Going sync in browser once idle
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    const startSync = () => { syncGoingCounts(); };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(startSync, { timeout: 2500 });
    } else {
      setTimeout(startSync, 900);
    }
  }

  // ===========================================================================
  // PUBLIC API — window.SupPlannerV2
  // ===========================================================================
  const SupPlannerV2 = {
    // 1. Near Me Geolocation + Distance
    haversineMiles,
    formatDistance,
    estimateDriveMin,
    getUserLocation,
    distanceFromUser,
    requestUserLocation,

    // 2. 1-Tap Calendar Export
    buildGoogleCalUrl,
    buildIcsContent,
    downloadIcs,
    downloadPlanIcs,

    // 3. Top 5 Picks Editorial Digest
    getTop5Picks,
    openTop5Modal,

    // 4. Upgraded Chronological Night-Out Timeline Builder
    findClosestSpots,
    openNightOutPlanModal,

    // 5. Community Guardrails + "🔥 Going" Counter + Venue Stack Modal
    checkRateLimit,
    sanitizeUserText,
    getGoingCount,
    isUserGoing,
    toggleGoing,
    syncGoingCounts,
    onGoingChange,
    openVenueStackModal,
  };

  if (typeof window !== 'undefined') {
    window.SupPlannerV2 = SupPlannerV2;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SupPlannerV2;
  }
})();
