import { describe, expect, test } from "bun:test";
import { extractCategory } from "../server/classification";

const allowed = new Set(["Delivery", "Payment", "Returns"]);

describe("category extraction", () => {
	test("accepts an allowed plain label or JSON field", () => {
		expect(extractCategory(" Delivery ", allowed)).toBe("Delivery");
		expect(extractCategory('{"category":"Payment"}', allowed)).toBe("Payment");
		expect(
			extractCategory('```json\n{"category":"Returns"}\n```', allowed),
		).toBe("Returns");
	});

	test("rejects unrecognized or ambiguous answers", () => {
		expect(extractCategory("Shipping", allowed)).toBeUndefined();
		expect(
			extractCategory('{"first":"Delivery","second":"Payment"}', allowed),
		).toBeUndefined();
	});
});
