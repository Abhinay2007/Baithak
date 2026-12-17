package com.example.backend.model;

import java.util.List;

public record Guest(
        String id,
        String name,
        String household,
        boolean wheelchairAccess,
        List<String> mustSitWith,
        List<String> avoid,
        String avoidZone
) {
    /** Keeps existing callers and older JSON guest records compatible. */
    public Guest(String id, String name, String household, boolean wheelchairAccess,
                 List<String> mustSitWith, List<String> avoid) {
        this(id, name, household, wheelchairAccess, mustSitWith, avoid, null);
    }
}
