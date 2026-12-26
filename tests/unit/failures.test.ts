import { expect, test } from "vitest";
import { parseFailingTests } from "../../src/core/failures.ts";

test.each([
  ["TAP", "ok 1 - fine\nnot ok 2 - adds numbers\n", ["adds numbers"]],
  ["node:test", "✔ fine (0.1ms)\n✖ adds numbers (0.52ms)\n", ["adds numbers"]],
  ["pytest", "FAILED test_a.py::test_b - assert 1 == 2\n", ["test_a.py::test_b"]],
  ["go", "--- FAIL: TestA (0.00s)\n    a_test.go:9: want 1\nFAIL\n", ["TestA"]],
  ["jest", "  ● cart › adds\n", ["cart › adds"]],
  ["vitest", "\u001b[31m FAIL \u001b[39m a.test.ts > cart > adds\n", ["a.test.ts > cart > adds"]],
  ["unknown", "something broke\n", []],
])("reads %s output", (_runner, output, expected) => {
  expect(parseFailingTests(output)).toEqual(expected);
});
