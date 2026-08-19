import assert from "node:assert/strict";
import test from "node:test";

import { parseApiDate } from "../../web/lib/api-time.ts";

test("treats timezone-less API datetimes as UTC", () => {
  const parsed = parseApiDate("2026-08-18T02:50:51.851431");

  assert.equal(parsed.toISOString(), "2026-08-18T02:50:51.851Z");
  const now = Date.parse("2026-08-18T05:24:12Z");
  assert.equal(Math.floor((now - parsed.getTime()) / 3_600_000), 2);
});

test("preserves API datetimes that already include a timezone", () => {
  assert.equal(
    parseApiDate("2026-08-18T10:50:51.851+08:00").toISOString(),
    "2026-08-18T02:50:51.851Z",
  );
  assert.equal(
    parseApiDate("2026-08-18T02:50:51.851Z").toISOString(),
    "2026-08-18T02:50:51.851Z",
  );
});
