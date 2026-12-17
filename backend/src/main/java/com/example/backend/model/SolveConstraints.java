package com.example.backend.model;

import java.util.Map;

/** Optional objective weights and per-guest preferred zone tags. */
public record SolveConstraints(
        int mustSitWithWeight,
        int zonePreferenceWeight,
        Map<String, String> zoneTagPreferences
) {
    public static SolveConstraints defaults() {
        return new SolveConstraints(10, 3, Map.of());
    }
}
