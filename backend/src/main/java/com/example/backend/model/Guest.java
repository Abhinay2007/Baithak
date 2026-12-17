package com.example.backend.model;

import java.util.List;

public record Guest(
        String id,
        String name,
        String household,
        boolean wheelchairAccess,
        List<String> mustSitWith,
        List<String> avoid
) {}
