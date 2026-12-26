import assert from "node:assert/strict";
import { test } from "node:test";
import { countdown, shipping } from "./cart.js";

// The boundary (exactly 500) is deliberately untested.
test("charges shipping for small carts", () => assert.equal(shipping(100), 40));
test("ships large carts for free", () => assert.equal(shipping(900), 0));
test("counts down to one", () => assert.deepEqual(countdown(3), [3, 2, 1]));
