package com.example.backend.model;

import jakarta.validation.constraints.NotBlank;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public record Guest(
        @NotBlank String id,
        @NotBlank String name,
        String household,
        boolean wheelchairAccess,
        List<@NotBlank String> mustSitWith,
        List<@NotBlank String> avoid,
        String avoidZone
) {
    public Guest {
        mustSitWith = immutableCopy(mustSitWith);
        avoid = immutableCopy(avoid);
    }

    /** Keeps existing callers and older JSON guest records compatible. */
    public Guest(String id, String name, String household, boolean wheelchairAccess,
                 List<String> mustSitWith, List<String> avoid) {
        this(id, name, household, wheelchairAccess, mustSitWith, avoid, null);
    }

    private static <T> List<T> immutableCopy(List<T> values) {
        return values == null || values.isEmpty()
                ? List.of()
                : Collections.unmodifiableList(new ArrayList<>(values));
    }
}
