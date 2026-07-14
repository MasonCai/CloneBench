// Pure filters for the saved verification-task workspace. These operate only
// on persisted summary metadata; they do not inspect sequence or read content.

export const TASK_TIME_FILTER = Object.freeze({
  ALL: "all",
  DAY: "day",
  WEEK: "week",
  MONTH: "month",
});

export const TASK_METHOD_FILTER = Object.freeze({
  ALL: "all",
  LONG_READ: "long_read",
  SANGER: "sanger",
  SHORT_READ: "short_read",
  UNKNOWN: "unknown",
});

/** @typedef {"all" | "day" | "week" | "month"} TaskTimeFilter */

const TIME_WINDOWS_MS = Object.freeze({
  [TASK_TIME_FILTER.DAY]: 24 * 60 * 60 * 1000,
  [TASK_TIME_FILTER.WEEK]: 7 * 24 * 60 * 60 * 1000,
  [TASK_TIME_FILTER.MONTH]: 30 * 24 * 60 * 60 * 1000,
});

export const matchesTaskVerdict = (verdict, filter) => {
  if (filter === "all") return true;
  if (filter === "WARN") {
    return verdict != null && !["PASS", "FAIL", "BLOCKED"].includes(verdict);
  }
  return verdict === filter;
};

export const matchesTaskMethod = (method, filter) => {
  if (filter === TASK_METHOD_FILTER.ALL) return true;
  if (filter === TASK_METHOD_FILTER.UNKNOWN) {
    return !["sanger", "short_read", "long_read"].includes(method);
  }
  return method === filter;
};

/**
 * @param {string | null | undefined} createdAt
 * @param {TaskTimeFilter} filter
 * @param {number} [now]
 */
export const matchesTaskTime = (createdAt, filter, now = Date.now()) => {
  if (filter === TASK_TIME_FILTER.ALL) return true;
  const windowMs = TIME_WINDOWS_MS[filter];
  const timestamp = Date.parse(createdAt ?? "");
  if (!windowMs || !Number.isFinite(timestamp) || !Number.isFinite(now)) {
    return false;
  }
  return timestamp >= now - windowMs;
};

/**
 * @template T
 * @param {T[]} rows
 * @param {{method?: string, query?: string, time?: TaskTimeFilter, verdict?: string, now?: number}} [options]
 * @returns {T[]}
 */
export const filterTaskRows = (
  rows,
  {
    method = TASK_METHOD_FILTER.ALL,
    query = "",
    time = TASK_TIME_FILTER.ALL,
    verdict = "all",
    now,
  } = {},
) => {
  const normalized = String(query).trim().toLocaleLowerCase();
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    if (!matchesTaskVerdict(row?.status?.verdict ?? null, verdict)) {
      return false;
    }
    if (!matchesTaskTime(row?.status?.createdAt ?? null, time, now)) {
      return false;
    }
    if (!matchesTaskMethod(row?.status?.method ?? null, method)) return false;
    if (!normalized) return true;
    return String(row?.sequence?.name ?? "")
      .toLocaleLowerCase()
      .includes(normalized);
  });
};
