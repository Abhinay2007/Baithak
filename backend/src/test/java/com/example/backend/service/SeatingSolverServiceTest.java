package com.example.backend.service;

import com.example.backend.model.Assignment;
import com.example.backend.model.Guest;
import com.example.backend.model.SolveConstraints;
import com.example.backend.model.SolveRequest;
import com.example.backend.model.Table;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SeatingSolverServiceTest {
    @Test
    void consolidatesTwentyFourUnconstrainedGuestsAcrossFortyTables() {
        SeatingSolverService service = new SeatingSolverService();
        List<Guest> guests = new ArrayList<>();
        for (int i = 0; i < 24; i++) {
            guests.add(new Guest("guest-" + i, "Guest " + i, "household-" + i,
                    false, List.of(), List.of()));
        }
        List<Table> tables = new ArrayList<>();
        for (int i = 0; i < 40; i++) {
            tables.add(new Table("table-%02d".formatted(i), 11, "near-door"));
        }

        List<Assignment> result = service.solve(new SolveRequest(guests, tables, SolveConstraints.defaults()));
        Map<String, Long> occupancy = result.stream().collect(Collectors.groupingBy(
                Assignment::tableId, Collectors.counting()));
        System.out.println("CONSOLIDATION_OCCUPANCY " + occupancy);
        assertEquals(3, occupancy.size(), "24 guests with capacity 11 should use only three tables");
        assertTrue(occupancy.values().stream().noneMatch(count -> count == 1),
                "unconstrained guests should not be left alone on a table");
    }

    @Test
    void assignsTwentyGuestsWithoutViolatingHardConstraints() {
        SeatingSolverService service = new SeatingSolverService();
        List<Guest> guests = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            guests.add(new Guest(
                    "guest-" + i,
                    "Guest " + i,
                    "household-" + (i / 2),
                    i == 0,
                    i == 2 ? List.of("guest-3") : List.of(),
                    i == 0 ? List.of("guest-1") : List.of()
            ));
        }
        List<Table> tables = List.of(
                new Table("table-0", 5, "wheelchair-accessible"),
                new Table("table-1", 5, "near-door"),
                new Table("table-2", 5, "warm"),
                new Table("table-3", 5, "near-door")
        );
        SolveConstraints constraints = new SolveConstraints(
                10,
                3,
                Map.of("guest-0", "wheelchair-accessible", "guest-2", "warm")
        );

        List<Assignment> result = service.solve(new SolveRequest(guests, tables, constraints));

        assertEquals(20, result.size());
        Map<String, String> tableByGuest = result.stream().collect(Collectors.toMap(
                Assignment::guestId,
                Assignment::tableId
        ));
        assertEquals(20, tableByGuest.size(), "each guest should receive one assignment");

        Map<String, Long> occupancyByTable = result.stream().collect(Collectors.groupingBy(
                Assignment::tableId,
                Collectors.counting()
        ));
        Map<String, Table> tableById = tables.stream().collect(Collectors.toMap(Table::id, Function.identity()));
        occupancyByTable.forEach((tableId, occupancy) ->
                assertTrue(occupancy <= tableById.get(tableId).capacity(),
                        "table capacity exceeded for " + tableId));

        assertEquals("table-0", tableByGuest.get("guest-0"),
                "wheelchair guest must use the accessible table");
        for (Guest guest : guests) {
            if (guest.wheelchairAccess()) {
                assertEquals("wheelchair-accessible",
                        tableById.get(tableByGuest.get(guest.id())).zoneTag());
            }
            for (String avoidedId : guest.avoid()) {
                assertNotEquals(tableByGuest.get(guest.id()), tableByGuest.get(avoidedId),
                        "avoid pair was assigned to the same table");
            }
        }
    }
}
