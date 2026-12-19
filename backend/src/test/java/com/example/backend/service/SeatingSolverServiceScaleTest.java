package com.example.backend.service;

import com.example.backend.model.Assignment;
import com.example.backend.model.Guest;
import com.example.backend.model.ResolveRequest;
import com.example.backend.model.ResolveResponse;
import com.example.backend.model.SolveConstraints;
import com.example.backend.model.SolveRequest;
import com.example.backend.model.Table;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SeatingSolverServiceScaleTest {
    private static final Logger log = LoggerFactory.getLogger(SeatingSolverServiceScaleTest.class);

    @Test
    void resolvesFourHundredGuestsAfterAddingOneGuest() {
        SeatingSolverService service = new SeatingSolverService();
        List<Guest> guests = new ArrayList<>(400);
        for (int i = 0; i < 400; i++) {
            int householdStart = (i / 4) * 4;
            String sitWith = "guest-%03d".formatted(householdStart + ((i + 1) % 4));
            List<String> mustSitWith = i % 4 == 0 ? List.of(sitWith) : List.of();
            List<String> avoid = i == 0 ? List.of("guest-002") : List.of();
            guests.add(new Guest(
                    "guest-%03d".formatted(i),
                    "Guest " + i,
                    "household-" + householdStart,
                    i == 0,
                    mustSitWith,
                    avoid
            ));
        }

        List<Table> tables = new ArrayList<>(40);
        tables.add(new Table("table-00", 11, "wheelchair-accessible"));
        for (int i = 1; i < 40; i++) {
            tables.add(new Table("table-%02d".formatted(i), 11,
                    i % 2 == 0 ? "warm" : "near-door"));
        }
        SolveConstraints constraints = new SolveConstraints(
                10,
                3,
                Map.of("guest-000", "wheelchair-accessible", "guest-010", "warm")
        );

        List<Assignment> currentAssignment = service.solve(new SolveRequest(guests, tables, constraints));
        Map<String, String> initialTableByGuest = currentAssignment.stream().collect(Collectors.toMap(
                Assignment::guestId, Assignment::tableId));
        for (Guest guest : guests) {
            for (String preferredGuestId : guest.mustSitWith()) {
                assertEquals(initialTableByGuest.get(guest.id()), initialTableByGuest.get(preferredGuestId),
                        "must-sit pair should share a table for " + guest.id() + " and " + preferredGuestId);
            }
        }
        Guest newGuest = new Guest(
                "guest-400",
                "Guest 400",
                "household-new",
                false,
                List.of("guest-000"),
                List.of()
        );

        long startNanos = System.nanoTime();
        ResolveResponse resolved = service.resolve(new ResolveRequest(currentAssignment, newGuest));
        long elapsedMillis = (System.nanoTime() - startNanos) / 1_000_000;

        assertEquals(401, resolved.assignment().size());
        assertNotNull(resolved.assignment().stream()
                .filter(assignment -> assignment.guestId().equals("guest-400"))
                .findFirst().orElse(null));
        assertTrue(resolved.moved().stream().noneMatch("guest-400"::equals),
                "new guests are not counted as moved from a previous table");
        Map<String, Table> tableById = tables.stream().collect(Collectors.toMap(Table::id, Function.identity()));
        Map<String, String> resolvedTableByGuest = resolved.assignment().stream().collect(Collectors.toMap(
                Assignment::guestId,
                Assignment::tableId
        ));
        Map<String, Long> occupancy = resolved.assignment().stream().collect(Collectors.groupingBy(
                Assignment::tableId,
                Collectors.counting()
        ));
        occupancy.forEach((tableId, count) ->
                assertTrue(count <= tableById.get(tableId).capacity(), "capacity exceeded at " + tableId));
        assertEquals("wheelchair-accessible", tableById.get(resolvedTableByGuest.get("guest-000")).zoneTag());
        assertNotEquals(resolvedTableByGuest.get("guest-000"), resolvedTableByGuest.get("guest-002"),
                "avoid pair was assigned to the same table");
        assertEquals(401, resolved.assignment().stream().map(Assignment::guestId).distinct().count());
        log.info("seating_resolve_scale_test guestCount=401 movedCount={} elapsedMs={}",
                resolved.moved().size(), elapsedMillis);
    }
}
