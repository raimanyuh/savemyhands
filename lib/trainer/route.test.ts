import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser } }) }));
import { proxy } from "@/proxy";

describe("Trainer route sign-in boundary", () => {
  beforeEach(() => vi.clearAllMocks());
  it("uses the existing dashboard gate for a signed-out trainer visitor", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const response = await proxy(new NextRequest("http://localhost:3001/dashboard/trainer"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3001/login");
  });
  it("allows a signed-in visitor through without a separate trainer database", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "trainer-user" } } });
    const response = await proxy(new NextRequest("http://localhost:3001/dashboard/trainer"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});
