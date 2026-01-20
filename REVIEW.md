# ACT Cycling Infrastructure Map - Review

**Date:** 2026-01-20
**Reviewer:** Claude (Opus 4.5)

---

## Overview

This is an interactive web application for collecting cycling infrastructure feedback in the Australian Capital Territory (Canberra). Built with Leaflet.js, it allows users to view cycling infrastructure, provide feedback on paths and lanes, analyze collision data, and share community insights.

**Total Frontend Code:** ~5,880 lines of JavaScript
**Data Files:** 4 files (~12 MB total)

---

## Strengths

### 1. Architecture & Code Quality
- Clean ES6 module separation with clear responsibilities
- Centralized state management avoids prop-drilling
- Callback-based inter-module communication reduces coupling
- Configuration externalized to `config.js` for easy maintenance

### 2. User Experience
- Mobile-responsive with thumb-zone navigation buttons
- Debounced time slider for smooth interaction
- Nearest-point-on-path algorithm for accurate Google Maps/Street View links
- Multiple basemap options including light theme default

### 3. Data Visualization
- Severity-coded collision markers (red/orange/yellow)
- Color-coded paths by asset type
- Dynamic filter panel that adapts to loaded data
- Heatmap visualization for feedback density

### 4. Offline Capability
- IndexedDB tile caching for offline use
- LocalStorage persistence for votes and feedback
- Client-side image compression reduces bandwidth

### 5. Integration
- Google Maps and Street View buttons on all popups
- GPS integration for mobile users
- CSV import (collisions) and export (selection analysis)

---

## Weaknesses

### 1. Performance Concerns
- Large GeoJSON files (7.5MB paths, 2.6MB lanes) loaded entirely into memory
- No clustering for collision markers - could lag with thousands of points
- Popup content regenerated on every click for line features

### 2. Data Consistency
- Collision CSV has hardcoded column names - brittle if format changes
- No validation on GeoJSON structure before processing
- Mixed coordinate systems not handled

### 3. UX Gaps
- No loading indicators during dataset fetches
- Filter panel can become overwhelming with many fields
- No "undo" for accidental filter clears
- Street View may show "no imagery available" in some locations

### 4. Code Duplication
- `bindPopup` logic repeated across multiple functions in `layers.js`
- Similar popup formatting in `formatPopupContent` and `formatCollisionPopup`

### 5. Testing & Error Handling
- No unit tests visible in repository
- Error handling relies mainly on `alert()` - not user-friendly
- No graceful degradation if APIs fail

---

## Possible Improvements

### Short-term (Quick Wins)

| Improvement | Effort | Impact |
|-------------|--------|--------|
| Add loading spinner during data fetches | Low | High |
| Consolidate popup formatting into single function | Low | Medium |
| Add "No Street View available" fallback message | Low | Medium |
| Validate GeoJSON structure on load | Medium | High |
| Add marker clustering for collisions | Medium | High |

### Medium-term (Enhancements)

| Improvement | Effort | Impact |
|-------------|--------|--------|
| Lazy-load GeoJSON by viewport bounds | High | High |
| Add URL state (shareable filtered views) | Medium | High |
| Implement proper toast notifications instead of alerts | Medium | Medium |
| Add keyboard shortcuts (Esc to close panels, etc.) | Low | Medium |
| Persist filter state in localStorage | Low | Medium |

### Long-term (Infrastructure)

| Improvement | Effort | Impact |
|-------------|--------|--------|
| Add unit/integration test suite | High | High |
| Implement service worker for full PWA | High | High |
| Add TypeScript for better maintainability | High | Medium |
| Create admin dashboard for feedback moderation | High | Medium |

---

## Future Feature Ideas

### 1. Safety Analysis
- **Collision Hotspot Detection**: Automatically identify clusters of collisions and highlight dangerous intersections
- **Risk Scoring**: Calculate risk scores for paths based on collision proximity, lighting, surface quality
- **Time-based Patterns**: Visualize collision trends by time of day, day of week, season

### 2. Route Planning
- **Safe Route Finder**: A-to-B routing that avoids high-collision areas
- **Route Comparison**: Compare routes by distance, safety score, surface quality
- **Elevation Profile**: Show inclines for route planning

### 3. Community Engagement
- **Photo Gallery**: View all community-submitted photos for a path segment
- **Issue Tracking**: Report potholes, overgrown vegetation, broken lights with status tracking
- **Discussion Threads**: Allow comments on feedback entries

### 4. Data Integration
- **Live Traffic Layer**: Show current traffic conditions affecting cyclists
- **Weather Overlay**: Display weather alerts relevant to cycling
- **Public Transport Integration**: Show bike parking near bus/tram stops
- **Strava Heatmap Import**: Overlay popular cycling routes

### 5. Accessibility
- **Accessibility Rating**: Rate paths for wheelchair/mobility device compatibility
- **Surface Condition Tracking**: Crowdsource surface quality updates
- **Lighting Assessment**: Rate paths by lighting quality for night riding

### 6. Gamification
- **Contribution Badges**: Reward users for feedback submissions
- **Leaderboard**: Show top contributors by suburb
- **Community Challenges**: "Survey all paths in your suburb this month"

### 7. Analytics Dashboard
- **Infrastructure Coverage Map**: Show areas lacking cycling infrastructure
- **Trend Analysis**: Track how infrastructure quality changes over time
- **Comparison Tool**: Compare suburbs by cycling infrastructure metrics

### 8. Export & Reporting
- **PDF Report Generation**: Generate reports for council submissions
- **KML/GPX Export**: Export routes for GPS devices
- **API Access**: Allow third-party apps to access feedback data

---

## Priority Recommendations

If prioritizing next steps:

1. **Add marker clustering** - Immediate performance win for collision layer
2. **Loading indicators** - Basic UX improvement
3. **Collision hotspot detection** - High-value feature that leverages existing data
4. **URL state sharing** - Allows users to share specific views
5. **Safe route finder** - Differentiating feature that combines all data sources

---

## Module Summary

| Module | Lines | Purpose |
|--------|-------|---------|
| app.js | 713 | Main entry point; initialization, CSV parsing, dataset loading |
| config.js | 171 | Centralized configuration |
| state.js | 283 | State management |
| map-core.js | 135 | Map initialization, basemap switching |
| layers.js | 638 | Layer creation, styling, data loading |
| filters.js | 683 | Filter panel UI, filtering logic |
| feedback.js | 674 | Feedback collection, image upload |
| analysis.js | 443 | Selection tool, area statistics |
| styles.js | 296 | Layer styling UI, presets |
| gps-location.js | 339 | GPS integration |
| offline-tiles.js | 399 | IndexedDB tile caching |
| community.js | 533 | Voting system, heatmap |
| image-utils.js | 222 | Image compression |
| utils.js | 351 | Shared utilities |

---

## Data Files

| File | Size | Format | Content |
|------|------|--------|---------|
| Community Path Assets | 7.5 MB | GeoJSON | Cycling paths with asset types, surfaces |
| On Road Cycle Lane Assets | 2.6 MB | GeoJSON | On-road cycle lanes |
| Pedestrian Crossing Assets | 1.8 MB | GeoJSON | Crossing locations |
| Cyclist Crashes | 379 KB | CSV | Collision data with severity, date, time |
