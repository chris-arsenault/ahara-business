/* eslint-disable max-lines-per-function */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "oidc-client-ts";
import {
  createAuthClient,
  createOidcAdapter,
  type AuthSession,
  type AuthState,
  type UserManagerLike,
} from "./auth";

class FakeAdapter {
  session: AuthSession | null = null;
  signedOut = false;
  signInCount = 0;
  getSessionError?: Error;
  refreshCount = 0;

  async getSession() {
    if (this.getSessionError) {
      throw this.getSessionError;
    }
    return this.session;
  }

  async refreshSession() {
    this.refreshCount += 1;
    return this.session;
  }

  async signIn() {
    this.signInCount += 1;
  }

  async signOut() {
    this.signedOut = true;
    this.session = null;
  }
}

function session(
  accessToken: string,
  claims: Record<string, unknown>,
  expired = false,
): AuthSession {
  return { accessToken, claims, expired };
}

describe("auth client", () => {
  it("starts in loading state", () => {
    const client = createAuthClient({ adapter: new FakeAdapter() });

    expect(client.getState()).toEqual({ status: "loading" });
  });

  it("resolves signed-out state without a stored user", async () => {
    const client = createAuthClient({ adapter: new FakeAdapter() });

    await client.init();

    expect(client.getState()).toEqual({ status: "signed-out" });
    await expect(client.getAccessToken()).resolves.toBeUndefined();
  });

  it("resolves signed-in state and exposes the access token", async () => {
    const adapter = new FakeAdapter();
    adapter.session = session("access-token", {
      sub: "user-sub",
      email: "chris@example.test",
      "cognito:username": "chris",
    });
    const client = createAuthClient({ adapter });

    await client.init();

    expect(client.getState()).toEqual<AuthState>({
      status: "signed-in",
      user: {
        subject: "user-sub",
        email: "chris@example.test",
        username: "chris",
      },
    });
    await expect(client.getAccessToken()).resolves.toBe("access-token");
  });

  it("treats expired sessions as signed out", async () => {
    const adapter = new FakeAdapter();
    adapter.session = session("expired-token", { sub: "user-sub" }, true);
    const client = createAuthClient({ adapter });

    await client.init();

    expect(client.getState()).toEqual({ status: "signed-out" });
    await expect(client.getAccessToken()).resolves.toBeUndefined();
  });

  it("starts the managed-login redirect", async () => {
    const adapter = new FakeAdapter();
    const client = createAuthClient({ adapter });

    await client.init();
    await client.signIn();

    expect(adapter.signInCount).toBe(1);
  });

  it("clears local state on logout", async () => {
    const adapter = new FakeAdapter();
    adapter.session = session("access-token", { sub: "user-sub" });
    const client = createAuthClient({ adapter });

    await client.init();
    await client.logout();

    expect(adapter.signedOut).toBe(true);
    expect(client.getState()).toEqual({ status: "signed-out" });
    await expect(client.getAccessToken()).resolves.toBeUndefined();
  });

  it("surfaces sign-in errors as renderable state", async () => {
    const adapter = new FakeAdapter();
    adapter.getSessionError = new Error("access denied");
    const client = createAuthClient({ adapter });

    await client.init();

    expect(client.getState()).toEqual({
      status: "error",
      message: "access denied",
    });
  });

  it("can force-refresh the session before returning an access token", async () => {
    const adapter = new FakeAdapter();
    adapter.session = session("old-access-token", {
      sub: "user-sub",
      "cognito:username": "chris",
    });
    const client = createAuthClient({ adapter });

    await client.init();
    adapter.session = session("refreshed-access-token", {
      sub: "user-sub",
      "cognito:username": "chris",
    });

    await expect(client.getAccessToken({ forceRefresh: true })).resolves.toBe(
      "refreshed-access-token",
    );
    expect(adapter.refreshCount).toBe(1);
    expect(client.getState()).toEqual<AuthState>({
      status: "signed-in",
      user: { subject: "user-sub", email: null, username: "chris" },
    });
  });
});

function oidcUser(accessToken: string, expired = false, state?: unknown) {
  return {
    access_token: accessToken,
    expired,
    profile: { sub: "user-sub", "cognito:username": "chris" },
    state,
  } as unknown as User;
}

function fakeUserManager(overrides: Partial<UserManagerLike> = {}) {
  return {
    getUser: vi.fn(async () => null),
    removeUser: vi.fn(async () => undefined),
    signinRedirect: vi.fn(async () => undefined),
    signinRedirectCallback: vi.fn(async () => oidcUser("callback-token")),
    signinSilent: vi.fn(async () => oidcUser("renewed-token")),
    ...overrides,
  } satisfies UserManagerLike;
}

const authConfig = { authDomain: "auth.example.test", cognitoClientId: "c1" };

describe("managed login adapter", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
    vi.restoreAllMocks();
  });

  it("finishes the redirect once and returns to the starting path", async () => {
    window.history.replaceState(null, "", "/?code=abc&state=xyz");
    const users = fakeUserManager({
      signinRedirectCallback: vi.fn(async () =>
        oidcUser("callback-token", false, "/mail?folder=sent"),
      ),
    });
    const adapter = createOidcAdapter(users, authConfig);

    const [first, second] = await Promise.all([
      adapter.getSession(),
      adapter.getSession(),
    ]);

    expect(first?.accessToken).toBe("callback-token");
    expect(second?.accessToken).toBe("callback-token");
    expect(users.signinRedirectCallback).toHaveBeenCalledTimes(1);
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      "/mail?folder=sent",
    );
  });

  it("clears a failed redirect from the address bar", async () => {
    window.history.replaceState(null, "", "/?error=access_denied&state=xyz");
    const users = fakeUserManager({
      signinRedirectCallback: vi.fn(async () => {
        throw new Error("access denied");
      }),
    });
    const adapter = createOidcAdapter(users, authConfig);

    await expect(adapter.getSession()).rejects.toThrow("access denied");
    expect(window.location.search).toBe("");
  });

  it("renews an expired stored user through its refresh token", async () => {
    const users = fakeUserManager({
      getUser: vi.fn(async () => oidcUser("stale-token", true)),
    });
    const adapter = createOidcAdapter(users, authConfig);

    await expect(adapter.getSession()).resolves.toMatchObject({
      accessToken: "renewed-token",
    });
  });

  it("signs out when renewal fails", async () => {
    const users = fakeUserManager({
      getUser: vi.fn(async () => oidcUser("stale-token", true)),
      signinSilent: vi.fn(async () => {
        throw new Error("refresh token expired");
      }),
    });
    const adapter = createOidcAdapter(users, authConfig);

    await expect(adapter.getSession()).resolves.toBeNull();
  });

  it("carries the current path through the sign-in state", async () => {
    window.history.replaceState(null, "", "/mail?folder=sent");
    const users = fakeUserManager();
    const adapter = createOidcAdapter(users, authConfig);

    await adapter.signIn();

    expect(users.signinRedirect).toHaveBeenCalledWith({
      state: "/mail?folder=sent",
    });
  });

  it("removes the user and leaves through the pool's logout page", async () => {
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({
      ...window.location,
      origin: "https://mail.example.test",
      assign,
    });
    const users = fakeUserManager();
    const adapter = createOidcAdapter(users, authConfig);

    await adapter.signOut();

    expect(users.removeUser).toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(
      "https://auth.example.test/logout?client_id=c1&logout_uri=https%3A%2F%2Fmail.example.test%2F",
    );
  });
});
