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
import com.google.ortools.util.Domain;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class SeatingSolverService {
    private static final Logger log = LoggerFactory.getLogger(SeatingSolverService.class);
    private static final double MAX_SOLVE_SECONDS = 25.0;
    private static final int MAX_SEARCH_WORKERS = 8;
    private static final int MAX_OBJECTIVE_WEIGHT = 1_000_000;
    private static final int SOLVER_RANDOM_SEED = 42;
    private static final int SOLVER_SEARCH_WORKERS = Math.max(1, Math.min(MAX_SEARCH_WORKERS, Runtime.getRuntime().availableProcessors()));
    private static final String WHEELCHAIR_ACCESSIBLE_ZONE = "wheelchair-accessible";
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
        if (request == null || request.guest() == null || request.guest().id() == null
                || request.guest().id().isBlank() || request.currentAssignment() == null) {
            throw invalid("Resolve request must include currentAssignment and one guest");
        }
        SolveRequest source = request.plan() == null ? lastSuccessfulSolve : request.plan();
        if (source == null) {
            throw new SeatingConflictException("Provide a solved plan before using POST /resolve");
        }
        if (source.guests() == null || source.tables() == null) {
            throw invalid("Resolve plan must include guests and tables");
        }

        Map<String, String> previousTables = extractPreviousTables(request.currentAssignment());
        validateCurrentAssignmentCoversSolvedGuests(previousTables, source);

        List<Guest> updatedGuests = mergeGuest(source.guests(), request.guest());
        SolveRequest updatedRequest = new SolveRequest(
                List.copyOf(updatedGuests),
                source.tables(),
                source.constraints());
        List<Assignment> assignment = solveInternal(updatedRequest, previousTables);
        List<String> moved = findMovedGuests(assignment, previousTables);
        lastSuccessfulSolve = updatedRequest;
        return new ResolveResponse(assignment, List.copyOf(moved));
    }

    private Map<String, String> extractPreviousTables(List<Assignment> currentAssignment) {
        Map<String, String> previousTables = new HashMap<>();
        for (Assignment assignment : currentAssignment) {
            if (assignment == null || assignment.guestId() == null || assignment.tableId() == null
                    || previousTables.putIfAbsent(assignment.guestId(), assignment.tableId()) != null) {
                throw invalid("Current assignment contains an invalid or duplicate guest id");
            }
        }
        return previousTables;
    }

    private void validateCurrentAssignmentCoversSolvedGuests(Map<String, String> previousTables, SolveRequest source) {
        Set<String> oldGuestIds = new HashSet<>();
        for (Guest guest : source.guests()) {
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
    }

    private static List<Guest> mergeGuest(List<Guest> solvedGuests, Guest updatedGuest) {
        List<Guest> updatedGuests = new ArrayList<>(solvedGuests);
        for (int i = 0; i < updatedGuests.size(); i++) {
            if (updatedGuests.get(i).id().equals(updatedGuest.id())) {
                updatedGuests.set(i, updatedGuest);
                return updatedGuests;
            }
        }
        updatedGuests.add(updatedGuest);
        return updatedGuests;
    }

    private static List<String> findMovedGuests(List<Assignment> assignment,
                                                Map<String, String> previousTables) {
        List<String> moved = new ArrayList<>();
        for (Assignment result : assignment) {
            String previousTable = previousTables.get(result.guestId());
            if (previousTable != null && !previousTable.equals(result.tableId())) {
                moved.add(result.guestId());
            }
        }
        return moved;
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
        Map<String, Integer> guestIndexes = indexGuestIds(guests);
        Map<String, Integer> tableIndexes = indexTableIds(tables);
        RelationshipRules relationships = collectRelationshipRules(guests, guestIndexes);
        validateZonePreferences(constraints, guestIndexes);

        if (constraints.mustSitWithWeight() > 0 && !relationships.mustSitPairs().isEmpty()) {
            try {
                return solveModel(guests, tables, previousTables, tableIndexes, guestIndexes,
                        relationships, constraints, true);
            } catch (NoFeasibleSeatingException cannotKeepAllPairsTogether) {
                log.info("must_sit_group_fallback guests={} pairs={} reason=hard_constraints",
                        guests.size(), relationships.mustSitPairs().size());
            }
        }
        return solveModel(guests, tables, previousTables, tableIndexes, guestIndexes,
                relationships, constraints, false);
    }

    private List<Assignment> solveModel(List<Guest> guests,
                                        List<Table> tables,
                                        Map<String, String> previousTables,
                                        Map<String, Integer> tableIndexes,
                                        Map<String, Integer> guestIndexes,
                                        RelationshipRules relationships,
                                        SolveConstraints constraints,
                                        boolean keepMustSitPairsTogether) {

        CpModel model = new CpModel();
        DecisionVariables variables = createDecisionVariables(
                model, guests, tables, previousTables, tableIndexes);
        addCapacityConstraints(model, tables, variables.sitsAtTable(), variables.tableUsed());
        if (previousTables.isEmpty()) {
            addIdenticalTableSymmetryBreaking(model, tables, variables.sitsAtTable());
        }
        addAvoidConstraints(model, relationships.avoidPairs(), variables.assignedTable());

        LinearExprBuilder objective = LinearExpr.newBuilder();
        long consolidationScale = (long) tables.size() + 1;
        long avoidZoneWeight = avoidZoneWeight(constraints);
        long mustSitRewardCount = addMustSitTerms(
                model, variables, relationships.mustSitPairs(), constraints, objective,
                consolidationScale, guests.size(), keepMustSitPairsTogether);
        long zoneRewardCount = addZonePreferenceTerms(
                model, guestIndexes, tables, variables, constraints, objective, consolidationScale);
        long avoidZoneRewardCount = addAvoidZoneTerms(
                model, guests, tables, variables, avoidZoneWeight, objective, consolidationScale);

        if (!previousTables.isEmpty()) {
            long maxSoftReward = mustSitRewardCount * constraints.mustSitWithWeight()
                    + zoneRewardCount * constraints.zonePreferenceWeight()
                    + avoidZoneRewardCount * avoidZoneWeight;
            long movePenaltyWeight = maxSoftReward * consolidationScale + tables.size() + 1;
            addMovePenaltyTerms(model, guests, previousTables, tableIndexes,
                    variables.assignedTable(), objective, movePenaltyWeight);
        }
        model.maximize(objective);

        return runSolver(model, guests, tables, variables.assignedTable());
    }

    private static DecisionVariables createDecisionVariables(CpModel model,
                                                             List<Guest> guests,
                                                             List<Table> tables,
                                                             Map<String, String> previousTables,
                                                             Map<String, Integer> tableIndexes) {
        int guestCount = guests.size();
        int tableCount = tables.size();
        IntVar[] assignedTable = new IntVar[guestCount];
        BoolVar[][] sitsAtTable = new BoolVar[guestCount][tableCount];
        BoolVar[] tableUsed = new BoolVar[tableCount];

        for (int guestIndex = 0; guestIndex < guestCount; guestIndex++) {
            Guest guest = guests.get(guestIndex);
            boolean[] allowed = allowedTables(guest, tables);
            List<Integer> allowedTableIndexes = allowedTableIndexes(allowed);
            if (allowedTableIndexes.isEmpty()) {
                throw new NoFeasibleSeatingException(
                        "No wheelchair-accessible table is available for guest " + guest.id());
            }

            IntVar assignment = model.newIntVarFromDomain(
                    Domain.fromValues(allowedTableIndexes.stream()
                            .mapToLong(Integer::longValue)
                            .toArray()),
                    "guest_" + guestIndex + "_table");
            assignedTable[guestIndex] = assignment;

            String previousTableId = previousTables.get(guest.id());
            if (previousTableId != null) {
                Integer previousTableIndex = tableIndexes.get(previousTableId);
                if (previousTableIndex == null) {
                    throw invalid("Current assignment references unknown table " + previousTableId);
                }
                if (allowed[previousTableIndex]) {
                    model.addHint(assignment, previousTableIndex);
                }
            }

            BoolVar[] row = new BoolVar[tableCount];
            LinearExprBuilder tableChoice = LinearExpr.newBuilder();
            for (int tableIndex = 0; tableIndex < tableCount; tableIndex++) {
                BoolVar isAtTable = model.newBoolVar(
                        "guest_" + guestIndex + "_at_table_" + tableIndex);
                row[tableIndex] = isAtTable;
                if (!allowed[tableIndex]) {
                    model.addEquality(isAtTable, 0);
                }
                tableChoice.addTerm(isAtTable, tableIndex);
            }
            sitsAtTable[guestIndex] = row;
            model.addEquality(LinearExpr.sum(row), 1);
            model.addEquality(assignment, tableChoice);
        }
        return new DecisionVariables(assignedTable, sitsAtTable, tableUsed);
    }

    private static boolean[] allowedTables(Guest guest, List<Table> tables) {
        boolean[] allowed = new boolean[tables.size()];
        for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
            allowed[tableIndex] = !guest.wheelchairAccess()
                    || isWheelchairAccessible(tables.get(tableIndex));
        }
        return allowed;
    }

    private static List<Integer> allowedTableIndexes(boolean[] allowed) {
        List<Integer> indexes = new ArrayList<>();
        for (int tableIndex = 0; tableIndex < allowed.length; tableIndex++) {
            if (allowed[tableIndex]) {
                indexes.add(tableIndex);
            }
        }
        return indexes;
    }

    private static void addCapacityConstraints(CpModel model,
                                               List<Table> tables,
                                               BoolVar[][] sitsAtTable,
                                               BoolVar[] tableUsed) {
        for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
            BoolVar used = model.newBoolVar("table_" + tableIndex + "_used");
            tableUsed[tableIndex] = used;
            BoolVar[] occupants = new BoolVar[sitsAtTable.length];
            for (int guestIndex = 0; guestIndex < sitsAtTable.length; guestIndex++) {
                occupants[guestIndex] = sitsAtTable[guestIndex][tableIndex];
                model.addLessOrEqual(occupants[guestIndex], used);
            }
            model.addLessOrEqual(LinearExpr.sum(occupants), tables.get(tableIndex).capacity());
            model.addGreaterOrEqual(LinearExpr.sum(occupants), used);
        }
    }

    private static void addIdenticalTableSymmetryBreaking(CpModel model,
                                                          List<Table> tables,
                                                          BoolVar[][] sitsAtTable) {
        Map<TableSignature, List<Integer>> groups = new HashMap<>();
        for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
            Table table = tables.get(tableIndex);
            TableSignature signature = new TableSignature(
                    table.capacity(),
                    table.zoneTag() == null ? "" : table.zoneTag().trim().toLowerCase(Locale.ROOT));
            groups.computeIfAbsent(signature, ignored -> new ArrayList<>()).add(tableIndex);
        }
        for (List<Integer> group : groups.values()) {
            for (int i = 0; i + 1 < group.size(); i++) {
                BoolVar[] currentOccupants = occupantsForTable(sitsAtTable, group.get(i));
                BoolVar[] nextOccupants = occupantsForTable(sitsAtTable, group.get(i + 1));
                model.addGreaterOrEqual(
                        LinearExpr.sum(currentOccupants),
                        LinearExpr.sum(nextOccupants));
            }
        }
    }

    private static BoolVar[] occupantsForTable(BoolVar[][] sitsAtTable, int tableIndex) {
        BoolVar[] occupants = new BoolVar[sitsAtTable.length];
        for (int guestIndex = 0; guestIndex < sitsAtTable.length; guestIndex++) {
            occupants[guestIndex] = sitsAtTable[guestIndex][tableIndex];
        }
        return occupants;
    }

    private static void addAvoidConstraints(CpModel model,
                                            Set<Pair> avoidPairs,
                                            IntVar[] assignedTable) {
        for (Pair pair : avoidPairs) {
            model.addDifferent(assignedTable[pair.first()], assignedTable[pair.second()]);
        }
    }

    private static long addMustSitTerms(CpModel model,
                                        DecisionVariables variables,
                                        Set<Pair> mustSitPairs,
                                        SolveConstraints constraints,
                                        LinearExprBuilder objective,
                                            long consolidationScale,
                                            int guestCount,
                                            boolean keepTogether) {
        if (constraints.mustSitWithWeight() == 0) {
            return 0;
        }
        long rewardCount = 0;
        for (Pair pair : mustSitPairs) {
            int first = pair.first();
            int second = pair.second();
            if (keepTogether) {
                model.addEquality(variables.assignedTable()[first], variables.assignedTable()[second]);
                rewardCount++;
                continue;
            }
            BoolVar shareTable = model.newBoolVar("must_sit_pair_" + first + "_" + second);
            model.addEquality(variables.assignedTable()[first], variables.assignedTable()[second])
                    .onlyEnforceIf(shareTable);
            model.addDifferent(variables.assignedTable()[first], variables.assignedTable()[second])
                    .onlyEnforceIf(shareTable.not());
            objective.addTerm(shareTable,
                    (long) constraints.mustSitWithWeight() * (guestCount + 1L) * consolidationScale);
            rewardCount++;
        }
        return rewardCount;
    }

    private static long addZonePreferenceTerms(CpModel model,
                                               Map<String, Integer> guestIndexes,
                                               List<Table> tables,
                                               DecisionVariables variables,
                                               SolveConstraints constraints,
                                               LinearExprBuilder objective,
                                               long consolidationScale) {
        if (constraints.zonePreferenceWeight() == 0
                || constraints.zoneTagPreferences().isEmpty()) {
            return 0;
        }
        long rewardCount = 0;
        for (Map.Entry<String, String> preference : constraints.zoneTagPreferences().entrySet()) {
            if (preference.getValue() == null || preference.getValue().isBlank()) {
                continue;
            }
            int guestIndex = guestIndexes.get(preference.getKey());
            List<BoolVar> matchingTableChoices = new ArrayList<>();
            for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
                if (zoneEquals(preference.getValue(), tables.get(tableIndex).zoneTag())) {
                    matchingTableChoices.add(variables.sitsAtTable()[guestIndex][tableIndex]);
                }
            }
            if (!matchingTableChoices.isEmpty()) {
                BoolVar preferenceSatisfied = model.newBoolVar("zone_preference_" + guestIndex);
                model.addEquality(preferenceSatisfied,
                        LinearExpr.sum(matchingTableChoices.toArray(BoolVar[]::new)));
                objective.addTerm(preferenceSatisfied,
                        (long) constraints.zonePreferenceWeight() * consolidationScale);
                rewardCount++;
            }
        }
        return rewardCount;
    }

    private static long addAvoidZoneTerms(CpModel model,
                                          List<Guest> guests,
                                          List<Table> tables,
                                          DecisionVariables variables,
                                          long avoidZoneWeight,
                                          LinearExprBuilder objective,
                                          long consolidationScale) {
        if (avoidZoneWeight == 0) {
            return 0;
        }
        long rewardCount = 0;
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            String avoidZone = guests.get(guestIndex).avoidZone();
            if (avoidZone == null || avoidZone.isBlank()) {
                continue;
            }
            boolean hasMatchingZone = false;
            List<BoolVar> acceptableTableChoices = new ArrayList<>();
            for (int tableIndex = 0; tableIndex < tables.size(); tableIndex++) {
                String zoneTag = tables.get(tableIndex).zoneTag();
                if (zoneEquals(avoidZone, zoneTag)) {
                    hasMatchingZone = true;
                } else {
                    acceptableTableChoices.add(variables.sitsAtTable()[guestIndex][tableIndex]);
                }
            }
            if (!hasMatchingZone) {
                continue;
            }
            BoolVar avoidZoneSatisfied = model.newBoolVar("avoid_zone_satisfied_" + guestIndex);
            if (acceptableTableChoices.isEmpty()) {
                model.addEquality(avoidZoneSatisfied, 0);
            } else {
                model.addEquality(avoidZoneSatisfied,
                        LinearExpr.sum(acceptableTableChoices.toArray(BoolVar[]::new)));
            }
            objective.addTerm(avoidZoneSatisfied, avoidZoneWeight * consolidationScale);
            rewardCount++;
        }
        return rewardCount;
    }

    private static void addMovePenaltyTerms(CpModel model,
                                            List<Guest> guests,
                                            Map<String, String> previousTables,
                                            Map<String, Integer> tableIndexes,
                                            IntVar[] assignedTable,
                                            LinearExprBuilder objective,
                                            long movePenaltyWeight) {
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            String previousTableId = previousTables.get(guests.get(guestIndex).id());
            if (previousTableId == null) {
                continue;
            }
            int previousTableIndex = tableIndexes.get(previousTableId);
            BoolVar moved = model.newBoolVar("guest_" + guestIndex + "_moved");
            model.addDifferent(assignedTable[guestIndex], previousTableIndex)
                    .onlyEnforceIf(moved);
            model.addEquality(assignedTable[guestIndex], previousTableIndex)
                    .onlyEnforceIf(moved.not());
            objective.addTerm(moved, -movePenaltyWeight);
        }
    }

    private List<Assignment> runSolver(CpModel model,
                                       List<Guest> guests,
                                       List<Table> tables,
                                       IntVar[] assignedTable) {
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
                throw new NoFeasibleSeatingException(
                        "No assignment satisfies the hard seating constraints");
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

    private static RelationshipRules collectRelationshipRules(
            List<Guest> guests, Map<String, Integer> guestIndexes) {
        Set<Pair> avoidPairs = new LinkedHashSet<>();
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            Guest guest = guests.get(guestIndex);
            for (String avoidedGuestId : safeList(guest.avoid())) {
                Integer otherIndex = guestIndexes.get(avoidedGuestId);
                if (otherIndex == null) {
                    throw invalid("Guest " + guest.id()
                            + " avoids unknown guest " + avoidedGuestId);
                }
                if (otherIndex != guestIndex) {
                    avoidPairs.add(Pair.of(guestIndex, otherIndex));
                }
            }
        }

        Set<Pair> mustSitPairs = new LinkedHashSet<>();
        for (int guestIndex = 0; guestIndex < guests.size(); guestIndex++) {
            Guest guest = guests.get(guestIndex);
            for (String preferredGuestId : safeList(guest.mustSitWith())) {
                Integer otherIndex = guestIndexes.get(preferredGuestId);
                if (otherIndex == null) {
                    throw invalid("Guest " + guest.id()
                            + " must sit with unknown guest " + preferredGuestId);
                }
                if (otherIndex != guestIndex) {
                    mustSitPairs.add(Pair.of(guestIndex, otherIndex));
                }
            }
        }

        for (Pair pair : avoidPairs) {
            if (mustSitPairs.contains(pair)) {
                throw invalid("Guest " + guests.get(pair.first()).id()
                        + " cannot both avoid and must sit with guest "
                        + guests.get(pair.second()).id());
            }
        }
        return new RelationshipRules(
                Collections.unmodifiableSet(new LinkedHashSet<>(avoidPairs)),
                Collections.unmodifiableSet(new LinkedHashSet<>(mustSitPairs)));
    }

    private static void validateZonePreferences(SolveConstraints constraints,
                                                Map<String, Integer> guestIndexes) {
        if (constraints == null || constraints.zoneTagPreferences() == null) {
            return;
        }
        for (String guestId : constraints.zoneTagPreferences().keySet()) {
            if (!guestIndexes.containsKey(guestId)) {
                throw invalid("Zone preference references unknown guest " + guestId);
            }
        }
    }

    private static long avoidZoneWeight(SolveConstraints constraints) {
        return Math.max(constraints.zonePreferenceWeight(), constraints.mustSitWithWeight());
    }

    private static Map<String, Integer> indexGuestIds(List<Guest> guests) {
        Map<String, Integer> guestIndexes = new HashMap<>();
        for (int i = 0; i < guests.size(); i++) {
            guestIndexes.put(guests.get(i).id(), i);
        }
        return guestIndexes;
    }

    private static Map<String, Integer> indexTableIds(List<Table> tables) {
        Map<String, Integer> tableIndexes = new HashMap<>();
        for (int i = 0; i < tables.size(); i++) {
            tableIndexes.put(tables.get(i).id(), i);
        }
        return tableIndexes;
    }

    private static boolean isWheelchairAccessible(Table table) {
        return zoneEquals(WHEELCHAIR_ACCESSIBLE_ZONE, table.zoneTag());
    }

    private static boolean zoneEquals(String first, String second) {
        return first != null && second != null && first.trim().equalsIgnoreCase(second.trim());
    }

    private static List<String> safeList(List<String> values) {
        return values == null ? List.of() : values;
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

    private record Pair(int first, int second) {
        private static Pair of(int first, int second) {
            return first <= second
                    ? new Pair(first, second)
                    : new Pair(second, first);
        }
    }

    private record RelationshipRules(Set<Pair> avoidPairs, Set<Pair> mustSitPairs) {}

    private record DecisionVariables(IntVar[] assignedTable,
                                     BoolVar[][] sitsAtTable,
                                     BoolVar[] tableUsed) {}

    private record TableSignature(int capacity, String zoneTag) {}
}
