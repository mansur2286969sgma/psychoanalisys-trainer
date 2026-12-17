import test from "node:test";
import assert from "node:assert/strict";
import { resolveViewRole } from "../src/lib/viewRole.ts";

test("only an administrator can switch the visible role", () => {
  assert.equal(resolveViewRole("admin", "student"), "student");
  assert.equal(resolveViewRole("admin", "teacher"), "teacher");
  assert.equal(resolveViewRole("student", "teacher"), "student");
  assert.equal(resolveViewRole("student", null), "student");
});
