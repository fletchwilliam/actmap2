/**
 * Filter panel and filter logic
 * @module filters
 */

import * as state from './state.js';
import { COLOR_PALETTE, FEEDBACK_CATEGORIES } from './config.js';
import { getAvailableFilterFields, getUniqueValues, formatFieldName } from './utils.js';

// Callbacks for cross-module communication
let applyLayerFiltersCallback = null;
let updateFeedbackLayerCallback = null;

// Debounce timer for time range slider
let timeRangeDebounceTimer = null;
const TIME_RANGE_DEBOUNCE_MS = 150;

/**
 * Set callback functions for cross-module communication
 */
export function setFilterCallbacks(callbacks) {
    if (callbacks.applyLayerFilters) applyLayerFiltersCallback = callbacks.applyLayerFilters;
    if (callbacks.updateFeedbackLayer) updateFeedbackLayerCallback = callbacks.updateFeedbackLayer;
}

/**
 * Apply filters to GeoJSON data
 * @param {Object} data - GeoJSON data
 * @param {Object} filters - Filter configuration
 * @returns {Object} Filtered GeoJSON data
 */
/**
 * Parse hour range string to get hour number
 * @param {string} hourRangeStr - Hour range like "9 AM - 10 AM"
 * @returns {number} Starting hour (0-23)
 */
