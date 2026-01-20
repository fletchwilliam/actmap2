/**
 * Main Application Entry Point
 * Initializes and connects all modules
 * @module app
 */

// Import all modules
import { initMap, setBasemap, fitMapToAllLayers, togglePanel, toggleFilterPanel, toggleStylePanel, zoomToLayer } from './map-core.js';
import * as state from './state.js';
import { applyPreset } from './utils.js';
import {
    loadCoreDataset,
    loadCoreDatasetFromUrl,
    addCustomLayer,
    toggleCoreLayer,
    toggleCustomLayer,
    removeCustomLayer,
    updateStats,
    setLayerCallbacks,
    applyPathsFilters,
    applyLanesFilters,
    applyCustomLayerFilters
} from './layers.js';
import {
    applyFilters,
    updateFilterPanel,
    setFilterCallbacks,
    setColorByField,
    setFilterValueColor,
    updateCategoricalFilter,
    updateNumericFilter,
    updateTimeRangeFilter,
    selectAllValues,
    selectNoneValues,
    clearFilters,
    toggleFeedbackFilterValue,
    selectAllFeedbackFilter,
    selectNoneFeedbackFilter,
    clearFeedbackFilters
} from './filters.js';
import {
    closeFeedbackPanel,
    resetFeedbackForm,
    setFeedbackRating,
    downloadFeedback,
    loadFeedbackFiles,
    updateFeedbackLayer,
    toggleFeedbackLayer,
    attachFeedbackClickHandler,
    setupFeedbackMapClickHandler,
    initFeedbackValidation,
    setFeedbackCallbacks,
    handleImageSelect
} from './feedback.js';
import {
    setMode,
    updateSelectionStatus,
    setupSelectionEvents,
    clearSelection,
    closeAnalysisPanel,
    zoomToSelection,
    exportSelectedToCSV,
    copyAnalysisToClipboard
} from './analysis.js';
import {
    updateStylePanel,
    updateLayerStyle,
    applyAllStyles,
    resetAllStyles,
    applyStylePreset,
    getLayerStyle,
    setStyleCallbacks
} from './styles.js';
import {
    centerOnLocation,
    isGeolocationSupported,
    useGPSForFeedback,
    initGPSUI
} from './gps-location.js';
import {
    initTileDB,
    cacheAreaTiles,
    clearTileCache,
    getCacheStats,
    createCachedTileLayer
} from './offline-tiles.js';

/**
 * Apply layer filters and update UI
 * @param {string} layerId - Layer ID
 */
function applyLayerFilters(layerId) {
    if (layerId === 'paths') {
        applyPathsFilters();
    } else if (layerId === 'lanes') {
        applyLanesFilters();
    } else if (layerId === 'collisions') {
        applyCollisionFilters();
    } else {
        applyCustomLayerFilters(layerId);
    }
    updateFilterPanel();
    updateStats();
}

/**
 * Toggle mobile menu
 */
function toggleMobileMenu() {
    const panel = document.getElementById('controlPanel');
    panel.classList.toggle('visible');
}

/**
 * Dataset URL mappings for quick load
 */
const DATASET_URLS = {
    'community-path': {
        url: 'ACTGOV_Community_Path_Assets_-1135529264064258073.geojson',
        type: 'paths',
        name: 'Community Path'
    },
    'pedestrian-crossings': {
        url: 'ACTGOV_Pedestrian_Crossing_Assets_-7254283901818788884.geojson',
        type: 'crossings',
        name: 'Pedestrian Crossings'
    },
    'onroad-cycle-lane': {
        url: 'ACTGOV_On_Road_Cycle_Lane_Assets_8201704897412695020.geojson',
        type: 'lanes',
        name: 'Onroad Cycle Lane'
    },
    'cyclist-collisions': {
        url: 'Cyclist_Crashes_20260120.csv',
        type: 'collisions',
        name: 'Cyclist Collisions',
        isCSV: true
    }
};

/**
 * Parse CSV text into an array of objects
 * @param {string} csvText - Raw CSV text
 * @returns {Array} Array of row objects
 */
