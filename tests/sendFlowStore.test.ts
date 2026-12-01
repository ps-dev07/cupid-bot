import test from "node:test";
import assert from "node:assert/strict";
import { SqliteDatabase } from "../src/db/sqlite";
import { createTempDbPath } from "./helpers";
import { createFlow, getFlow, updateFlow, deleteFlow } from "../src/services/sendFlowStore";

test("send flow lifecycle", () => {
  const db = new SqliteDatabase(createTempDbPath());
  const flow = createFlow(db, "flow-1", "user-1", "guild-1");
  assert.equal(flow.userId, "user-1");

  const updated = updateFlow(db, flow.flowId, { giftType: "flowers" });
  assert.ok(updated);
  assert.equal(updated?.state.giftType, "flowers");

  const fetched = getFlow(db, flow.flowId);
  assert.ok(fetched);
  assert.equal(fetched?.state.giftType, "flowers");

  deleteFlow(db, flow.flowId);
  const gone = getFlow(db, flow.flowId);
  assert.equal(gone, null);

  db.close();
});
