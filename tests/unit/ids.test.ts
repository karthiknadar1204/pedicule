import { describe, expect, test } from "bun:test";
import { parseProjectId, parseUserId } from "../../src/lib/domain/ids";

describe("identifier boundaries", () => {
  test("accepts opaque auth IDs and project UUIDs", () => {
    expect<string>(parseUserId("auth_user-123")).toBe("auth_user-123");
    expect<string>(parseProjectId("da5b22f9-cc0c-4334-a1d2-42f722b0cbf5")).toBe("da5b22f9-cc0c-4334-a1d2-42f722b0cbf5");
  });

  test("rejects missing identity and malformed project IDs", () => {
    for (const value of ["", " ", null, 42, "owner@example.com"]) {
      expect(() => parseUserId(value)).toThrow();
    }
    for (const value of ["auth_user-123", "", null, {}]) {
      expect(() => parseProjectId(value)).toThrow();
    }
  });
});
