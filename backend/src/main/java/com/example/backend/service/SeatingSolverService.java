package com.example.backend.service;

import com.example.backend.exception.InvalidSeatingRequestException;
import com.example.backend.exception.NoFeasibleSeatingException;
import com.example.backend.exception.SeatingConflictException;
import com.example.backend.exception.SolverUnavailableException;
import com.example.backend.model.Assignment;
import com.example.backend.model.Guest;
import com.example.backend.model.ResolveRequest;
import com.example.backend.model.ResolveResponse;
import com.example.backend.model.SolveConstraints;
import com.example.backend.model.SolveRequest;
import com.example.backend.model.Table;
import com.google.ortools.Loader;
import com.google.ortools.sat.BoolVar;
import com.google.ortools.sat.CpModel;
import com.google.ortools.sat.CpSolver;
import com.google.ortools.sat.CpSolverStatus;
import com.google.ortools.sat.IntVar;
import com.google.ortools.sat.LinearExpr;
import com.google.ortools.sat.LinearExprBuilder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class SeatingSolverService {
    private static final Logger log = LoggerFactory.getLogger(SeatingSolverService.class);
    private static final double MAX_SOLVE_SECONDS = 25.0;
    private static final int MAX_SEARCH_WORKERS = 8;
    private static final int MAX_OBJECTIVE_WEIGHT = 1_000_000;
    private static final int AVOID_ZONE_PRIORITY_MULTIPLIER = 100;
    private static final int SOLVER_RANDOM_SEED = 42;
    private static final int SOLVER_SEARCH_WORKERS = Math.max(
            1, Math.min(MAX_SEARCH_WORKERS, Runtime.getRuntime().availableProcessors()));
    private static final SolveConstraints DEFAULT_CONSTRAINTS = SolveConstraints.defaults();
    private SolveRequest lastSuccessfulSolve;

    static {
        Loader.loadNativeLibraries();
    }

    public synchronized List<Assignment> solve(SolveRequest request) {
        List<Assignment> assignment = solveInternal(request, Map.of());
        lastSuccessfulSolve = snapshot(request);
        return assignment;
    }

    public synchronized ResolveResponse resolve(ResolveRequest request) {
        if (lastSuccessfulSolve == null) {
            throw new SeatingConflictException("POST /solve must succeed before POST /resolve can be used");
        }
        if (request == null || request.guest() == null || request.guest().id() == null
                || request.guest().id().isBlank() || request.currentAssignment() == null) {
            throw invalid("Resolve request must include currentAssignment and one guest");
        }

        Map<String, String> previousTables = new HashMap<>();
        for (Assignment assignment : request.currentAssignment()) {
            if (assignment == null || assignment.guestId() == null || assignment.tableId() == null
                    || previousTables.putIfAbsent(assignment.guestId(), assignment.tableId()) != null) {
                throw invalid("Current assignment contains an invalid or duplicate guest id");
            }
        }

        Set<String> oldGuestIds = new HashSet<>();
        for (Guest guest : lastSuccessfulSolve.guests()) {
            oldGuestIds.add(guest.id());
            if (!previousTables.containsKey(guest.id())) {
                throw invalid("Current assignment is missing guest " + guest.id());
            }
        }
        for (String assignedGuestId : previousTables.keySet()) {
            if (!oldGuestIds.contains(assignedGuestId)) {
                throw invalid("Current assignment contains unknown guest " + assignedGuestId);
            }
        }

        List<Guest> updatedGuests = new ArrayList<>(lastSuccessfulSolve.guests());
        int changedGuestIndex = -1;
        for (int i = 0; i < updatedGuests.size(); i++) {
            if (updatedGuests.get(i).id().equals(request.guest().id())) {
                changedGuestIndex = i;
                break;
            }
        }
        if (changedGuestIndex >= 0) {
            updatedGuests.set(changedGuestIndex, request.guest());
        } else {
            updatedGuests.add(request.guest());
        }

        SolveRequest updatedRequest = new SolveRequest(
                List.copyOf(updatedGuests),
                lastSuccessfulSolve.tables(),
                lastSuccessfulSolve.constraints());
        List<Assignment> assignment = solveInternal(updatedRequest, previousTables);
        List<String> moved = new ArrayList<>();
        for (Assignment result : assignment) {
            String previousTable = previousTables.get(result.guestId());
            if (previousTable != null && !previousTable.equals(result.tableId())) {
                moved.add(result.guestId());
            }
        }
        lastSuccessfulSolve = updatedRequest;
        return new ResolveResponse(assignment, List.copyOf(moved));
    }

    private List<Assignment> solveInternal(SolveRequest request, Map<String, String> previousTables) {
        validateRequest(request);
        List<Guest> guests = request.guests();
        List<Table> tables = request.tables();
        if (guests.isEmpty()) {
            return List.of();
        }
        if (tables.isEmpty()) {
            throw new NoFeasibleSeatingException("Cannot seat guests because no tables were provided");
        }

        SolveConstraints constraints = request.constraints() == null
                ? DEFAULT_CONSTRAINTS
                : request.constraints();
        Map<String, Integer> guestIndexes = new HashMap<>();
        for (int i = 0; i < guests.size(); i++) {
            guestIndexes.put(guests.get(i).id(), i);
        }
        Map<String, Integer> tableIndexes = new HashMap<>();
        for (int i = 0; i < tables.size(); i++) {
            tableIndexes.put(tables.get(i).id(), i);
        }

        CpModel model = new CpModel();
        IntVar[] assignedTable = new IntVar[guests.size()];
        BoolVar[][] sitsAtTable = new BoolVar[guests.size()][tables.size()];
        BoolVar[] tableUsed = new BoolVar[tables.size()];

        // Each guest has one integer decision variable whose value is the table index.
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            Guest guest = guests.get(guestIndex);
            List<Integer> allowedTables = new ArrayList<>();
            for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
                Table table = tables.get(tableIndex);
                if (!guest.wheelchairAccess() || isWheelchairAccessible(table)) {
                    allowedTables.add(tableIndex);
                }
            }
            if (allowedTables.isEmpty()) {
                throw new NoFeasibleSeatingException(
                        "No wheelchair-accessible table is available for guest " + guest.id());
            }

            assignedTable[guestIndex] = model.newIntVarFromDomain(
                    com.google.ortools.util.Domain.fromValues(
                            allowedTables.stream().mapToLong(Integer::longValue).toArray()),
                    "guest_" + guestIndex + "_table");

            String previousTableId = previousTables.get(guest.id());
            if (previousTableId != null) {
                Integer previousTableIndex = tableIndexes.get(previousTableId);
                if (previousTableIndex == null) {
                    throw invalid("Current assignment references unknown table " + previousTableId);
                }
                model.addHint(assignedTable[guestIndex], previousTableIndex);
            }

            for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
                BoolVar isAtTable = model.newBoolVar("guest_" + guestIndex + "_at_table_" + tableIndex);
                sitsAtTable[guestIndex][tableIndex] = isAtTable;
                model.addEquality(assignedTable[guestIndex], tableIndex).onlyEnforceIf(isAtTable);
                model.addDifferent(assignedTable[guestIndex], tableIndex).onlyEnforceIf(isAtTable.not());
            }
        }

        // Capacity is expressed as the number of guests whose table-choice Boolean is true.
        for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
            BoolVar[] occupants = new BoolVar[guests.size()];
            tableUsed[tableIndex] = model.newBoolVar("table_" + tableIndex + "_used");
            for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
                occupants[guestIndex] = sitsAtTable[guestIndex][tableIndex];
                model.addLessOrEqual(sitsAtTable[guestIndex][tableIndex], tableUsed[tableIndex]);
            }
            model.addLessOrEqual(LinearExpr.sum(occupants), tables.get(tableIndex).capacity());
            model.addGreaterOrEqual(LinearExpr.sum(occupants), tableUsed[tableIndex]);
        }

        // Avoid constraints are hard. A pair listed by either guest is enough to forbid sharing.
        Set<Long> avoidPairs = new HashSet<>();
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            for (String avoidedGuestId : safeList(guests.get(guestIndex).avoid())) {
                Integer otherIndex = guestIndexes.get(avoidedGuestId);
                if (otherIndex == null) {
                    throw invalid("Guest " + guests.get(guestIndex).id()
                            + " avoids unknown guest " + avoidedGuestId);
                }
                if (otherIndex != guestIndex) {
                    int first = Math.min(guestIndex, otherIndex);
                    int second = Math.max(guestIndex, otherIndex);
                    long key = pairKey(first, second);
                    if (avoidPairs.add(key)) {
                        model.addDifferent(assignedTable[first], assignedTable[second]);
                    }
                }
            }
        }

        LinearExprBuilder objective = LinearExpr.newBuilder();
        // Keep the existing soft goals lexicographically ahead of consolidation:
        // one soft-reward point outweighs opening every configured table.
        long consolidationScale = (long) tables.size() + 1;
        Set<Long> mustSitPairs = new HashSet<>();
        long mustSitRewardCount = 0;
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            for (String preferredGuestId : safeList(guests.get(guestIndex).mustSitWith())) {
                Integer otherIndex = guestIndexes.get(preferredGuestId);
                if (otherIndex == null) {
                    throw invalid("Guest " + guests.get(guestIndex).id()
                            + " must sit with unknown guest " + preferredGuestId);
                }
                if (otherIndex == guestIndex) {
                    continue;
                }
                int first = Math.min(guestIndex, otherIndex);
                int second = Math.max(guestIndex, otherIndex);
                long key = pairKey(first, second);
                if (mustSitPairs.add(key) && constraints.mustSitWithWeight() > 0) {
                    BoolVar shareTable = model.newBoolVar("must_sit_pair_" + first + "_" + second);
                    model.addEquality(assignedTable[first], assignedTable[second])
                            .onlyEnforceIf(shareTable);
                    model.addDifferent(assignedTable[first], assignedTable[second])
                            .onlyEnforceIf(shareTable.not());
                    objective.addTerm(shareTable,
                            (long) constraints.mustSitWithWeight() * consolidationScale);
                    mustSitRewardCount++;
                }
            }
        }

        Map<String, String> zonePreferences = constraints.zoneTagPreferences() == null
                ? Map.of()
                : constraints.zoneTagPreferences();
        long zoneRewardCount = 0;
        for (Map.Entry<String, String> preference : zonePreferences.entrySet()) {
            Integer guestIndex = guestIndexes.get(preference.getKey());
            if (guestIndex == null) {
                throw invalid("Zone preference references unknown guest " + preference.getKey());
            }
            if (preference.getValue() == null || preference.getValue().isBlank()
                    || constraints.zonePreferenceWeight() == 0) {
                continue;
            }

            List<BoolVar> matchingTableChoices = new ArrayList<>();
            for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
                if (preference.getValue().equals(tables.get(tableIndex).zoneTag())) {
                    matchingTableChoices.add(sitsAtTable[guestIndex][tableIndex]);
                }
            }
            if (!matchingTableChoices.isEmpty()) {
                BoolVar preferenceSatisfied = model.newBoolVar("zone_preference_" + guestIndex);
                model.addEquality(preferenceSatisfied,
                        LinearExpr.sum(matchingTableChoices.toArray(BoolVar[]::new)));
                objective.addTerm(preferenceSatisfied,
                        (long) constraints.zonePreferenceWeight() * consolidationScale);
                zoneRewardCount++;
            }
        }

        long zoneAvoidRewardCount = 0;
        // A stronger soft reward helps the time-limited CP-SAT search prioritize
        // avoid-zone goals; hard seating constraints still take precedence.
        long avoidZoneWeight = (long) Math.max(
                constraints.zonePreferenceWeight(), constraints.mustSitWithWeight())
                * AVOID_ZONE_PRIORITY_MULTIPLIER;
        if (avoidZoneWeight > 0) {
            for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
                String avoidZone = guests.get(guestIndex).avoidZone();
                if (avoidZone == null || avoidZone.isBlank()) {
                    continue;
                }
                boolean hasMatchingZone = false;
                List<BoolVar> acceptableTableChoices = new ArrayList<>();
                for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
                    String zoneTag = tables.get(tableIndex).zoneTag();
                    if (zoneTag != null && avoidZone.equalsIgnoreCase(zoneTag)) {
                        hasMatchingZone = true;
                    } else {
                        acceptableTableChoices.add(sitsAtTable[guestIndex][tableIndex]);
                    }
                }
                if (hasMatchingZone) {
                    BoolVar avoidZoneSatisfied = model.newBoolVar("avoid_zone_satisfied_" + guestIndex);
                    if (acceptableTableChoices.isEmpty()) {
                        model.addEquality(avoidZoneSatisfied, 0);
                    } else {
                        model.addEquality(avoidZoneSatisfied,
                                LinearExpr.sum(acceptableTableChoices.toArray(BoolVar[]::new)));
                    }
                    objective.addTerm(avoidZoneSatisfied, avoidZoneWeight * consolidationScale);
                    zoneAvoidRewardCount++;
                }
            }
        }

        // Minimize moves first, then optimize existing soft rewards, then use fewer
        // tables. The move penalty exceeds every possible soft reward and table use.
        long maxSoftReward = mustSitRewardCount * constraints.mustSitWithWeight()
                + zoneRewardCount * constraints.zonePreferenceWeight()
                + zoneAvoidRewardCount * avoidZoneWeight;
        long movePenaltyWeight = maxSoftReward * consolidationScale + tables.size() + 1;
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            String previousTableId = previousTables.get(guests.get(guestIndex).id());
            if (previousTableId == null) {
                continue;
            }
            int previousTableIndex = tableIndexes.get(previousTableId);
            BoolVar moved = model.newBoolVar("guest_" + guestIndex + "_moved");
            model.addDifferent(assignedTable[guestIndex], previousTableIndex).onlyEnforceIf(moved);
            model.addEquality(assignedTable[guestIndex], previousTableIndex).onlyEnforceIf(moved.not());
            objective.addTerm(moved, -movePenaltyWeight);
        }
        for (BoolVar used : tableUsed) {
            objective.addTerm(used, -1);
        }
        model.maximize(objective);

        CpSolver solver = new CpSolver();
        solver.getParameters().setMaxTimeInSeconds(MAX_SOLVE_SECONDS);
        solver.getParameters().setRandomSeed(SOLVER_RANDOM_SEED);
        solver.getParameters().setNumSearchWorkers(SOLVER_SEARCH_WORKERS);
        long solveStartNanos = System.nanoTime();
        CpSolverStatus status = solver.solve(model);
        long elapsedMillis = (System.nanoTime() - solveStartNanos) / 1_000_000;
        if (status != CpSolverStatus.OPTIMAL && status != CpSolverStatus.FEASIBLE) {
            log.warn("seating_solve_failed guests={} tables={} status={} elapsedMs={}",
                    guests.size(), tables.size(), status, elapsedMillis);
            if (status == CpSolverStatus.INFEASIBLE) {
                throw new NoFeasibleSeatingException("No assignment satisfies the hard seating constraints");
            }
            throw new SolverUnavailableException(
                    "The solver did not find a feasible assignment within %.0f seconds"
                            .formatted(MAX_SOLVE_SECONDS));
        }
        log.info("seating_solve guests={} tables={} status={} elapsedMs={}",
                guests.size(), tables.size(), status, elapsedMillis);

        List<Assignment> result = new ArrayList<>(guests.size());
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            int tableIndex = (int) solver.value(assignedTable[guestIndex]);
            result.add(new Assignment(guests.get(guestIndex).id(), tables.get(tableIndex).id()));
        }
        return List.copyOf(result);
    }

    private static boolean isWheelchairAccessible(Table table) {
        return "wheelchair-accessible".equalsIgnoreCase(table.zoneTag());
    }

    private static List<String> safeList(List<String> values) {
        return values == null ? List.of() : values;
    }

    private static long pairKey(int first, int second) {
        return (((long) first) << 32) | (second & 0xffffffffL);
    }

    private static InvalidSeatingRequestException invalid(String message) {
        return new InvalidSeatingRequestException(message);
    }

    private static SolveRequest snapshot(SolveRequest request) {
        return new SolveRequest(
                List.copyOf(request.guests()),
                List.copyOf(request.tables()),
                request.constraints());
    }

    private static void validateRequest(SolveRequest request) {
        if (request == null || request.guests() == null || request.tables() == null) {
            throw invalid("Request must include guest and table lists");
        }
        Set<String> guestIds = new HashSet<>();
        for (Guest guest : request.guests()) {
            if (guest == null || guest.id() == null || guest.id().isBlank()) {
                throw invalid("Every guest must have a non-empty id");
            }
            if (!guestIds.add(guest.id())) {
                throw invalid("Duplicate guest id: " + guest.id());
            }
        }
        Set<String> tableIds = new HashSet<>();
        for (Table table : request.tables()) {
            if (table == null || table.id() == null || table.id().isBlank()) {
                throw invalid("Every table must have a non-empty id");
            }
            if (!tableIds.add(table.id())) {
                throw invalid("Duplicate table id: " + table.id());
            }
            if (table.capacity() < 0) {
                throw invalid("Table capacity cannot be negative: " + table.id());
            }
        }
        SolveConstraints constraints = request.constraints();
        if (constraints != null && (constraints.mustSitWithWeight() < 0
                || constraints.zonePreferenceWeight() < 0)) {
            throw invalid("Objective weights cannot be negative");
        }
        if (constraints != null && (constraints.mustSitWithWeight() > MAX_OBJECTIVE_WEIGHT
                || constraints.zonePreferenceWeight() > MAX_OBJECTIVE_WEIGHT)) {
            throw invalid("Objective weights cannot exceed " + MAX_OBJECTIVE_WEIGHT);
        }
    }
}