function parseCSV(csvText) {
    const lines = csvText.trim().split('\n');
    if (lines.length < 2) return [];

    // Parse header row (remove quotes)
    const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const values = [];
        let current = '';
        let inQuotes = false;

        for (const char of lines[i]) {
            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                values.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        values.push(current.trim());

        if (values.length === headers.length) {
            const row = {};
            headers.forEach((header, idx) => {
                row[header] = values[idx];
            });
            rows.push(row);
        }
    }
    return rows;
}

/**
 * Convert hour from 12-hour format to hour range label
 * @param {string} timeStr - Time string like "09:45 AM"
 * @returns {string} Hour range like "9 AM - 10 AM"
 */
function getHourRange(timeStr) {
    if (!timeStr) return 'Unknown';
    const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (!match) return 'Unknown';

    let hour = parseInt(match[1]);
    const ampm = match[3].toUpperCase();

    // Convert to 24-hour for sorting, then back to 12-hour range
    if (ampm === 'PM' && hour !== 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;

    // Create hour range label
    const startHour = hour;
    const endHour = (hour + 1) % 24;

    const formatHour = (h) => {
        if (h === 0) return '12 AM';
        if (h === 12) return '12 PM';
        if (h < 12) return `${h} AM`;
        return `${h - 12} PM`;
    };

    return `${formatHour(startHour)} - ${formatHour(endHour)}`;
}

/**
 * Extract year from date string
 * @param {string} dateStr - Date string like "12 March 2024"
 * @returns {string} Year string
 */
function extractYear(dateStr) {
    if (!dateStr) return 'Unknown';
    const match = dateStr.match(/(\d{4})/);
    return match ? match[1] : 'Unknown';
}

/**
 * Convert collision CSV data to GeoJSON
 * @param {Array} rows - Parsed CSV rows
 * @returns {Object} GeoJSON FeatureCollection
 */
function collisionCSVToGeoJSON(rows) {
    const features = rows
        .filter(row => row.LATITUDE && row.LONGITUDE)
        .map(row => {
            const lat = parseFloat(row.LATITUDE);
            const lng = parseFloat(row.LONGITUDE);

            if (isNaN(lat) || isNaN(lng)) return null;

            // Add computed fields for filtering
            const properties = { ...row };
            properties.YEAR = extractYear(row.CRASH_DATE);
            properties.HOUR_RANGE = getHourRange(row.CRASH_TIME);

            return {
                type: 'Feature',
                geometry: {
                    type: 'Point',
                    coordinates: [lng, lat]
                },
                properties
            };
        })
        .filter(f => f !== null);

    return {
        type: 'FeatureCollection',
        features
    };
}

/**
 * Quick load a dataset from included GeoJSON or CSV files
 * @param {string} datasetId - Dataset identifier
 */
async function quickLoadDataset(datasetId) {
    const dataset = DATASET_URLS[datasetId];
    if (!dataset) {
        alert('Unknown dataset: ' + datasetId);
        return;
    }

    // Find and update button state
    const buttons = document.querySelectorAll('.quick-load-btn');
    let targetButton = null;
    buttons.forEach(btn => {
        if (btn.textContent.toLowerCase().includes(dataset.name.toLowerCase().split(' ')[0])) {
            targetButton = btn;
        }
    });

    if (targetButton) {
        targetButton.disabled = true;
        targetButton.textContent = 'Loading...';
    }

    let success = false;

    if (dataset.isCSV) {
        // Handle CSV file (collisions)
        success = await loadCollisionDataFromUrl(dataset.url, dataset.name);
    } else {
        // Handle GeoJSON file
        success = await loadCoreDatasetFromUrl(dataset.url, dataset.type, dataset.name);
    }

    if (targetButton) {
        targetButton.disabled = false;
        if (success) {
            targetButton.textContent = '✓ ' + dataset.name;
            targetButton.classList.add('loaded');
        } else {
            targetButton.textContent = dataset.name;
        }
    }
}

/**
 * Get severity color for collision marker
 * @param {string} severity - Severity level (Fatal, Injury, Property Damage Only)
 * @returns {string} Color hex code
 */
function getSeverityColor(severity) {
    switch (severity) {
        case 'Fatal':
            return '#dc3545'; // Red
        case 'Injury':
            return '#fd7e14'; // Orange
        case 'Property Damage Only':
        default:
            return '#ffc107'; // Yellow
    }
}

/**
 * Create collision marker icon (lightning bolt colored by severity)
 * @param {string} severity - Severity level for color coding
 * @returns {L.DivIcon} Leaflet div icon
 */
function createCollisionIcon(severity) {
    const color = getSeverityColor(severity);
    return L.divIcon({
        className: 'collision-marker',
        html: `<div class="collision-icon" style="color: ${color}; text-shadow: 0 0 3px rgba(0,0,0,0.5);">⚡</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -12]
    });
}

/**
 * Format collision popup content
 * @param {Object} properties - Feature properties
 * @returns {string} HTML content
 */
function formatCollisionPopup(properties) {
    const severityClass = properties.SEVERITY === 'Fatal' ? 'severity-fatal' :
                          properties.SEVERITY === 'Injury' ? 'severity-injury' : 'severity-property';

    // Build Google Maps URLs with coordinates
    const lat = properties.LATITUDE;
    const lng = properties.LONGITUDE;
    const googleMapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
    const streetViewUrl = `https://www.google.com/maps/@${lat},${lng},3a,75y,0h,90t/data=!3m4!1e1!3m2!1s!2e0`;

    let html = `<div class="collision-popup">`;
    html += `<div class="collision-severity ${severityClass}">${properties.SEVERITY || 'Unknown'}</div>`;
    html += `<div class="collision-type">${properties.CRASH_TYPE || 'Unknown type'}</div>`;
    html += `<div class="collision-details">`;
    html += `<div><strong>Date:</strong> ${properties.CRASH_DATE || 'Unknown'}</div>`;
    html += `<div><strong>Time:</strong> ${properties.CRASH_TIME || 'Unknown'}</div>`;
    html += `<div><strong>Location:</strong> ${properties.REPORTED_LOCATION || 'Unknown'}</div>`;
    html += `<div><strong>Cyclists involved:</strong> ${properties.CYCLISTS || 'Unknown'}</div>`;
    html += `<div><strong>Crash ID:</strong> ${properties.CRASH_ID || 'Unknown'}</div>`;
    html += `</div>`;
    html += `<div class="maps-buttons">`;
    html += `<a href="${googleMapsUrl}" target="_blank" rel="noopener noreferrer" class="google-maps-btn">📍 Maps</a>`;
    html += `<a href="${streetViewUrl}" target="_blank" rel="noopener noreferrer" class="street-view-btn">🚶 Street View</a>`;
    html += `</div>`;
    html += `</div>`;
    return html;
}

/**
 * Load collision data from CSV URL
 * @param {string} url - URL to the CSV file
 * @param {string} displayName - Display name for the layer
 * @returns {boolean} Success status
 */
async function loadCollisionDataFromUrl(url, displayName) {
    const map = state.getMap();
    const coreLayers = state.getCoreLayers();

    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to fetch: ${response.statusText}`);
        const csvText = await response.text();

        // Parse CSV and convert to GeoJSON
        const rows = parseCSV(csvText);
        const geojson = collisionCSVToGeoJSON(rows);

        if (geojson.features.length === 0) {
            throw new Error('No valid collision data found in CSV');
        }

        if (coreLayers.collisions.layer) {
            map.removeLayer(coreLayers.collisions.layer);
        }

        coreLayers.collisions.data = geojson;
        coreLayers.collisions.filteredData = geojson;
        coreLayers.collisions.filters = {};

        // Create layer with custom lightning bolt markers colored by severity
        coreLayers.collisions.layer = L.geoJSON(geojson, {
            pointToLayer: function(feature, latlng) {
                const severity = feature.properties.SEVERITY;
                return L.marker(latlng, { icon: createCollisionIcon(severity) });
            },
            onEachFeature: function(feature, layer) {
                layer.bindPopup(formatCollisionPopup(feature.properties));
            }
        }).addTo(map);

        // Add visibility toggle checkbox if not exists
        const toggleContainer = document.getElementById('feedbackLayerControls');
        if (!document.getElementById('toggleCollisions')) {
            const checkboxHtml = `
                <div class="layer-toggle" style="margin-top: 8px;">
                    <input type="checkbox" id="toggleCollisions" checked onchange="window.appCallbacks.toggleCollisionLayer()">
                    <label for="toggleCollisions">⚡ Cyclist Collisions</label>
                </div>`;
            toggleContainer.insertAdjacentHTML('beforeend', checkboxHtml);
            toggleContainer.style.display = 'block';
        } else {
            document.getElementById('toggleCollisions').checked = true;
        }

        // Show collision legend
        const collisionLegendHeader = document.getElementById('collisionLegendHeader');
        const collisionLegend = document.getElementById('collisionLegend');
        if (collisionLegendHeader) collisionLegendHeader.style.display = 'block';
        if (collisionLegend) collisionLegend.style.display = 'block';

        fitMapToAllLayers();
        updateStats();
        updateFilterPanel();

        return true;
    } catch (err) {
        console.error('Error loading collision data:', err);
        alert('Error loading collision data: ' + err.message);
        return false;
    }
}

/**
 * Toggle collision layer visibility
 */
function toggleCollisionLayer() {
    const map = state.getMap();
    const coreLayers = state.getCoreLayers();

    if (coreLayers.collisions.layer) {
        const checkbox = document.getElementById('toggleCollisions');
        if (checkbox && checkbox.checked) {
            map.addLayer(coreLayers.collisions.layer);
        } else {
            map.removeLayer(coreLayers.collisions.layer);
        }
    }
}

/**
 * Apply filters to collision layer and recreate it
 */
function applyCollisionFilters() {
    const map = state.getMap();
    const coreLayers = state.getCoreLayers();

    if (!coreLayers.collisions.data) return;

    if (coreLayers.collisions.layer) {
        map.removeLayer(coreLayers.collisions.layer);
    }

    // Apply filters
    const filteredData = applyFilters(coreLayers.collisions.data, coreLayers.collisions.filters);
    coreLayers.collisions.filteredData = filteredData;

    // Recreate layer with severity-colored markers
    coreLayers.collisions.layer = L.geoJSON(filteredData, {
        pointToLayer: function(feature, latlng) {
            const severity = feature.properties.SEVERITY;
            return L.marker(latlng, { icon: createCollisionIcon(severity) });
        },
        onEachFeature: function(feature, layer) {
            layer.bindPopup(formatCollisionPopup(feature.properties));
        }
    });

    const checkbox = document.getElementById('toggleCollisions');
    if (checkbox && checkbox.checked) {
        coreLayers.collisions.layer.addTo(map);
    }
}

/**
 * Use GPS location for feedback
 */
async function useGPSLocation() {
    const location = await useGPSForFeedback();
    if (location) {
        // Update feedback form with GPS location
        const feedbackState = state.getFeedbackState();
        feedbackState.latlng = L.latLng(location.lat, location.lng);

        // Update marker on map
        const map = state.getMap();
        if (feedbackState.marker) {
            map.removeLayer(feedbackState.marker);
        }

        feedbackState.marker = L.circleMarker([location.lat, location.lng], {
            radius: 10,
            fillColor: '#4285F4',
            color: '#fff',
            weight: 3,
            fillOpacity: 1
        }).addTo(map);

        // Update UI
        document.getElementById('feedbackLocation').style.display = 'block';
        document.getElementById('feedbackLocationText').textContent =
            `GPS Location (±${Math.round(location.accuracy)}m)`;
        document.getElementById('feedbackForm').style.display = 'block';

        // Center map on location
        map.setView([location.lat, location.lng], 17);
    }
}

/**
 * Cache tiles for current map area
 */
async function cacheCurrentArea() {
    const map = state.getMap();
    if (!map) return;

    const bounds = map.getBounds();
    const currentZoom = map.getZoom();
    const minZoom = Math.max(10, currentZoom - 2);
    const maxZoom = Math.min(17, currentZoom + 2);

    // Show loading
    const overlay = document.getElementById('loadingOverlay');
    const loadingText = document.getElementById('loadingText');
    overlay.classList.add('visible');
    loadingText.textContent = 'Caching tiles...';

    try {
        const result = await cacheAreaTiles(bounds, minZoom, maxZoom, 'streets', (progress) => {
            loadingText.textContent = `Caching tiles... ${progress.percent}%`;
        });

        // Update cache stats display
        const stats = getCacheStats();
        document.getElementById('cachedTileCount').textContent = stats.tileCount;

        alert(`Cached ${result.completed - result.failed} tiles successfully!`);
    } catch (error) {
        alert('Error caching tiles: ' + error.message);
    } finally {
        overlay.classList.remove('visible');
    }
}

/**
 * Clear tile cache
 */
async function clearTileCacheHandler() {
    if (confirm('Clear all cached map tiles? You will need to re-download them for offline use.')) {
        await clearTileCache();
        document.getElementById('cachedTileCount').textContent = '0';
        alert('Tile cache cleared');
    }
}

/**
 * Initialize the application
 */
async function init() {
    // Initialize the map
    const map = initMap();

    // Initialize tile database
    try {
        await initTileDB();
        const stats = getCacheStats();
        document.getElementById('cachedTileCount').textContent = stats.tileCount;
    } catch (error) {
        console.warn('Could not initialize tile cache:', error);
    }

    // Set up cross-module callbacks for layers
    setLayerCallbacks({
        updateStats: updateStats,
        updateFilterPanel: updateFilterPanel,
        attachFeedbackClickHandler: attachFeedbackClickHandler,
        getLayerStyle: getLayerStyle,
        applyFilters: applyFilters
    });

    // Set up cross-module callbacks for filters
    setFilterCallbacks({
        applyLayerFilters: applyLayerFilters,
        updateFeedbackLayer: updateFeedbackLayer
    });

    // Set up cross-module callbacks for feedback
    setFeedbackCallbacks({
        setMode: setMode,
        updateSelectionStatus: updateSelectionStatus
    });

    // Set up cross-module callbacks for styles
    setStyleCallbacks({
        applyPathsFilters: applyPathsFilters,
        applyLanesFilters: applyLanesFilters,
        applyCustomLayerFilters: applyCustomLayerFilters
    });

    // Set up selection events
    setupSelectionEvents(map);

    // Set up feedback map click handler
    setupFeedbackMapClickHandler(map);

    // Initialize feedback form validation
    initFeedbackValidation();

    // Initialize GPS UI
    if (isGeolocationSupported()) {
        initGPSUI();
    }

    // Expose callbacks to global scope for inline event handlers
    window.appCallbacks = {
        // Map
        setBasemap,
        togglePanel,
        toggleFilterPanel,
        toggleStylePanel: () => toggleStylePanel(updateStylePanel),
        zoomToLayer,
        fitMapToAllLayers,

        // Mobile
        toggleMobileMenu,

        // Layers
        loadCoreDataset,
        quickLoadDataset,
        addCustomLayer,
        toggleCoreLayer,
        toggleCustomLayer,
        removeCustomLayer,
        toggleCollisionLayer,
        applyPreset,

        // Filters
        setColorByField,
        setFilterValueColor,
        updateCategoricalFilter,
        updateNumericFilter,
        updateTimeRangeFilter,
        selectAllValues,
        selectNoneValues,
        clearFilters,
        toggleFeedbackFilterValue,
        selectAllFeedbackFilter,
        selectNoneFeedbackFilter,
        clearFeedbackFilters,

        // Feedback
        closeFeedbackPanel,
        resetFeedbackForm,
        setFeedbackRating,
        downloadFeedback,
        loadFeedbackFiles,
        toggleFeedbackLayer,
        handleImageSelect,

        // GPS
        centerOnLocation,
        useGPSLocation,

        // Offline tiles
        cacheCurrentArea,
        clearTileCache: clearTileCacheHandler,

        // Analysis/Selection
        setMode,
        clearSelection,
        closeAnalysisPanel,
        zoomToSelection,
        exportSelectedToCSV,
        copyAnalysisToClipboard,

        // Styles
        updateLayerStyle,
        applyAllStyles,
        resetAllStyles,
        applyStylePreset
    };

    console.log('Canberra Cycling Infrastructure Map initialized with all features');
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