function parseHourFromRange(hourRangeStr) {
    if (!hourRangeStr) return -1;
    const match = hourRangeStr.match(/^(\d{1,2})\s*(AM|PM)/i);
    if (!match) return -1;
    let hour = parseInt(match[1]);
    const ampm = match[2].toUpperCase();
    if (ampm === 'PM' && hour !== 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    return hour;
}

export function applyFilters(data, filters) {
    if (!data || !data.features) return data;
    if (Object.keys(filters).length === 0) return data;

    const filteredFeatures = data.features.filter(feature => {
        for (const [field, filterConfig] of Object.entries(filters)) {
            const value = feature.properties[field];

            if (filterConfig.type === 'categorical') {
                if (filterConfig.values.length > 0 && !filterConfig.values.includes(value)) {
                    return false;
                }
            } else if (filterConfig.type === 'numeric') {
                if (typeof value === 'number') {
                    if (filterConfig.min !== undefined && value < filterConfig.min) return false;
                    if (filterConfig.max !== undefined && value > filterConfig.max) return false;
                }
            } else if (filterConfig.type === 'timeRange') {
                // Handle time range filtering for HOUR_RANGE field
                const hour = parseHourFromRange(value);
                if (hour === -1) return true; // Can't parse, include it
                if (hour < filterConfig.hourMin || hour > filterConfig.hourMax) {
                    return false;
                }
            }
        }
        return true;
    });

    return { ...data, features: filteredFeatures };
}

/**
 * Apply feedback filters
 * @param {Array} features - Feedback features
 * @returns {Array} Filtered features
 */
export function applyFeedbackFilters(features) {
    const feedbackFilters = state.getFeedbackFilters();

    if (!feedbackFilters.rating.length && !feedbackFilters.category.length) {
        return features;
    }

    return features.filter(f => {
        const props = f.properties;

        if (feedbackFilters.rating.length > 0 && !feedbackFilters.rating.includes(props.rating)) {
            return false;
        }

        if (feedbackFilters.category.length > 0 && !feedbackFilters.category.includes(props.category)) {
            return false;
        }

        return true;
    });
}

/**
 * Update the filter panel UI
 */
export function updateFilterPanel() {
    const container = document.getElementById('filterContent');
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();
    const feedbackData = state.getFeedbackData();
    let html = '';

    // Core layers filters
    if (coreLayers.paths.data) {
        html += buildFilterSection('paths', 'Community Paths', coreLayers.paths.data.features, coreLayers.paths.filters);
    }

    if (coreLayers.lanes.data) {
        html += buildFilterSection('lanes', 'Cycle Lanes', coreLayers.lanes.data.features, coreLayers.lanes.filters);
    }

    if (coreLayers.collisions && coreLayers.collisions.data) {
        html += buildFilterSection('collisions', '⚡ Cyclist Collisions', coreLayers.collisions.data.features, coreLayers.collisions.filters);
    }

    // Feedback layer filters
    if (feedbackData.features.length > 0) {
        html += buildFeedbackFilterSection();
    }

    // Custom layers filters
    for (const [layerId, info] of Object.entries(customLayers)) {
        if (layerId === 'feedback') continue;
        if (info.data && info.data.features) {
            html += buildFilterSection(layerId, info.name, info.data.features, info.filters || {});
        }
    }

    if (!html) {
        html = '<p class="no-data-msg">Load datasets to enable filtering</p>';
    }

    container.innerHTML = html;
}

/**
 * Build the feedback filter section HTML
 * @returns {string} HTML content
 */
function buildFeedbackFilterSection() {
    const feedbackData = state.getFeedbackData();
    const feedbackFilters = state.getFeedbackFilters();
    const filteredCount = applyFeedbackFilters(feedbackData.features).length;
    const totalCount = feedbackData.features.length;

    const ratings = [...new Set(feedbackData.features.map(f => f.properties.rating))];
    const categories = [...new Set(feedbackData.features.map(f => f.properties.category))];

    let html = `<div class="filter-section">
        <h4>
            Feedback
            <button class="btn btn-sm btn-secondary" onclick="window.appCallbacks.clearFeedbackFilters()">Clear</button>
        </h4>
        <div class="filter-count">Showing ${filteredCount} of ${totalCount} feedback points</div>`;

    // Rating filter
    html += `
        <div class="filter-group">
            <label>Rating</label>
            <div class="select-all-row">
                <button onclick="window.appCallbacks.selectAllFeedbackFilter('rating')">All</button>
                <button onclick="window.appCallbacks.selectNoneFeedbackFilter('rating')">None</button>
            </div>
            <div class="checkbox-group">`;

    const ratingLabels = { 'good': '👍 Good', 'bad': '👎 Bad' };
    for (const rating of ['good', 'bad']) {
        if (!ratings.includes(rating)) continue;
        const checked = feedbackFilters.rating.length === 0 || feedbackFilters.rating.includes(rating) ? 'checked' : '';
        html += `
            <div class="checkbox-item">
                <input type="checkbox" id="fb-rating-${rating}" ${checked}
                    onchange="window.appCallbacks.toggleFeedbackFilterValue('rating', '${rating}', this.checked)">
                <label for="fb-rating-${rating}">${ratingLabels[rating]}</label>
            </div>`;
    }
    html += `</div></div>`;

    // Category filter
    html += `
        <div class="filter-group">
            <label>Category</label>
            <div class="select-all-row">
                <button onclick="window.appCallbacks.selectAllFeedbackFilter('category')">All</button>
                <button onclick="window.appCallbacks.selectNoneFeedbackFilter('category')">None</button>
            </div>
            <div class="checkbox-group">`;

    for (const cat of ['surface', 'safety', 'lighting', 'other']) {
        if (!categories.includes(cat)) continue;
        const checked = feedbackFilters.category.length === 0 || feedbackFilters.category.includes(cat) ? 'checked' : '';
        html += `
            <div class="checkbox-item">
                <input type="checkbox" id="fb-cat-${cat}" ${checked}
                    onchange="window.appCallbacks.toggleFeedbackFilterValue('category', '${cat}', this.checked)">
                <label for="fb-cat-${cat}">${FEEDBACK_CATEGORIES[cat] || cat}</label>
            </div>`;
    }
    html += `</div></div>`;

    html += '</div>';
    return html;
}

/**
 * Format hour number to display string
 * @param {number} hour - Hour (0-23)
 * @returns {string} Formatted time string
 */
function formatHourDisplay(hour) {
    if (hour === 0) return '12 AM';
    if (hour === 12) return '12 PM';
    if (hour < 12) return `${hour} AM`;
    return `${hour - 12} PM`;
}

/**
 * Build a time range slider for hour filtering
 * @param {string} layerId - Layer ID
 * @param {number} minHour - Current minimum hour
 * @param {number} maxHour - Current maximum hour
 * @returns {string} HTML content
 */
function buildTimeRangeSlider(layerId, minHour, maxHour) {
    return `
        <div class="filter-group">
            <label>Time of Day</label>
            <div class="time-range-slider">
                <div class="time-range-display">
                    <span id="timeRangeLabel-${layerId}">${formatHourDisplay(minHour)} - ${formatHourDisplay(maxHour)}</span>
                </div>
                <div class="dual-slider-container">
                    <input type="range" min="0" max="23" value="${minHour}"
                        class="dual-slider slider-min" id="timeMin-${layerId}"
                        oninput="window.appCallbacks.updateTimeRangeFilter('${layerId}', 'min', this.value)">
                    <input type="range" min="0" max="23" value="${maxHour}"
                        class="dual-slider slider-max" id="timeMax-${layerId}"
                        oninput="window.appCallbacks.updateTimeRangeFilter('${layerId}', 'max', this.value)">
                </div>
                <div class="time-range-labels">
                    <span>12 AM</span>
                    <span>12 PM</span>
                    <span>11 PM</span>
                </div>
            </div>
        </div>`;
}

/**
 * Build a filter section for a layer
 * @param {string} layerId - Layer ID
 * @param {string} layerName - Layer display name
 * @param {Array} features - Layer features
 * @param {Object} currentFilters - Current filter configuration
 * @returns {string} HTML content
 */
function buildFilterSection(layerId, layerName, features, currentFilters) {
    const { categorical, numeric } = getAvailableFilterFields(features);
    const filterColors = state.getFilterColors();

    if (categorical.length === 0 && numeric.length === 0) {
        return '';
    }

    const filteredCount = applyFilters({ features }, currentFilters).features.length;
    const totalCount = features.length;

    let html = `<div class="filter-section">
        <h4>
            ${layerName}
            <button class="btn btn-sm btn-secondary" onclick="window.appCallbacks.clearFilters('${layerId}')">Clear</button>
        </h4>
        <div class="filter-count">Showing ${filteredCount} of ${totalCount} features</div>`;

    // Categorical filters
    for (const { field, values } of categorical) {
        const selectedValues = currentFilters[field]?.values || values;
        const colorConfig = filterColors[layerId] || { enabled: false, field: null, colors: {} };
        const isColorField = colorConfig.enabled && colorConfig.field === field;

        // Initialize colors for this field
        state.initFilterColors(layerId, field, values);
        const fieldColors = filterColors[layerId]?.colors[field] || {};

        // Special handling for HOUR_RANGE - use time slider
        if (field === 'HOUR_RANGE') {
            const currentMin = currentFilters[field]?.hourMin ?? 0;
            const currentMax = currentFilters[field]?.hourMax ?? 23;
            html += buildTimeRangeSlider(layerId, currentMin, currentMax);
            continue;
        }

        html += `
            <div class="filter-group">
                <label>${formatFieldName(field)}</label>
                <div class="select-all-row">
                    <button onclick="window.appCallbacks.selectAllValues('${layerId}', '${field}')">All</button>
                    <button onclick="window.appCallbacks.selectNoneValues('${layerId}', '${field}')">None</button>
                </div>
                <div class="checkbox-group" id="filter-${layerId}-${field}">`;

        for (const val of values) {
            const checked = selectedValues.includes(val) ? 'checked' : '';
            const escapedVal = String(val).replace(/'/g, "\\'");
            html += `
                <div class="checkbox-item">
                    <input type="checkbox" id="cb-${layerId}-${field}-${val}" ${checked}
                        onchange="window.appCallbacks.updateCategoricalFilter('${layerId}', '${field}', '${escapedVal}', this.checked)">
                    <label for="cb-${layerId}-${field}-${val}">${val}</label>
                </div>`;
        }

        html += `</div></div>`;
    }

    // Numeric filters
    for (const { field, min, max } of numeric) {
        const currentMin = currentFilters[field]?.min ?? min;
        const currentMax = currentFilters[field]?.max ?? max;
        html += `
            <div class="filter-group">
                <label>${formatFieldName(field)} (${min.toFixed(1)} - ${max.toFixed(1)})</label>
                <div class="filter-row">
                    <input type="number" placeholder="Min" value="${currentMin}" step="0.1"
                        onchange="window.appCallbacks.updateNumericFilter('${layerId}', '${field}', 'min', this.value)">
                    <span>to</span>
                    <input type="number" placeholder="Max" value="${currentMax}" step="0.1"
                        onchange="window.appCallbacks.updateNumericFilter('${layerId}', '${field}', 'max', this.value)">
                </div>
            </div>`;
    }

    html += '</div>';
    return html;
}

/**
 * Toggle a feedback filter value
 * @param {string} filterType - 'rating' or 'category'
 * @param {string} value - Filter value
 * @param {boolean} isChecked - Whether checked
 */
export function toggleFeedbackFilterValue(filterType, value, isChecked) {
    const feedbackFilters = state.getFeedbackFilters();
    const allValues = filterType === 'rating' ? ['good', 'bad'] : ['surface', 'safety', 'lighting', 'other'];

    // If filters are empty, initialize with all values
    if (feedbackFilters[filterType].length === 0) {
        feedbackFilters[filterType] = [...allValues];
    }

    if (isChecked) {
        if (!feedbackFilters[filterType].includes(value)) {
            feedbackFilters[filterType].push(value);
        }
    } else {
        const idx = feedbackFilters[filterType].indexOf(value);
        if (idx > -1) {
            feedbackFilters[filterType].splice(idx, 1);
        }
    }

    // If all values selected, clear the filter
    if (feedbackFilters[filterType].length === allValues.length) {
        feedbackFilters[filterType] = [];
    }

    if (updateFeedbackLayerCallback) updateFeedbackLayerCallback();
}

/**
 * Select all feedback filter values
 * @param {string} filterType - 'rating' or 'category'
 */
export function selectAllFeedbackFilter(filterType) {
    const feedbackFilters = state.getFeedbackFilters();
    feedbackFilters[filterType] = [];
    if (updateFeedbackLayerCallback) updateFeedbackLayerCallback();
    updateFilterPanel();
}

/**
 * Select none feedback filter values
 * @param {string} filterType - 'rating' or 'category'
 */
export function selectNoneFeedbackFilter(filterType) {
    const feedbackFilters = state.getFeedbackFilters();
    feedbackFilters[filterType] = ['__none__'];
    if (updateFeedbackLayerCallback) updateFeedbackLayerCallback();
    updateFilterPanel();
}

/**
 * Clear all feedback filters
 */
export function clearFeedbackFilters() {
    state.resetFeedbackFilters();
    if (updateFeedbackLayerCallback) updateFeedbackLayerCallback();
    updateFilterPanel();
}

/**
 * Set color-by-field mode for a layer
 * @param {string} layerId - Layer ID
 * @param {string} field - Field name
 * @param {boolean} enabled - Whether enabled
 */
export function setColorByField(layerId, field, enabled) {
    const filterColors = state.getFilterColors();

    if (!filterColors[layerId]) {
        filterColors[layerId] = { enabled: false, field: null, colors: {} };
    }

    if (enabled) {
        filterColors[layerId].enabled = true;
        filterColors[layerId].field = field;
    } else {
        filterColors[layerId].enabled = false;
        filterColors[layerId].field = null;
    }

    // Uncheck other color-by checkboxes
    document.querySelectorAll(`input[id^="color-by-${layerId}-"]`).forEach(cb => {
        if (cb.id !== `color-by-${layerId}-${field}`) {
            cb.checked = false;
        }
    });

    if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
}

/**
 * Set color for a specific filter value
 * @param {string} layerId - Layer ID
 * @param {string} field - Field name
 * @param {string} value - Field value
 * @param {string} color - Color hex code
 */
export function setFilterValueColor(layerId, field, value, color) {
    const filterColors = state.getFilterColors();

    if (!filterColors[layerId]) {
        filterColors[layerId] = { enabled: false, field: null, colors: {} };
    }
    if (!filterColors[layerId].colors[field]) {
        filterColors[layerId].colors[field] = {};
    }

    filterColors[layerId].colors[field][value] = color;

    if (filterColors[layerId].enabled && filterColors[layerId].field === field) {
        if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
    }
}

/**
 * Get feature color based on filter settings
 * @param {string} layerId - Layer ID
 * @param {Object} feature - GeoJSON feature
 * @returns {string|null} Color or null
 */
export function getFeatureColorByFilter(layerId, feature) {
    const filterColors = state.getFilterColors();
    const colorConfig = filterColors[layerId];

    if (!colorConfig || !colorConfig.enabled || !colorConfig.field) {
        return null;
    }

    const fieldValue = feature.properties[colorConfig.field];
    if (fieldValue && colorConfig.colors[colorConfig.field]) {
        return colorConfig.colors[colorConfig.field][fieldValue] || null;
    }
    return null;
}

/**
 * Update a categorical filter
 * @param {string} layerId - Layer ID
 * @param {string} field - Field name
 * @param {string} value - Filter value
 * @param {boolean} isChecked - Whether checked
 */
export function updateCategoricalFilter(layerId, field, value, isChecked) {
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();

    let layerInfo;
    if (layerId === 'paths' || layerId === 'lanes' || layerId === 'collisions') {
        layerInfo = coreLayers[layerId];
    } else {
        layerInfo = customLayers[layerId];
    }

    if (!layerInfo) return;

    if (!layerInfo.filters) layerInfo.filters = {};
    if (!layerInfo.filters[field]) {
        const allValues = getUniqueValues(layerInfo.data.features, field);
        layerInfo.filters[field] = { type: 'categorical', values: [...allValues] };
    }

    const filterValues = layerInfo.filters[field].values;
    if (isChecked && !filterValues.includes(value)) {
        filterValues.push(value);
    } else if (!isChecked) {
        const idx = filterValues.indexOf(value);
        if (idx > -1) filterValues.splice(idx, 1);
    }

    if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
}

/**
 * Update a numeric filter
 * @param {string} layerId - Layer ID
 * @param {string} field - Field name
 * @param {string} bound - 'min' or 'max'
 * @param {string} value - Filter value
 */
export function updateNumericFilter(layerId, field, bound, value) {
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();

    let layerInfo;
    if (layerId === 'paths' || layerId === 'lanes' || layerId === 'collisions') {
        layerInfo = coreLayers[layerId];
    } else {
        layerInfo = customLayers[layerId];
    }

    if (!layerInfo) return;

    if (!layerInfo.filters) layerInfo.filters = {};
    if (!layerInfo.filters[field]) {
        layerInfo.filters[field] = { type: 'numeric' };
    }

    layerInfo.filters[field][bound] = parseFloat(value);
    if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
}

/**
 * Select all values for a filter
 * @param {string} layerId - Layer ID
 * @param {string} field - Field name
 */
export function selectAllValues(layerId, field) {
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();

    let layerInfo;
    if (layerId === 'paths' || layerId === 'lanes' || layerId === 'collisions') {
        layerInfo = coreLayers[layerId];
    } else {
        layerInfo = customLayers[layerId];
    }

    if (!layerInfo || !layerInfo.data) return;

    const allValues = getUniqueValues(layerInfo.data.features, field);
    if (!layerInfo.filters) layerInfo.filters = {};
    layerInfo.filters[field] = { type: 'categorical', values: [...allValues] };

    if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
    updateFilterPanel();
}

/**
 * Select no values for a filter
 * @param {string} layerId - Layer ID
 * @param {string} field - Field name
 */
export function selectNoneValues(layerId, field) {
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();

    let layerInfo;
    if (layerId === 'paths' || layerId === 'lanes' || layerId === 'collisions') {
        layerInfo = coreLayers[layerId];
    } else {
        layerInfo = customLayers[layerId];
    }

    if (!layerInfo) return;

    if (!layerInfo.filters) layerInfo.filters = {};
    layerInfo.filters[field] = { type: 'categorical', values: [] };

    if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
    updateFilterPanel();
}

/**
 * Clear all filters for a layer
 * @param {string} layerId - Layer ID
 */
/**
 * Update time range filter
 * @param {string} layerId - Layer ID
 * @param {string} bound - 'min' or 'max'
 * @param {string} value - Hour value (0-23)
 */
export function updateTimeRangeFilter(layerId, bound, value) {
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();

    let layerInfo;
    if (layerId === 'paths' || layerId === 'lanes' || layerId === 'collisions') {
        layerInfo = coreLayers[layerId];
    } else {
        layerInfo = customLayers[layerId];
    }

    if (!layerInfo) return;

    if (!layerInfo.filters) layerInfo.filters = {};
    if (!layerInfo.filters['HOUR_RANGE']) {
        layerInfo.filters['HOUR_RANGE'] = { type: 'timeRange', hourMin: 0, hourMax: 23 };
    }

    const hour = parseInt(value);
    const otherSlider = bound === 'min' ? 'timeMax' : 'timeMin';
    const otherValue = parseInt(document.getElementById(`${otherSlider}-${layerId}`)?.value || (bound === 'min' ? 23 : 0));

    // Ensure min doesn't exceed max and vice versa
    if (bound === 'min') {
        layerInfo.filters['HOUR_RANGE'].hourMin = Math.min(hour, otherValue);
        layerInfo.filters['HOUR_RANGE'].hourMax = Math.max(hour, otherValue);
    } else {
        layerInfo.filters['HOUR_RANGE'].hourMin = Math.min(hour, otherValue);
        layerInfo.filters['HOUR_RANGE'].hourMax = Math.max(hour, otherValue);
    }

    // Update label immediately for visual feedback
    const label = document.getElementById(`timeRangeLabel-${layerId}`);
    if (label) {
        const minH = layerInfo.filters['HOUR_RANGE'].hourMin;
        const maxH = layerInfo.filters['HOUR_RANGE'].hourMax;
        label.textContent = `${formatHourDisplay(minH)} - ${formatHourDisplay(maxH)}`;
    }

    // Debounce the actual filter application for smooth slider experience
    if (timeRangeDebounceTimer) {
        clearTimeout(timeRangeDebounceTimer);
    }
    timeRangeDebounceTimer = setTimeout(() => {
        if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
    }, TIME_RANGE_DEBOUNCE_MS);
}

export function clearFilters(layerId) {
    const coreLayers = state.getCoreLayers();
    const customLayers = state.getCustomLayers();

    let layerInfo;
    if (layerId === 'paths' || layerId === 'lanes' || layerId === 'collisions') {
        layerInfo = coreLayers[layerId];
    } else {
        layerInfo = customLayers[layerId];
    }

    if (!layerInfo) return;

    layerInfo.filters = {};
    if (applyLayerFiltersCallback) applyLayerFiltersCallback(layerId);
    updateFilterPanel();
}
