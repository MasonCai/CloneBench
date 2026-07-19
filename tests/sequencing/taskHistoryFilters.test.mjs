// Project-authored metadata fixtures only (CC0); no biological content.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  filterTaskRows,
  matchesTaskMethod,
  matchesTaskTime,
  matchesTaskVerdict,
  TASK_METHOD_FILTER,
  TASK_TIME_FILTER,
} from "../../src/features/sequencing/taskHistoryFilters.js";

const NOW = Date.parse("2026-07-15T12:00:00Z");

test("task verdict buckets preserve warning variants", () => {
  assert.equal(matchesTaskVerdict("PASS", "PASS"), true);
  assert.equal(matchesTaskVerdict("PASS_WITH_WARNINGS", "WARN"), true);
  assert.equal(matchesTaskVerdict("BLOCKED", "WARN"), false);
  assert.equal(matchesTaskVerdict(null, "all"), true);
});

test("task time filters use explicit rolling windows", () => {
  assert.equal(
    matchesTaskTime("2026-07-14T12:00:00Z", TASK_TIME_FILTER.DAY, NOW),
    true,
  );
  assert.equal(
    matchesTaskTime("2026-07-14T11:59:59Z", TASK_TIME_FILTER.DAY, NOW),
    false,
  );
  assert.equal(
    matchesTaskTime("2026-07-08T12:00:00Z", TASK_TIME_FILTER.WEEK, NOW),
    true,
  );
  assert.equal(
    matchesTaskTime("not-a-date", TASK_TIME_FILTER.MONTH, NOW),
    false,
  );
  assert.equal(matchesTaskTime(null, TASK_TIME_FILTER.ALL, NOW), true);
});

test("task method filters keep unrecorded history explicit", () => {
  assert.equal(matchesTaskMethod("sanger", TASK_METHOD_FILTER.SANGER), true);
  assert.equal(
    matchesTaskMethod("short_read", TASK_METHOD_FILTER.LONG_READ),
    false,
  );
  assert.equal(matchesTaskMethod(null, TASK_METHOD_FILTER.UNKNOWN), true);
  assert.equal(matchesTaskMethod("legacy", TASK_METHOD_FILTER.UNKNOWN), true);
});

test("combined task filtering matches sequence, verdict, and time", () => {
  const rows = [
    {
      sequence: { name: "pUC19 clean" },
      status: {
        verdict: "PASS",
        createdAt: "2026-07-15T10:00:00Z",
        method: "sanger",
      },
    },
    {
      sequence: { name: "pUC19 variant" },
      status: {
        verdict: "PASS_WITH_WARNINGS",
        createdAt: "2026-07-10T10:00:00Z",
        method: "long_read",
      },
    },
    {
      sequence: { name: "backbone" },
      status: {
        verdict: "FAIL",
        createdAt: "2026-06-01T10:00:00Z",
        method: null,
      },
    },
  ];

  assert.deepEqual(
    filterTaskRows(rows, {
      query: "puc19",
      method: TASK_METHOD_FILTER.LONG_READ,
      time: TASK_TIME_FILTER.WEEK,
      verdict: "WARN",
      now: NOW,
    }),
    [rows[1]],
  );
});
