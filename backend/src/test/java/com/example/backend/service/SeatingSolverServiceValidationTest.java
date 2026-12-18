package com.example.backend.service;

import com.example.backend.exception.InvalidSeatingRequestException;
import com.example.backend.exception.NoFeasibleSeatingException;
import com.example.backend.exception.SeatingConflictException;
import com.example.backend.model.Guest;
import com.example.backend.model.ResolveRequest;
import com.example.backend.model.SolveConstraints;
import com.example.backend.model.SolveRequest;
import com.example.backend.model.Table;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SeatingSolverServiceValidationTest {
    private final SeatingSolverService service = new SeatingSolverService();

    private static Guest guest(String id) {
        return new Guest(id, "Guest " + id, "Household", false, List.of(), List.of());
    }

    @Test
    void resolveBeforeSolveIsRejected() {
        ResolveRequest request = new ResolveRequest(List.of(), guest("late"));
        SeatingConflictException exception = assertThrows(
                SeatingConflictException.class, () -> service.resolve(request));
        assertTrue(exception.getMessage().contains("POST /solve must succeed before POST /resolve"));
    }

    @Test
    void rejectsMissingGuestOrTableLists() {
        assertThrows(InvalidSeatingRequestException.class, () -> service.solve(null));
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(null, List.of(), null)));
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(), null, null)));
    }

    @Test
    void rejectsDuplicateGuestAndTableIds() {
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(guest("g1"), guest("g1")),
                        List.of(new Table("t1", 4, "warm")), null)));
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(guest("g1")),
                        List.of(new Table("t1", 4, "warm"), new Table("t1", 4, "warm")), null)));
    }

    @Test
    void rejectsUnknownRelationshipAndZonePreferenceGuests() {
        Guest guest = new Guest("g1", "Guest 1", "Household", false,
                List.of("missing"), List.of());
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(guest),
                        List.of(new Table("t1", 4, "warm")), null)));

        SolveConstraints constraints = new SolveConstraints(10, 3, Map.of("missing", "warm"));
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(guest("g1")),
                        List.of(new Table("t1", 4, "warm")), constraints)));
    }

    @Test
    void rejectsWheelchairGuestWithoutAccessibleTable() {
        Guest wheelchairGuest = new Guest("g1", "Guest 1", "Household", true,
                List.of(), List.of());
        assertThrows(NoFeasibleSeatingException.class,
                () -> service.solve(new SolveRequest(List.of(wheelchairGuest),
                        List.of(new Table("t1", 4, "warm")), null)));
    }

    @Test
    void rejectsInfeasibleCapacity() {
        assertThrows(NoFeasibleSeatingException.class,
                () -> service.solve(new SolveRequest(
                        List.of(guest("g1"), guest("g2")),
                        List.of(new Table("t1", 1, "warm")), null)));
    }

    @Test
    void rejectsInvalidObjectiveWeights() {
        List<Guest> guests = List.of(guest("g1"));
        List<Table> tables = List.of(new Table("t1", 4, "warm"));
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(guests, tables, new SolveConstraints(-1, 0, null))));
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(guests, tables, new SolveConstraints(1_000_001, 0, null))));
    }

    @Test
    void rejectsContradictoryAvoidAndMustSitRules() {
        Guest first = new Guest("g1", "Guest 1", "Household", false,
                List.of(), List.of("g2"));
        Guest second = new Guest("g2", "Guest 2", "Household", false,
                List.of("g1"), List.of());
        InvalidSeatingRequestException exception = assertThrows(
                InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(first, second),
                        List.of(new Table("t1", 4, "warm")), null)));
        assertTrue(exception.getMessage().contains("cannot both avoid and must sit with"));
    }

    @Test
    void rejectsContradictoryRulesOnTheSameGuest() {
        Guest guest = new Guest("g1", "Guest 1", "Household", false,
                List.of("g2"), List.of("g2"));
        Guest other = guest("g2");
        assertThrows(InvalidSeatingRequestException.class,
                () -> service.solve(new SolveRequest(List.of(guest, other),
                        List.of(new Table("t1", 4, "warm")), null)));
    }

    @Test
    void guestListsAreDefensivelyCopiedAndUnmodifiable() {
        List<String> mustSitWith = new ArrayList<>(List.of("g2"));
        List<String> avoid = new ArrayList<>(List.of("g3"));
        Guest guest = new Guest("g1", "Guest 1", "Household", false, mustSitWith, avoid);
        mustSitWith.add("g4");
        avoid.add("g5");

        assertEquals(List.of("g2"), guest.mustSitWith());
        assertEquals(List.of("g3"), guest.avoid());
        assertThrows(UnsupportedOperationException.class, () -> guest.mustSitWith().add("g6"));
    }
}
