/* ============================================================================
   Sup Tonight LA — Map Engine V2 (Tile Fallback + Smart Venue Stack + Spiderfy)
   Zero-dependency browser module exposing window.SupMapV2
   ============================================================================ */
(() => {
  'use strict';

  const GOOGLE_TILES_URL = 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}';
  const GOOGLE_TILES_OPTS = {
    subdomains: ['0', '1', '2', '3'],
    maxZoom: 19,
    attribution: 'Map data &copy; Google · Sup Tonight LA',
  };

  const CARTO_FALLBACK_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
  const CARTO_FALLBACK_OPTS = {
    subdomains: 'abcd',
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap &copy; CARTO · Sup Tonight LA',
  };

  const GROUP_THRESHOLD_DEG = 0.00045; // ~45 meters
  const ERROR_WINDOW_MS = 10000;
  const ZERO_LOAD_ERROR_LIMIT = 6;
  const WINDOW_ERROR_LIMIT = 12;

  // ==========================================================================
  // 1. TILE LAYER WITH AUTOMATIC GOOGLE -> CARTO DARK MATTER FALLBACK
  // ==========================================================================
  function initTileLayerWithFallback(map, opts = {}) {
    if (!map || typeof L === 'undefined') {
      return { getLayer: () => null, isFallback: () => false };
    }

    const mapCanvas = document.getElementById('map-canvas');
    if (mapCanvas) mapCanvas.classList.remove('is-fallback-tiles');

    let fallbackActive = false;
    let googleLoads = 0;
    let googleErrors = 0;
    let recentErrorTimes = [];

    const googleLayer = L.tileLayer(GOOGLE_TILES_URL, GOOGLE_TILES_OPTS);
    let activeLayer = googleLayer;

    function swapToFallback() {
      if (fallbackActive) return;
      fallbackActive = true;

      try {
        googleLayer.off('tileload', onTileLoad);
        googleLayer.off('tileerror', onTileError);
        if (map.hasLayer(googleLayer)) {
          map.removeLayer(googleLayer);
        }
      } catch (_) {}

      const fallbackLayer = L.tileLayer(CARTO_FALLBACK_URL, CARTO_FALLBACK_OPTS);
      fallbackLayer.addTo(map);
      activeLayer = fallbackLayer;

      const canvasEl = document.getElementById('map-canvas');
      if (canvasEl) canvasEl.classList.add('is-fallback-tiles');

      if (opts && typeof opts.onFallback === 'function') {
        try {
          opts.onFallback(fallbackLayer);
        } catch (_) {}
      }
    }

    function onTileLoad() {
      if (fallbackActive) return;
      googleLoads += 1;
    }

    function onTileError() {
      if (fallbackActive) return;
      googleErrors += 1;
      const now = Date.now();
      recentErrorTimes.push(now);
      // Prune timestamps outside the rolling 10s window
      const cutoff = now - ERROR_WINDOW_MS;
      if (recentErrorTimes.length > 1 && recentErrorTimes[0] < cutoff) {
        recentErrorTimes = recentErrorTimes.filter(ts => ts >= cutoff);
      }

      if ((googleLoads === 0 && googleErrors >= ZERO_LOAD_ERROR_LIMIT) || recentErrorTimes.length >= WINDOW_ERROR_LIMIT) {
        swapToFallback();
      }
    }

    googleLayer.on('tileload', onTileLoad);
    googleLayer.on('tileerror', onTileError);
    googleLayer.addTo(map);

    return {
      getLayer: () => activeLayer,
      isFallback: () => fallbackActive,
    };
  }

  // ==========================================================================
  // 2. SMART VENUE STACK GROUPING + PIXEL-PROJECTED SPIDERFY ENGINE
  // ==========================================================================
  let boundMap = null;
  let spiderLayer = null;
  let activeSpiderKey = null;
  let activeSpiderEventIds = [];
  let activeSpiderBadgeMarker = null;
  let lastCtx = null;
  let lastSig = '';
  let lastMouse = { x: 0, y: 0 };

  function defaultEsc(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function defaultBriefTitle(title = '', maxLen = 15) {
    const s = String(title || '').trim();
    if (s.length <= maxLen) return s;
    const cut = s.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
    return (cut.length >= 6 ? cut : s.slice(0, maxLen).trim()) + '…';
  }

  function shortVenueName(raw = '', maxLen = 15) {
    let s = String(raw || '').trim()
      .replace(/\s+at\s+the\s+.+$/i, '')
      .replace(/\s+Foundation$/i, '')
      .replace(/\s+Eagle\s+Theatre$/i, '')
      .replace(/\s*\([^)]*\)$/, '')
      .replace(/,\s*Los Angeles.*$/i, '')
      .trim();
    if (s.length > maxLen) {
      s = s.replace(/^The\s+/i, '').trim();
    }
    if (!s) s = String(raw || 'LA Venue').trim();
    if (s.length <= maxLen) return s;
    const cut = s.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
    return (cut.length >= 6 ? cut : s.slice(0, maxLen).trim()) + '…';
  }

  function pickGroupVenueName(groupEvents) {
    const counts = new Map();
    let best = '';
    let bestCount = 0;
    for (let i = 0; i < groupEvents.length; i++) {
      const name = String(groupEvents[i].venueName || '').trim();
      if (!name) continue;
      const next = (counts.get(name) || 0) + 1;
      counts.set(name, next);
      if (next > bestCount) {
        bestCount = next;
        best = name;
      }
    }
    return best || groupEvents[0]?.subNeighborhood || 'LA Venue';
  }

  function safeFormatDistance(formatDistance, ev) {
    if (typeof formatDistance !== 'function' || !ev) return '';
    try {
      if (formatDistance.length >= 2) {
        const res = formatDistance(ev.lat, ev.lng);
        if (res && typeof res === 'string') return res;
      }
      const res1 = formatDistance(ev);
      if (res1 && typeof res1 === 'string') return res1;
      const res2 = formatDistance(ev.lat, ev.lng);
      if (res2 && typeof res2 === 'string') return res2;
    } catch (_) {}
    return '';
  }

  function ensureSpiderLayer(map) {
    if (boundMap === map && spiderLayer) {
      if (!map.hasLayer(spiderLayer)) spiderLayer.addTo(map);
      return spiderLayer;
    }
    if (boundMap) {
      try {
        boundMap.off('click', clearSpiderfy);
        boundMap.off('zoomstart', clearSpiderfy);
        if (spiderLayer && boundMap.hasLayer(spiderLayer)) {
          boundMap.removeLayer(spiderLayer);
        }
      } catch (_) {}
    }
    boundMap = map;
    spiderLayer = L.layerGroup().addTo(map);
    map.on('click', clearSpiderfy);
    map.on('zoomstart', clearSpiderfy);
    return spiderLayer;
  }

  function clearSpiderfy() {
    if (spiderLayer) {
      spiderLayer.clearLayers();
    }

    if (activeSpiderEventIds.length && lastCtx && lastCtx.markersById) {
      for (let i = 0; i < activeSpiderEventIds.length; i++) {
        lastCtx.markersById.delete(activeSpiderEventIds[i]);
      }
    }

    if (activeSpiderBadgeMarker) {
      const badgeEl = activeSpiderBadgeMarker.getElement()?.querySelector('.la-pin');
      if (badgeEl) badgeEl.classList.remove('is-spider-open');
    }

    const hadActive = activeSpiderKey !== null;
    activeSpiderKey = null;
    activeSpiderEventIds = [];
    activeSpiderBadgeMarker = null;

    if (hadActive && lastCtx) {
      try { lastCtx.hideCursorPreview?.(); } catch (_) {}
      try { lastCtx.updateMarkerStates?.(); } catch (_) {}
    }
  }

  function groupEventsByProximity(filtered, thresholdDeg = GROUP_THRESHOLD_DEG) {
    const valid = [];
    for (let i = 0; i < filtered.length; i++) {
      const ev = filtered[i];
      if (!ev) continue;
      const lat = Number(ev.lat);
      const lng = Number(ev.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      valid.push(ev);
    }

    // Deterministic canonical ordering so grouping & badge lead event never flicker on sort changes
    valid.sort((a, b) => {
      const tDiff = Number(Boolean(b.isTonight)) - Number(Boolean(a.isTonight));
      if (tDiff !== 0) return tDiff;
      const hDiff = (b.hype?.score || 0) - (a.hype?.score || 0);
      if (hDiff !== 0) return hDiff;
      const rDiff = (b.hype?.rsvpCount || 0) - (a.hype?.rsvpCount || 0);
      if (rDiff !== 0) return rDiff;
      const aTime = a.start instanceof Date ? a.start.getTime() : Number(a.start) || 0;
      const bTime = b.start instanceof Date ? b.start.getTime() : Number(b.start) || 0;
      if (aTime !== bTime) return aTime - bTime;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    const groups = [];
    for (let i = 0; i < valid.length; i++) {
      const ev = valid[i];
      const lat = Number(ev.lat);
      const lng = Number(ev.lng);
      let matched = null;
      let bestDist = Infinity;

      for (let g = 0; g < groups.length; g++) {
        const grp = groups[g];
        const dLat = Math.abs(lat - grp.lat);
        const dLng = Math.abs(lng - grp.lng);
        if (dLat <= thresholdDeg && dLng <= thresholdDeg) {
          const dist = Math.hypot(dLat, dLng);
          if (dist <= thresholdDeg && dist < bestDist) {
            bestDist = dist;
            matched = grp;
          }
        }
      }

      if (matched) {
        matched.events.push(ev);
        const n = matched.events.length;
        matched.lat = matched.lat + (lat - matched.lat) / n;
        matched.lng = matched.lng + (lng - matched.lng) / n;
      } else {
        groups.push({ lat, lng, events: [ev] });
      }
    }

    return groups;
  }

  function buildEventPinHtml(ev, opts) {
    const {
      cat,
      hype,
      isBigPulse,
      showAsPip,
      isSelected,
      shortTitle,
      esc,
      extraClass = '',
    } = opts;
    const tonight = Boolean(ev.isTonight);
    const score = ev.hype?.score ?? 70;
    const selectedCls = isSelected ? 'is-selected' : '';
    const extra = extraClass ? ` ${extraClass}` : '';

    if (showAsPip) {
      return `<div class="la-pin is-mobile-pip ${tonight ? 'is-tonight-calm' : 'is-future'} ${selectedCls}${extra}" style="--cat-color:${cat.color};--hype-color:${hype.color};" aria-label="${esc(ev.title)}"></div>`;
    }
    if (isBigPulse) {
      return `<div class="la-pin is-tonight ${selectedCls}${extra}" style="--cat-color:${cat.color};--hype-color:${hype.color};">
        <span class="pin-pulse-ring"></span>
        <span class="pin-pulse-ring-2"></span>
        <span class="pin-tonight-dot"></span>
        <span class="pin-title">${esc(shortTitle)}</span>
        <span class="pin-score">${score}</span>
      </div>`;
    }
    if (tonight) {
      return `<div class="la-pin is-tonight-calm ${selectedCls}${extra}" style="--cat-color:${cat.color};--hype-color:${hype.color};">
        <span class="pin-tonight-static"></span>
        <span class="pin-title">${esc(shortTitle)}</span>
        <span class="pin-score">${score}</span>
      </div>`;
    }
    return `<div class="la-pin is-future ${selectedCls}${extra}" style="--cat-color:${cat.color};--hype-color:${hype.color};">
      <span class="pin-dot"></span>
      <span class="pin-title">${esc(shortTitle)}</span>
      <span class="pin-score">${score}</span>
    </div>`;
  }

  function showVenueStackPreview(group, venueName, clientX, clientY, ctx) {
    if (window.innerWidth <= 900) return;
    const cursorPreview = document.getElementById('cursor-preview');
    if (!cursorPreview) return;

    const esc = ctx.esc || defaultEsc;
    const briefTitle = ctx.briefTitle || defaultBriefTitle;
    const CATEGORIES = ctx.CATEGORIES || {};
    const HYPE_META = ctx.HYPE_META || {};
    const leadEv = group.events[0];
    const leadCat = CATEGORIES[leadEv?.category] || CATEGORIES.warehouse || { color: '#F4C430', icon: '⚡', label: 'Venue' };

    let tonightCount = 0;
    for (let i = 0; i < group.events.length; i++) {
      if (group.events[i].isTonight) tonightCount++;
    }

    const total = group.events.length;
    const topShows = group.events.slice(0, 4);
    const remaining = total - topShows.length;
    const distLabel = safeFormatDistance(ctx.formatDistance, leadEv);
    const canSpiderfy = !(ctx.isMobileView && ctx.isMobileView()) && total <= 6;
    const footCta = canSpiderfy
      ? `CLICK TO FAN OUT / VIEW ALL ${total} SHOWS`
      : `CLICK TO VIEW ALL ${total} SHOWS`;

    const rowsHtml = topShows.map(ev => {
      const cat = CATEGORIES[ev.category] || leadCat;
      const hype = HYPE_META[ev.hype?.tier] || HYPE_META.elevated || { color: '#EAB308' };
      const whenLabel = ev.isTonight
        ? `● TONIGHT${ev.fmtTime ? ' · ' + ev.fmtTime : ''}`
        : `${ev.fmtShortDow || ev.fmtDay || 'UPCOMING'}${ev.fmtTime ? ' · ' + ev.fmtTime : ''}`;
      const priceLabel = ev.priceLabel || '';
      const isFree = /^free/i.test(priceLabel);
      return `<div class="cp-stack-row">
        <span class="cp-stack-dot" style="background:${cat.color};"></span>
        <div class="cp-stack-info">
          <div class="cp-stack-title">${esc(briefTitle(ev.title, 34))}</div>
          <div class="cp-stack-meta">
            <span class="${ev.isTonight ? 'cp-stack-tonight' : ''}">${esc(whenLabel)}</span>
            ${priceLabel ? `<span class="cp-stack-price ${isFree ? 'is-free' : ''}">${esc(priceLabel)}</span>` : ''}
          </div>
        </div>
        <span class="cp-stack-score" style="background:${hype.color};">${ev.hype?.score ?? 70}</span>
      </div>`;
    }).join('');

    cursorPreview.innerHTML = `
      <div class="cp-head" style="border-top: 3px solid ${leadCat.color};">
        <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          <span style="color:${leadCat.color};">${leadCat.icon || '📍'} ${esc(venueName.toUpperCase())}</span>
          ${distLabel ? `<span class="dist-badge">${esc(distLabel)}</span>` : ''}
        </span>
        <span style="color:${tonightCount ? '#FF4D4D' : '#F4C430'};flex-shrink:0;">
          ${tonightCount ? `● ${tonightCount} TONIGHT` : `${total} SHOWS`}
        </span>
      </div>
      <div class="cp-body">
        <div class="cp-meta" style="margin-top:0;">
          <strong style="color:#FFF;">${esc(venueName)}</strong>${leadEv?.subNeighborhood ? ` · ${esc(leadEv.subNeighborhood)}` : ''}
        </div>
        <div class="cp-stack-list">
          ${rowsHtml}
          ${remaining > 0 ? `<div class="cp-stack-more">+ ${remaining} more ${remaining === 1 ? 'show' : 'shows'} at this venue</div>` : ''}
        </div>
      </div>
      <div class="cp-foot">
        <span>${footCta}</span>
        <span>${total} AT VENUE</span>
      </div>`;

    cursorPreview.classList.add('visible');
    cursorPreview.setAttribute('aria-hidden', 'false');
    if (typeof ctx.positionCursorPreview === 'function') {
      ctx.positionCursorPreview(clientX, clientY);
    }
  }

  function computeSpiderOffsets(count) {
    // Pixel-space elliptical ring calibrated for compact ~110x22px horizontal event pills
    if (count === 2) {
      return [
        { dx: 0, dy: -40 },
        { dx: 0, dy: 40 },
      ];
    }
    if (count === 3) {
      const angles = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
      return angles.map(a => ({ dx: Math.cos(a) * 78, dy: Math.sin(a) * 52 }));
    }
    if (count === 4) {
      const angles = [-Math.PI / 4, Math.PI / 4, (3 * Math.PI) / 4, -(3 * Math.PI) / 4];
      return angles.map(a => ({ dx: Math.cos(a) * 86, dy: Math.sin(a) * 50 }));
    }
    const rx = count === 5 ? 98 : 108;
    const ry = count === 5 ? 64 : 70;
    const offsets = [];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      offsets.push({
        dx: Math.cos(angle) * rx,
        dy: Math.sin(angle) * ry,
      });
    }
    return offsets;
  }

  function openSpiderfy(group, groupKey, badgeMarker, bigPulseIds, ctx) {
    const {
      map,
      markersById,
      state,
      CATEGORIES,
      HYPE_META,
      briefTitle = defaultBriefTitle,
      esc = defaultEsc,
      showCursorPreview,
      positionCursorPreview,
      hideCursorPreview,
      selectEvent,
      updateMarkerStates,
    } = ctx;

    // Toggle closed if clicking the currently expanded venue badge
    if (activeSpiderKey === groupKey) {
      clearSpiderfy();
      return;
    }

    clearSpiderfy();
    const layer = ensureSpiderLayer(map);

    activeSpiderKey = groupKey;
    activeSpiderBadgeMarker = badgeMarker;
    activeSpiderEventIds = [];

    const badgeEl = badgeMarker.getElement()?.querySelector('.la-pin');
    if (badgeEl) badgeEl.classList.add('is-spider-open');

    const originLatLng = L.latLng(group.lat, group.lng);
    const centerPt = map.latLngToLayerPoint(originLatLng);
    const offsets = computeSpiderOffsets(group.events.length);

    for (let i = 0; i < group.events.length; i++) {
      const ev = group.events[i];
      const cat = CATEGORIES[ev.category] || CATEGORIES.warehouse || { color: '#FF3B30' };
      const hype = HYPE_META[ev.hype?.tier] || HYPE_META.elevated || { color: '#EAB308' };
      const isBigPulse = bigPulseIds.has(ev.id);
      const off = offsets[i];

      const targetPt = L.point(centerPt.x + off.dx, centerPt.y + off.dy);
      const targetLatLng = map.layerPointToLatLng(targetPt);

      const spoke = L.polyline([originLatLng, targetLatLng], {
        className: 'spider-spoke',
        color: cat.color || '#F4C430',
        weight: 1.5,
        opacity: 0.78,
        dashArray: '4 4',
        interactive: false,
      });
      spoke.addTo(layer);

      const html = buildEventPinHtml(ev, {
        cat,
        hype,
        isBigPulse,
        showAsPip: false,
        isSelected: ev.id === state.selectedId,
        shortTitle: briefTitle(ev.title, 16),
        esc,
        extraClass: 'is-spider-pin',
      });

      const icon = L.divIcon({
        className: 'la-pin-wrapper',
        html,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const spiderMarker = L.marker(targetLatLng, {
        icon,
        zIndexOffset: 1500 + i + (isBigPulse ? 100 : 0),
      });

      spiderMarker.on('mouseover', (e) => {
        state.hoveredId = ev.id;
        updateMarkerStates?.();
        const oe = e.originalEvent;
        if (oe) lastMouse = { x: oe.clientX, y: oe.clientY };
        showCursorPreview?.(ev, oe?.clientX ?? lastMouse.x, oe?.clientY ?? lastMouse.y);
      });
      spiderMarker.on('mousemove', (e) => {
        const oe = e.originalEvent;
        if (oe) {
          lastMouse = { x: oe.clientX, y: oe.clientY };
          positionCursorPreview?.(oe.clientX, oe.clientY);
        }
      });
      spiderMarker.on('mouseout', () => {
        state.hoveredId = null;
        updateMarkerStates?.();
        hideCursorPreview?.();
      });
      spiderMarker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        hideCursorPreview?.();
        // Keep spiderfied ring open while viewing shows at this venue
        selectEvent?.(ev.id, false);
      });

      spiderMarker.addTo(layer);
      markersById.set(ev.id, spiderMarker);
      activeSpiderEventIds.push(ev.id);
    }

    updateMarkerStates?.();
  }

  function renderGroupedMapMarkers(ctx) {
    if (!ctx || !ctx.map || !ctx.markerLayer || !ctx.markersById) return;
    lastCtx = ctx;

    const {
      map,
      markerLayer,
      markersById,
      filtered = [],
      state = {},
      CATEGORIES = {},
      HYPE_META = {},
      isMobileView = () => window.innerWidth <= 768,
      briefTitle = defaultBriefTitle,
      esc = defaultEsc,
      showCursorPreview,
      positionCursorPreview,
      hideCursorPreview,
      selectEvent,
      updateMarkerStates,
      openVenueStackModal,
    } = ctx;

    ensureSpiderLayer(map);

    const mobile = Boolean(isMobileView());
    const mobileCompact = mobile && map.getZoom() <= 12 && filtered.length > 18;

    // Order-independent ID signature so sorting or "+ Plan" toggles NEVER tear down unchanged markers
    const sortedIds = filtered.map(e => e.id).sort().join(',');
    const sig = `${mobile ? 'm' : 'd'}|${mobileCompact ? '1' : '0'}|${filtered.length}|${sortedIds}`;
    const layerClearedExternally = filtered.length > 0 && markerLayer.getLayers().length === 0;

    if (sig === lastSig && !layerClearedExternally) {
      updateMarkerStates?.();
      return;
    }
    lastSig = sig;

    // Dataset/zoom tier changed: cleanly reset any open spiderfy and rebuild markers
    clearSpiderfy();
    markerLayer.clearLayers();
    markersById.clear();

    if (!filtered.length) {
      updateMarkerStates?.();
      return;
    }

    // Top 6 tonight events with hype.score >= 90 get the glowing sonar pulse
    const bigPulseIds = new Set(
      filtered
        .filter(ev => ev.isTonight && (ev.hype?.score || 0) >= 90)
        .sort((a, b) => (b.hype?.score || 0) - (a.hype?.score || 0) || (b.hype?.rsvpCount || 0) - (a.hype?.rsvpCount || 0))
        .slice(0, 6)
        .map(ev => ev.id)
    );

    const groups = groupEventsByProximity(filtered, GROUP_THRESHOLD_DEG);

    // Zoomed-out mobile label decluttering (matching existing geographic spacing rules)
    const mobileLabeledIds = new Set(bigPulseIds);
    if (state.selectedId) mobileLabeledIds.add(state.selectedId);
    if (mobileCompact) {
      const pickedCoords = [];
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i];
        if (g.events.length >= 2 || g.events.some(ev => mobileLabeledIds.has(ev.id))) {
          pickedCoords.push([g.lat, g.lng]);
        }
      }
      const singletons = groups
        .filter(g => g.events.length === 1)
        .map(g => g.events[0])
        .sort((a, b) => Number(Boolean(b.isTonight)) - Number(Boolean(a.isTonight)) || (b.hype?.score || 0) - (a.hype?.score || 0));

      for (let i = 0; i < singletons.length; i++) {
        if (mobileLabeledIds.size >= 11) break;
        const ev = singletons[i];
        if (mobileLabeledIds.has(ev.id)) continue;
        const tooClose = pickedCoords.some(([la, ln]) => Math.hypot(la - ev.lat, ln - ev.lng) < 0.032);
        if (!tooClose) {
          mobileLabeledIds.add(ev.id);
          pickedCoords.push([ev.lat, ev.lng]);
        }
      }
    }

    const maxTitleLen = mobile ? 13 : 15;
    const maxVenueLen = mobile ? 12 : 15;

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const group = groups[gIdx];

      // ----------------------------------------------------------------------
      // SINGLETON EVENT MARKER (exact existing .la-pin markup)
      // ----------------------------------------------------------------------
      if (group.events.length === 1) {
        const ev = group.events[0];
        const cat = CATEGORIES[ev.category] || CATEGORIES.warehouse || { color: '#FF3B30' };
        const hype = HYPE_META[ev.hype?.tier] || HYPE_META.elevated || { color: '#EAB308' };
        const tonight = Boolean(ev.isTonight);
        const isBigPulse = bigPulseIds.has(ev.id);
        const showAsPip = mobileCompact && !mobileLabeledIds.has(ev.id);
        const shortTitle = showAsPip ? '' : briefTitle(ev.title, maxTitleLen);
        const score = ev.hype?.score ?? 70;

        const html = buildEventPinHtml(ev, {
          cat,
          hype,
          isBigPulse,
          showAsPip,
          isSelected: ev.id === state.selectedId,
          shortTitle,
          esc,
        });

        const icon = L.divIcon({
          className: 'la-pin-wrapper',
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = L.marker([ev.lat, ev.lng], {
          icon,
          zIndexOffset: isBigPulse
            ? 1100 + score
            : showAsPip
            ? (tonight ? 260 : 120)
            : tonight
            ? 400 + score
            : score,
        });

        marker.on('mouseover', (e) => {
          state.hoveredId = ev.id;
          updateMarkerStates?.();
          const oe = e.originalEvent;
          if (oe) lastMouse = { x: oe.clientX, y: oe.clientY };
          showCursorPreview?.(ev, oe?.clientX ?? lastMouse.x, oe?.clientY ?? lastMouse.y);
        });
        marker.on('mousemove', (e) => {
          const oe = e.originalEvent;
          if (oe) {
            lastMouse = { x: oe.clientX, y: oe.clientY };
            positionCursorPreview?.(oe.clientX, oe.clientY);
          }
        });
        marker.on('mouseout', () => {
          state.hoveredId = null;
          updateMarkerStates?.();
          hideCursorPreview?.();
        });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          hideCursorPreview?.();
          clearSpiderfy();
          selectEvent?.(ev.id, true);
        });

        marker.addTo(markerLayer);
        markersById.set(ev.id, marker);
        continue;
      }

      // ----------------------------------------------------------------------
      // MULTI-EVENT VENUE STACK BADGE (group.events.length >= 2)
      // ----------------------------------------------------------------------
      const leadEv = group.events[0];
      const cat = CATEGORIES[leadEv.category] || CATEGORIES.warehouse || { color: '#FF3B30' };
      const hype = HYPE_META[leadEv.hype?.tier] || HYPE_META.elevated || { color: '#EAB308' };
      const anyBigPulse = group.events.some(ev => bigPulseIds.has(ev.id));
      const anyTonight = group.events.some(ev => ev.isTonight);
      const venueName = pickGroupVenueName(group.events);
      const shortVenue = shortVenueName(venueName, maxVenueLen);
      const groupKey = `${group.lat.toFixed(5)},${group.lng.toFixed(5)}:${group.events.length}:${leadEv.id}`;
      const statusCls = anyBigPulse ? 'is-tonight' : anyTonight ? 'is-tonight-calm' : 'is-future';
      const leadScore = leadEv.hype?.score ?? 70;

      const indicatorHtml = anyBigPulse
        ? '<span class="pin-pulse-ring"></span><span class="pin-pulse-ring-2"></span><span class="pin-tonight-dot"></span>'
        : anyTonight
        ? '<span class="pin-tonight-static"></span>'
        : '<span class="pin-dot"></span>';

      const badgeHtml = `<div class="la-pin is-venue-stack ${statusCls}" style="--cat-color:${cat.color};--hype-color:${hype.color};" data-stack-key="${esc(groupKey)}" aria-label="${esc(venueName)} — ${group.events.length} events">
        ${indicatorHtml}
        <span class="pin-title">${esc(shortVenue)}</span>
        <span class="pin-stack-count">${group.events.length}</span>
      </div>`;

      const badgeIcon = L.divIcon({
        className: 'la-pin-wrapper',
        html: badgeHtml,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const badgeMarker = L.marker([group.lat, group.lng], {
        icon: badgeIcon,
        zIndexOffset: anyBigPulse ? 1150 + leadScore : anyTonight ? 460 + leadScore : 180 + leadScore,
      });

      badgeMarker.on('mouseover', (e) => {
        const oe = e.originalEvent;
        if (oe) lastMouse = { x: oe.clientX, y: oe.clientY };
        showVenueStackPreview(group, venueName, oe?.clientX ?? lastMouse.x, oe?.clientY ?? lastMouse.y, ctx);
      });
      badgeMarker.on('mousemove', (e) => {
        const oe = e.originalEvent;
        if (oe) {
          lastMouse = { x: oe.clientX, y: oe.clientY };
          positionCursorPreview?.(oe.clientX, oe.clientY);
        }
      });
      badgeMarker.on('mouseout', () => {
        hideCursorPreview?.();
      });
      badgeMarker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        hideCursorPreview?.();

        const isMob = Boolean(isMobileView());
        if (isMob || group.events.length > 6) {
          clearSpiderfy();
          if (typeof openVenueStackModal === 'function') {
            openVenueStackModal(group.events);
          } else {
            selectEvent?.(leadEv.id, true);
          }
          return;
        }

        openSpiderfy(group, groupKey, badgeMarker, bigPulseIds, ctx);
      });

      badgeMarker.addTo(markerLayer);
    }

    updateMarkerStates?.();
  }

  window.SupMapV2 = {
    initTileLayerWithFallback,
    renderGroupedMapMarkers,
    clearSpiderfy,
    isSpiderfied: () => activeSpiderKey !== null,
    GROUP_THRESHOLD_DEG,
  };
})();
