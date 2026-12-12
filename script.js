// script.js
// This file powers the interactive visited countries timeline. It uses amCharts 5
// to render a 3D globe or flat world map and overlays visited countries loaded
// from visits.json based on the selected year.

(function() {
  // Array to hold visit records: { year: Number, country: String }
  const visits = [];

  // Map of country codes to country names for quick lookup when displaying
  const countryMap = {};

  // Curated vibrant highlight palette for playback so every year stays legible and cohesive
  const PLAYBACK_PALETTE = [
    0xf97316, // Coral Orange
    0x0ea5e9, // Sky Blue
    0x10b981, // Emerald
    0x8b5cf6, // Violet
    0xec4899, // Rose
    0xf59e0b, // Amber
    0x14b8a6, // Teal
    0x6366f1  // Indigo
  ];

  // Map palettes for Light and Dark modes
  const MAP_THEMES = {
    light: {
      defaultFill: 0xe2e8f0,
      visitedPastFill: 0x475569,
      // Heatmap shading for past visits, by visit count: 1, 2, 3+
      heatFills: [0x93c5fd, 0x3b82f6, 0x1e40af],
      visitedCurrentFill: 0xf97316,
      hoverFill: 0x94a3b8,
      defaultStroke: 0xffffff,
      selectedStroke: 0x1d4ed8,
      oceanFill: 0xdbeafe,
      oceanStroke: 0x93c5fd,
      graticuleStroke: 0x60a5fa
    },
    dark: {
      defaultFill: 0x1e293b,
      visitedPastFill: 0x64748b,
      heatFills: [0x1d4ed8, 0x38bdf8, 0xbae6fd],
      visitedCurrentFill: 0xf97316,
      hoverFill: 0x334155,
      defaultStroke: 0x0f172a,
      selectedStroke: 0x60a5fa,
      oceanFill: 0x0c192c,
      oceanStroke: 0x1e3a8a,
      graticuleStroke: 0x38bdf8
    }
  };

  // Wait for the DOM to finish loading
  window.addEventListener('load', () => {
    const yearSlider = document.getElementById('year-slider');
    const yearLabel = document.getElementById('year-label');
    const countryCountEl = document.getElementById('country-count');
    const flagRowEl = document.getElementById('flag-row');
    const chartDivEl = document.getElementById('chartdiv');
    const mapLabel = document.getElementById('map-label');
    const playButton = document.getElementById('play-button');
    const resetButton = document.getElementById('reset-button');
    const shareButton = document.getElementById('share-button');
    const yearChartEl = document.getElementById('year-chart');
    const yearChartSummaryEl = document.getElementById('year-chart-summary');

    // Theme toggle elements
    const themeToggleBtn = document.getElementById('theme-toggle');
    const themeIcon = document.getElementById('theme-icon');
    const themeText = document.getElementById('theme-text');

    // Projection toggle buttons
    const flatModeBtn = document.getElementById('flat-mode-btn');
    const globeModeBtn = document.getElementById('globe-mode-btn');

    // Visit history popover elements
    const visitPopover = document.getElementById('visit-popover');
    const popoverFlag = document.getElementById('popover-flag');
    const popoverCountry = document.getElementById('popover-country');
    const popoverSubtitle = document.getElementById('popover-subtitle');
    const popoverYears = document.getElementById('popover-years');
    const popoverClose = document.getElementById('popover-close');

    // Shareable-link state from the URL, e.g. ?year=2023&country=FR&mode=flat
    const urlParams = new URLSearchParams(window.location.search);
    const initialYearParam = parseInt(urlParams.get('year'), 10);
    const initialCountryParam = (urlParams.get('country') || '').toUpperCase();
    const initialModeParam = urlParams.get('mode');
    const hasSharedState = Number.isFinite(initialYearParam) ||
      /^[A-Z]{2}$/.test(initialCountryParam) ||
      initialModeParam === 'flat' || initialModeParam === 'globe';

    // Playback, readiness & interaction state (3D Globe enabled by default)
    let playInterval = null;
    let isPlaying = false;
    let isPaused = false;
    let isGlobe = initialModeParam !== 'flat';
    let selectedCountryCode = null;
    let dataLoaded = false;
    let mapReady = false;
    let hasAutoPlayed = false;
    let initialStateApplied = false;

    // Reflect a shared ?mode=flat link in the projection toggle right away
    flatModeBtn.classList.toggle('active', !isGlobe);
    globeModeBtn.classList.toggle('active', isGlobe);
    flatModeBtn.setAttribute('aria-pressed', String(!isGlobe));
    globeModeBtn.setAttribute('aria-pressed', String(isGlobe));

    // Determine initial theme from localStorage or OS preference
    let currentTheme = 'light';
    try {
      const saved = localStorage.getItem('time-trails-theme');
      if (saved === 'dark' || saved === 'light') {
        currentTheme = saved;
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        currentTheme = 'dark';
      }
    } catch (e) {
      // Ignore storage access errors
    }

    // Playback speed in milliseconds. Increase to slow down or decrease to speed up.
    const PLAY_DELAY_MS = 2500;

    // Track currently rendered flags so existing flags don't flicker during playback
    let renderedFlags = [];

    // Colors for different map states
    let defaultColor;
    let visitedPastColor;
    let heatColors = [];
    let visitedCurrentColor;
    let defaultStrokeColor;
    let selectedStrokeColor;

    // Variables to hold amCharts objects
    let root;
    let chart;
    let backgroundSeries;
    let graticuleSeries;
    let polygonSeries;

    // Apply Light or Dark theme to DOM and amCharts map
    function applyTheme(theme) {
      currentTheme = theme === 'dark' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', currentTheme);

      if (themeIcon && themeText && themeToggleBtn) {
        if (currentTheme === 'dark') {
          themeIcon.textContent = '☀️';
          themeText.textContent = 'Light';
          themeToggleBtn.setAttribute('aria-label', 'Switch to light mode');
        } else {
          themeIcon.textContent = '🌙';
          themeText.textContent = 'Dark';
          themeToggleBtn.setAttribute('aria-label', 'Switch to dark mode');
        }
      }

      try {
        localStorage.setItem('time-trails-theme', currentTheme);
      } catch (e) {
        // Ignore storage access errors
      }

      applyMapTheme();
    }

    // Sync amCharts colors with the active theme
    function applyMapTheme() {
      if (!polygonSeries || !backgroundSeries || !graticuleSeries) return;
      const palette = MAP_THEMES[currentTheme];

      defaultColor = am5.color(palette.defaultFill);
      visitedPastColor = am5.color(palette.visitedPastFill);
      heatColors = palette.heatFills.map(hex => am5.color(hex));
      visitedCurrentColor = am5.color(palette.visitedCurrentFill);
      defaultStrokeColor = am5.color(palette.defaultStroke);
      selectedStrokeColor = am5.color(palette.selectedStroke);

      backgroundSeries.mapPolygons.template.setAll({
        fill: am5.color(palette.oceanFill),
        stroke: am5.color(palette.oceanStroke)
      });
      backgroundSeries.mapPolygons.each(polygon => {
        polygon.setAll({
          fill: am5.color(palette.oceanFill),
          stroke: am5.color(palette.oceanStroke)
        });
      });

      graticuleSeries.mapLines.template.setAll({
        stroke: am5.color(palette.graticuleStroke),
        strokeOpacity: currentTheme === 'dark' ? 0.18 : 0.25
      });
      graticuleSeries.mapLines.each(line => {
        line.setAll({
          stroke: am5.color(palette.graticuleStroke),
          strokeOpacity: currentTheme === 'dark' ? 0.18 : 0.25
        });
      });

      polygonSeries.mapPolygons.template.states.create('hover', {
        fill: am5.color(palette.hoverFill)
      });

      updateMap(parseInt(yearSlider.value, 10));
    }

    // Apply initial theme to UI right away
    applyTheme(currentTheme);

    // Sorted unique years that actually have visits (playback skips the rest)
    function getVisitYears() {
      return Array.from(new Set(visits.map(r => r.year))).sort((a, b) => a - b);
    }

    // Keep the URL in sync with the current view so it can be copied and shared
    function syncUrl() {
      if (!initialStateApplied) return;
      const params = new URLSearchParams();
      params.set('year', yearSlider.value);
      if (selectedCountryCode) {
        params.set('country', selectedCountryCode);
      }
      params.set('mode', isGlobe ? 'globe' : 'flat');
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', newUrl);
    }

    // Apply a shared link's year / country / mode once data and map are ready.
    // A shared view is shown as-is instead of auto-playing over it.
    function applyInitialState() {
      if (!dataLoaded || !mapReady || initialStateApplied) return;
      initialStateApplied = true;

      if (initialModeParam === 'flat' || initialModeParam === 'globe') {
        setMapMode(initialModeParam === 'globe');
      }

      const countryYears = /^[A-Z]{2}$/.test(initialCountryParam)
        ? getVisitYearsForCountry(initialCountryParam)
        : [];
      let targetYear = Number.isFinite(initialYearParam) ? initialYearParam : null;
      if (targetYear === null && countryYears.length > 0) {
        targetYear = countryYears[countryYears.length - 1];
      }
      if (targetYear !== null) {
        const minYear = parseInt(yearSlider.min, 10);
        const maxYear = parseInt(yearSlider.max, 10);
        yearSlider.value = Math.min(maxYear, Math.max(minYear, targetYear));
      }
      updateMap(parseInt(yearSlider.value, 10));

      if (countryYears.length > 0) {
        openVisitPopover(initialCountryParam, true);
      }
      syncUrl();

      if (!hasSharedState) {
        maybeAutoPlay();
      }
    }

    // Auto-play once both visits.json and the amCharts map are ready
    function maybeAutoPlay() {
      if (dataLoaded && mapReady && !hasAutoPlayed && visits.length > 0) {
        hasAutoPlayed = true;
        setTimeout(() => {
          if (!isPlaying && !isPaused) {
            startPlayback(true);
          }
        }, 400);
      }
    }

    // Always load visits directly from visits.json so direct file edits take effect immediately
    fetch('visits.json')
      .then(resp => resp.json())
      .then(data => {
        const rawList = Array.isArray(data)
          ? data
          : (data && Array.isArray(data.visits) ? data.visits : []);

        const converted = rawList
          .map(item => {
            const y = parseInt(item.year, 10);
            if (Number.isFinite(y) && typeof item.country === 'string') {
              return { year: y, country: item.country };
            }
            return null;
          })
          .filter(Boolean)
          .sort((a, b) => a.year - b.year);

        visits.push(...converted);
        updateSliderRange();
        yearSlider.value = parseInt(yearSlider.min, 10);
        renderYearChart();
        updateMap(parseInt(yearSlider.value, 10));
        dataLoaded = true;
        applyInitialState();
      })
      .catch(err => console.error('Error loading visits.json:', err));

    // Set default slider range until visits.json finishes loading
    updateSliderRange();
    yearSlider.value = parseInt(yearSlider.min, 10);
    yearLabel.textContent = yearSlider.value;
    updateSliderFill();

    // Sync the CSS progress fill along the range slider track
    function updateSliderFill() {
      const min = parseFloat(yearSlider.min) || 0;
      const max = parseFloat(yearSlider.max) || 100;
      const val = parseFloat(yearSlider.value) || min;
      const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
      yearSlider.style.setProperty('--slider-progress', `${pct}%`);
    }

    // Recalculate the slider's min and max years based on visits
    function updateSliderRange() {
      yearSlider.min = 1980;
      yearSlider.max = 2030;

      if (visits.length > 0) {
        const years = visits
          .map(rec => parseInt(rec.year, 10))
          .filter(y => Number.isFinite(y));
        if (years.length > 0) {
          const minYear = Math.min(...years);
          const maxYear = Math.max(...years);
          yearSlider.min = minYear - 1;
          yearSlider.max = maxYear + 1;
        }
      }

      const minVal = parseInt(yearSlider.min, 10);
      const maxVal = parseInt(yearSlider.max, 10);
      let currentVal = parseInt(yearSlider.value, 10);
      if (currentVal < minVal) currentVal = minVal;
      if (currentVal > maxVal) currentVal = maxVal;
      yearSlider.value = currentVal;
      yearLabel.textContent = yearSlider.value;
      updateSliderFill();
    }

    // Return sorted unique years visited for a given country code
    function getVisitYearsForCountry(code) {
      const years = visits
        .filter(r => r.country === code)
        .map(r => r.year);
      return Array.from(new Set(years)).sort((a, b) => a - b);
    }

    // Rotate 3D globe smoothly along the shortest path toward the selected country
    function focusCountryOnMap(code, duration = 850) {
      if (!polygonSeries || !chart || !isGlobe) return;
      const dataItem = polygonSeries.getDataItemById(code);
      if (!dataItem) return;
      const polygon = dataItem.get('mapPolygon');
      if (!polygon) return;

      const centroid = polygon.visualCentroid();
      if (centroid && Number.isFinite(centroid.longitude) && Number.isFinite(centroid.latitude)) {
        const currentRotX = chart.get('rotationX') || 0;
        const rawTargetX = -centroid.longitude;
        const shortestDeltaX = (((rawTargetX - currentRotX + 180) % 360) + 360) % 360 - 180;
        const targetRotX = currentRotX + shortestDeltaX;

        chart.animate({
          key: 'rotationX',
          to: targetRotX,
          duration,
          easing: am5.ease.out(am5.ease.cubic)
        });
        chart.animate({
          key: 'rotationY',
          to: -centroid.latitude,
          duration,
          easing: am5.ease.out(am5.ease.cubic)
        });
      }
    }

    // Sync active ring state on flag buttons
    function syncActiveFlagButton() {
      if (!flagRowEl) return;
      Array.from(flagRowEl.children).forEach(btn => {
        btn.classList.toggle('active', btn.dataset.code === selectedCountryCode);
      });
    }

    // Open visit history popover for a country
    function openVisitPopover(code, shouldFocusMap = true) {
      const years = getVisitYearsForCountry(code);
      if (years.length === 0 || !visitPopover) return;

      selectedCountryCode = code;
      const lowerCode = code.toLowerCase();
      const name = countryMap[code] || code;
      const activeYear = parseInt(yearSlider.value, 10);

      popoverFlag.src = `https://flagcdn.com/w40/${lowerCode}.png`;
      popoverFlag.srcset = `https://flagcdn.com/w80/${lowerCode}.png 2x`;
      popoverFlag.alt = name;
      popoverCountry.textContent = name;
      popoverSubtitle.textContent = years.length === 1
        ? '1 logged visit'
        : `${years.length} logged visits`;

      popoverYears.innerHTML = '';
      years.forEach(yr => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'popover-year-pill';
        if (yr === activeYear) {
          pill.classList.add('current');
        }
        pill.textContent = yr;
        pill.title = `Jump timeline to ${yr}`;
        pill.addEventListener('click', () => {
          pausePlayback();
          yearSlider.value = yr;
          updateMap(yr);
        });
        popoverYears.appendChild(pill);
      });

      visitPopover.hidden = false;
      syncActiveFlagButton();
      applySelectedCountryHighlight();
      syncUrl();
      if (shouldFocusMap) {
        focusCountryOnMap(code);
      }
    }

    // Close visit history popover and clear selection
    function closeVisitPopover() {
      selectedCountryCode = null;
      if (visitPopover) {
        visitPopover.hidden = true;
      }
      syncActiveFlagButton();
      applySelectedCountryHighlight();
      syncUrl();
    }

    // Apply or clear the highlight stroke on the selected country polygon
    function applySelectedCountryHighlight() {
      if (!polygonSeries) return;
      polygonSeries.mapPolygons.each(function(polygon) {
        polygon.setAll({
          stroke: defaultStrokeColor,
          strokeWidth: 0.7
        });
      });

      if (selectedCountryCode) {
        const dataItem = polygonSeries.getDataItemById(selectedCountryCode);
        if (dataItem) {
          const polygon = dataItem.get('mapPolygon');
          if (polygon) {
            polygon.setAll({
              stroke: selectedStrokeColor,
              strokeWidth: 2
            });
            polygon.toFront();
          }
        }
      }
    }

    // Smoothly update clickable flags without flickering existing ones
    function updateFlags(uniqueCountries) {
      if (!flagRowEl) return;

      let prefixMatch = 0;
      while (
        prefixMatch < renderedFlags.length &&
        prefixMatch < uniqueCountries.length &&
        renderedFlags[prefixMatch] === uniqueCountries[prefixMatch]
      ) {
        prefixMatch++;
      }

      while (flagRowEl.children.length > prefixMatch) {
        flagRowEl.removeChild(flagRowEl.lastChild);
      }

      for (let i = prefixMatch; i < uniqueCountries.length; i++) {
        const code = uniqueCountries[i];
        const lowerCode = code.toLowerCase();
        const name = countryMap[code] || code;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'country-flag-btn';
        btn.dataset.code = code;
        btn.title = `${name} — click for visit history`;
        btn.setAttribute('aria-label', `${name} visit history`);

        const img = document.createElement('img');
        img.src = `https://flagcdn.com/w40/${lowerCode}.png`;
        img.srcset = `https://flagcdn.com/w80/${lowerCode}.png 2x`;
        img.alt = name;
        img.className = 'country-flag';

        btn.appendChild(img);
        btn.addEventListener('click', () => {
          if (selectedCountryCode === code && !visitPopover.hidden) {
            closeVisitPopover();
          } else {
            openVisitPopover(code, true);
          }
        });

        flagRowEl.appendChild(btn);
      }

      // Refresh titles once countryMap finishes loading
      Array.from(flagRowEl.children).forEach((btn, idx) => {
        const code = uniqueCountries[idx];
        const name = countryMap[code] || code;
        const img = btn.querySelector('img');
        btn.title = `${name} — click for visit history`;
        btn.setAttribute('aria-label', `${name} visit history`);
        if (img && img.alt !== name) {
          img.alt = name;
        }
      });

      renderedFlags = uniqueCountries.slice();
      syncActiveFlagButton();
    }

    // Build the visits-per-year bar chart (every year in range, gaps included)
    function renderYearChart() {
      if (!yearChartEl || visits.length === 0) return;

      const countsByYear = new Map();
      visits.forEach(r => countsByYear.set(r.year, (countsByYear.get(r.year) || 0) + 1));
      const visitYears = getVisitYears();
      const firstYear = visitYears[0];
      const lastYear = visitYears[visitYears.length - 1];
      const maxCount = Math.max(...countsByYear.values());
      const uniqueCountries = new Set(visits.map(r => r.country)).size;

      if (yearChartSummaryEl) {
        yearChartSummaryEl.textContent =
          `${visits.length} visits · ${uniqueCountries} countries · ${firstYear}–${lastYear}`;
      }

      yearChartEl.innerHTML = '';
      for (let year = firstYear; year <= lastYear; year++) {
        const count = countsByYear.get(year) || 0;
        const names = visits
          .filter(r => r.year === year)
          .map(r => countryMap[r.country] || r.country);

        const bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'year-bar';
        bar.dataset.year = year;
        bar.title = count === 0
          ? `${year}: no visits`
          : `${year}: ${count} visit${count === 1 ? '' : 's'} — ${names.join(', ')}`;
        bar.setAttribute('aria-label', bar.title);

        const value = document.createElement('span');
        value.className = 'year-bar-value';
        value.textContent = count > 0 ? count : '';

        const column = document.createElement('span');
        column.className = 'year-bar-column';
        column.style.height = count > 0
          ? `${Math.max(14, (count / maxCount) * 100)}%`
          : '3px';

        const label = document.createElement('span');
        label.className = 'year-bar-label';
        label.textContent = `’${String(year).slice(2)}`;

        bar.append(value, column, label);
        bar.addEventListener('click', () => {
          pausePlayback();
          yearSlider.value = year;
          updateMap(year);
        });
        yearChartEl.appendChild(bar);
      }

      updateYearChart(parseInt(yearSlider.value, 10));
    }

    // Highlight the selected year in the chart; dim years still to come
    function updateYearChart(year) {
      if (!yearChartEl) return;
      Array.from(yearChartEl.children).forEach(bar => {
        const barYear = parseInt(bar.dataset.year, 10);
        bar.classList.toggle('active', barYear === year);
        bar.classList.toggle('future', barYear > year);
      });
    }

    // Update map colors, flags, slider fill, popover active year, and counter
    function updateMap(year) {
      yearLabel.textContent = year;
      updateSliderFill();
      updateYearChart(year);
      syncUrl();

      const pastVisitCounts = new Map();
      const visitedCurrent = [];
      const uniqueCountries = [];
      const seen = new Set();

      for (const record of visits) {
        if (record.year <= year && !seen.has(record.country)) {
          seen.add(record.country);
          uniqueCountries.push(record.country);
        }
        if (record.year < year) {
          pastVisitCounts.set(record.country, (pastVisitCounts.get(record.country) || 0) + 1);
        } else if (record.year === year) {
          visitedCurrent.push(record.country);
        }
      }

      if (countryCountEl) {
        countryCountEl.textContent = uniqueCountries.length;
      }

      updateFlags(uniqueCountries);

      // Keep active year pill synced if popover is open
      if (selectedCountryCode && visitPopover && !visitPopover.hidden) {
        Array.from(popoverYears.children).forEach(pill => {
          pill.classList.toggle('current', parseInt(pill.textContent, 10) === year);
        });
      }

      if (mapLabel) {
        const names = visitedCurrent
          .map(code => countryMap[code])
          .filter(Boolean);
        if (names.length > 0) {
          mapLabel.textContent = names.join(' · ');
          mapLabel.style.display = 'block';
        } else {
          mapLabel.textContent = '';
          mapLabel.style.display = 'none';
        }
      }

      if (!polygonSeries) return;

      // Reset all countries to default fill and tooltip
      polygonSeries.mapPolygons.each(function(polygon) {
        polygon.set('fill', defaultColor);
        polygon.set('tooltipText', '{name}');
      });

      // Heatmap-shade countries visited in previous years by visit count
      pastVisitCounts.forEach((count, code) => {
        const dataItem = polygonSeries.getDataItemById(code);
        if (dataItem) {
          const polygon = dataItem.get('mapPolygon');
          const tier = Math.min(count, 3) - 1;
          polygon.set('fill', heatColors[tier] || visitedPastColor);
          const name = countryMap[code] || code;
          polygon.set('tooltipText', `${name} — ${count} visit${count === 1 ? '' : 's'} before ${year}`);
        }
      });

      // Highlight countries visited in the selected year
      visitedCurrent.forEach((code, idx) => {
        const dataItem = polygonSeries.getDataItemById(code);
        if (dataItem) {
          const paletteColor = PLAYBACK_PALETTE[(year + idx) % PLAYBACK_PALETTE.length];
          const colour = isPlaying ? am5.color(paletteColor) : visitedCurrentColor;
          const polygon = dataItem.get('mapPolygon');
          polygon.set('fill', colour);
          const totalVisits = (pastVisitCounts.get(code) || 0) + 1;
          const name = countryMap[code] || code;
          polygon.set('tooltipText', totalVisits > 1
            ? `${name} — visited in ${year} (${totalVisits} visits so far)`
            : `${name} — visited in ${year}`);
        }
      });

      // While playing in 3D Globe mode, smoothly rotate to center the first country of this year
      if (isPlaying && isGlobe && visitedCurrent.length > 0) {
        focusCountryOnMap(visitedCurrent[0], 900);
      }

      applySelectedCountryHighlight();
    }

    // Switch between Flat (Mercator) and 3D Globe (Orthographic) projections
    function setMapMode(globeMode) {
      if (isGlobe === globeMode && chart) return;
      isGlobe = globeMode;

      flatModeBtn.classList.toggle('active', !isGlobe);
      globeModeBtn.classList.toggle('active', isGlobe);
      flatModeBtn.setAttribute('aria-pressed', String(!isGlobe));
      globeModeBtn.setAttribute('aria-pressed', String(isGlobe));
      syncUrl();

      if (!chart) return;

      if (isGlobe) {
        chart.set('projection', am5map.geoOrthographic());
        chart.set('panX', 'rotateX');
        chart.set('panY', 'rotateY');
        backgroundSeries.show();
        graticuleSeries.show();
        chartDivEl.classList.add('globe-mode');
        chart.goHome();
        if (selectedCountryCode) {
          focusCountryOnMap(selectedCountryCode);
        }
      } else {
        chart.set('projection', am5map.geoMercator());
        chart.set('panX', 'translateX');
        chart.set('panY', 'translateY');
        chart.set('rotationX', 0);
        chart.set('rotationY', 0);
        backgroundSeries.hide();
        graticuleSeries.hide();
        chartDivEl.classList.remove('globe-mode');
        chart.goHome();
      }
    }

    // Populate the country code -> name lookup map from geodata
    function populateCountryMap() {
      const features = am5geodata_worldIndiaLow.features;
      for (const feature of features) {
        countryMap[feature.id] = feature.properties.name;
      }
    }

    // Initialize the amCharts map in 3D Globe mode by default
    am5.ready(function() {
      const palette = MAP_THEMES[currentTheme];

      root = am5.Root.new('chartdiv');
      if (root._logo) {
        root._logo.dispose();
      }
      root.setThemes([am5themes_Animated.new(root)]);

      chart = root.container.children.push(am5map.MapChart.new(root, {
        panX: isGlobe ? 'rotateX' : 'translateX',
        panY: isGlobe ? 'rotateY' : 'translateY',
        projection: isGlobe ? am5map.geoOrthographic() : am5map.geoMercator()
      }));

      // Circular ocean sphere backdrop (visible by default in 3D Globe mode)
      backgroundSeries = chart.series.push(am5map.MapPolygonSeries.new(root, {}));
      backgroundSeries.mapPolygons.template.setAll({
        fill: am5.color(palette.oceanFill),
        fillOpacity: 1,
        stroke: am5.color(palette.oceanStroke),
        strokeWidth: 1.2
      });
      backgroundSeries.data.push({
        geometry: am5map.getGeoRectangle(90, 180, -90, -180)
      });

      // Subtle latitude/longitude grid lines (visible by default in 3D Globe mode)
      graticuleSeries = chart.series.push(am5map.GraticuleSeries.new(root, {}));
      graticuleSeries.mapLines.template.setAll({
        stroke: am5.color(palette.graticuleStroke),
        strokeOpacity: currentTheme === 'dark' ? 0.18 : 0.25
      });

      polygonSeries = chart.series.push(am5map.MapPolygonSeries.new(root, {
        // Use the India-specific world map so contested regions like Kashmir are shown as part of India
        geoJSON: am5geodata_worldIndiaLow
      }));

      defaultColor = am5.color(palette.defaultFill);
      visitedPastColor = am5.color(palette.visitedPastFill);
      heatColors = palette.heatFills.map(hex => am5.color(hex));
      visitedCurrentColor = am5.color(palette.visitedCurrentFill);
      defaultStrokeColor = am5.color(palette.defaultStroke);
      selectedStrokeColor = am5.color(palette.selectedStroke);

      polygonSeries.mapPolygons.template.setAll({
        tooltipText: '{name}',
        fill: defaultColor,
        stroke: defaultStrokeColor,
        strokeWidth: 0.7,
        interactive: true,
        cursorOverStyle: 'pointer'
      });

      polygonSeries.mapPolygons.template.states.create('hover', {
        fill: am5.color(palette.hoverFill)
      });

      // Clicking a visited country directly on the map opens its visit history popover
      polygonSeries.mapPolygons.template.events.on('click', function(ev) {
        const dataItem = ev.target.dataItem;
        const code = dataItem && dataItem.get('id');
        if (!code) return;

        const years = getVisitYearsForCountry(code);
        if (years.length > 0) {
          openVisitPopover(code, true);
        } else {
          closeVisitPopover();
        }
      });

      if (!isGlobe) {
        backgroundSeries.hide();
        graticuleSeries.hide();
      }
      chartDivEl.classList.toggle('globe-mode', isGlobe);
      populateCountryMap();
      renderYearChart();
      updateMap(parseInt(yearSlider.value, 10));
      mapReady = true;
      applyInitialState();
    });

    // Play through years that have visits only, skipping empty years.
    // Resuming after a pause continues from the current year; a fresh
    // start (or pressing Play at the end) begins at the first visit year.
    function startPlayback(fromStart = false) {
      if (isPlaying) return;
      const visitYears = getVisitYears();
      if (visitYears.length === 0) return;

      isPlaying = true;
      isPaused = false;
      playButton.classList.add('playing');
      playButton.textContent = '⏸ Pause';
      playButton.setAttribute('aria-label', 'Pause timeline');

      const currentYear = parseInt(yearSlider.value, 10);
      const lastYear = visitYears[visitYears.length - 1];
      if (fromStart || currentYear < visitYears[0] || currentYear >= lastYear) {
        yearSlider.value = visitYears[0];
      }
      updateMap(parseInt(yearSlider.value, 10));

      playInterval = setInterval(() => {
        const year = parseInt(yearSlider.value, 10);
        const nextYear = visitYears.find(y => y > year);
        yearSlider.value = nextYear === undefined ? visitYears[0] : nextYear;
        updateMap(parseInt(yearSlider.value, 10));
      }, PLAY_DELAY_MS);
    }

    // Pause in place so Play resumes from the current year
    function pausePlayback() {
      if (playInterval) {
        clearInterval(playInterval);
        playInterval = null;
      }
      const visitYears = getVisitYears();
      const atEnd = visitYears.length > 0 &&
        parseInt(yearSlider.value, 10) >= visitYears[visitYears.length - 1];
      if (isPlaying && !atEnd) {
        isPaused = true;
      }
      isPlaying = false;
      playButton.classList.remove('playing');
      playButton.textContent = isPaused ? '▶ Resume' : '▶ Play';
      playButton.setAttribute('aria-label', isPaused ? 'Resume timeline' : 'Play timeline');
    }

    // Full stop: next Play starts again from the first visit year
    function stopPlayback() {
      pausePlayback();
      isPaused = false;
      playButton.textContent = '▶ Play';
      playButton.setAttribute('aria-label', 'Play timeline');
    }

    // Theme toggle listener
    if (themeToggleBtn) {
      themeToggleBtn.addEventListener('click', () => {
        applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
      });
    }

    // Projection toggle listeners
    flatModeBtn.addEventListener('click', () => setMapMode(false));
    globeModeBtn.addEventListener('click', () => setMapMode(true));

    // Close popover via button or Escape key
    popoverClose.addEventListener('click', closeVisitPopover);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && visitPopover && !visitPopover.hidden) {
        closeVisitPopover();
      }
    });

    // Scrubbing the slider pauses playback so Play resumes from there
    yearSlider.addEventListener('input', () => {
      pausePlayback();
      const year = parseInt(yearSlider.value, 10);
      updateMap(year);
    });

    // Play/Pause button functionality (pause keeps your place for Resume)
    playButton.addEventListener('click', () => {
      if (!isPlaying) {
        startPlayback();
      } else {
        pausePlayback();
      }
    });

    // Reset button functionality
    resetButton.addEventListener('click', () => {
      stopPlayback();
      closeVisitPopover();
      const visitYears = getVisitYears();
      yearSlider.value = visitYears.length > 0
        ? visitYears[0]
        : parseInt(yearSlider.min, 10);
      updateMap(parseInt(yearSlider.value, 10));
    });

    // Copy a shareable link to the current year / country / map mode
    if (shareButton) {
      let shareFeedbackTimer = null;
      shareButton.addEventListener('click', async () => {
        syncUrl();
        const url = window.location.href;
        let copied = false;
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch (e) {
          const textarea = document.createElement('textarea');
          textarea.value = url;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.select();
          try {
            copied = document.execCommand('copy');
          } catch (err) {
            copied = false;
          }
          textarea.remove();
        }
        shareButton.textContent = copied ? '✓ Copied' : 'Copy failed';
        clearTimeout(shareFeedbackTimer);
        shareFeedbackTimer = setTimeout(() => {
          shareButton.textContent = '🔗 Share';
        }, 2000);
      });
    }
  });
})();