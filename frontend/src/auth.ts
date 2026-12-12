import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";
import { config as runtimeConfig } from "./config";

// Sign-in runs on the shared Ahara pool's managed login pages, so one sign-in
// (and its MFA) covers every Ahara app. The API checks the access token.

export type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; user: AuthUser }
  | { status: "error"; message: string };

export type AuthUser = {
  subject: string | null;
  email: string | null;
  username: string | null;
};

export type AuthClient = {
  getState: () => AuthState;
  subscribe: (listener: (state: AuthState) => void) => () => void;
  init: () => Promise<AuthState>;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
  getAccessToken: (request?: AccessTokenRequest) => Promise<string | undefined>;
};

export type AccessTokenRequest = Partial<{
  forceRefresh: boolean;
}>;

export type AuthSession = {
  accessToken: string;
  expired: boolean;
  claims: Record<string, unknown>;
};

export type AuthAdapter = {
  getSession: () => Promise<AuthSession | null>;
  refreshSession: () => Promise<AuthSession | null>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

export type UserManagerLike = Pick<
  UserManager,
  | "getUser"
  | "removeUser"
  | "signinRedirect"
  | "signinRedirectCallback"
  | "signinSilent"
>;

export type CreateAuthClientOptions = Partial<{
  adapter: AuthAdapter;
  config: typeof runtimeConfig;
}>;

class BrowserAuthClient implements AuthClient {
  private state: AuthState = { status: "loading" };
  private readonly listeners = new Set<(state: AuthState) => void>();
  private readonly adapter: AuthAdapter;

  constructor(adapter: AuthAdapter) {
    this.adapter = adapter;
  }

  getState() {
    return this.state;
  }

  subscribe(listener: (state: AuthState) => void) {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async init() {
    this.setState({ status: "loading" });
    try {
      const session = await this.adapter.getSession();
      this.setState(stateFromSession(session));
    } catch (error) {
      this.setState({ status: "error", message: authErrorMessage(error) });
    }
    return this.state;
  }

  signIn() {
    return this.adapter.signIn();
  }

  async logout() {
    this.setState({ status: "signed-out" });
    await this.adapter.signOut();
  }

  async getAccessToken(request: AccessTokenRequest = {}) {
    if (this.state.status !== "signed-in") {
      return undefined;
    }

    try {
      const session = request.forceRefresh
        ? await this.adapter.refreshSession()
        : await this.adapter.getSession();
      const state = stateFromSession(session);
      this.setState(state);
      return state.status === "signed-in" ? session?.accessToken : undefined;
    } catch {
      this.setState({ status: "signed-out" });
      return undefined;
    }
  }

  private setState(state: AuthState) {
    this.state = state;
    this.listeners.forEach((listener) => listener(state));
  }
}

export function createAuthClient(
  options?: CreateAuthClientOptions,
): AuthClient {
  const adapter =
    options?.adapter ??
    createOidcAdapter(
      createUserManager(options?.config ?? runtimeConfig),
      options?.config ?? runtimeConfig,
    );
  return new BrowserAuthClient(adapter);
}

const siteRoot = () => `${window.location.origin}/`;

function createUserManager(cfg: typeof runtimeConfig) {
  return new UserManager({
    authority: requiredConfig(cfg.authIssuer, "authIssuer"),
    client_id: requiredConfig(cfg.cognitoClientId, "cognitoClientId"),
    redirect_uri: siteRoot(),
    response_type: "code",
    scope: "openid email profile",
    userStore: new WebStorageStateStore({ store: window.localStorage }),
    automaticSilentRenew: true,
  });
}

// The pool redirects back to the site root with code (or error) and state.
// The state carries the path the person started from.
export function createOidcAdapter(
  users: UserManagerLike,
  cfg: Pick<typeof runtimeConfig, "authDomain" | "cognitoClientId">,
): AuthAdapter {
  let callback: Promise<User> | undefined;

  const completeSignIn = async () => {
    try {
      const user = await users.signinRedirectCallback();
      window.history.replaceState(null, "", returnPath(user.state));
      return user;
    } catch (error) {
      window.history.replaceState(null, "", "/");
      throw error;
    }
  };

  const storedUser = async () => {
    const user = await users.getUser();
    if (!user || !user.expired) return user;
    return users.signinSilent().catch(() => null);
  };

  return {
    // Concurrent loads during the redirect share one code exchange.
    getSession: async () => {
      if (isSignInCallback()) {
        callback ??= completeSignIn().finally(() => {
          callback = undefined;
        });
        return sessionFromUser(await callback);
      }
      return sessionFromUser(await storedUser());
    },
    refreshSession: async () => sessionFromUser(await users.signinSilent()),
    signIn: () =>
      users.signinRedirect({
        state: `${window.location.pathname}${window.location.search}`,
      }),
    signOut: async () => {
      await users.removeUser();
      const logout = new URL(
        `https://${requiredConfig(cfg.authDomain, "authDomain")}/logout`,
      );
      logout.searchParams.set("client_id", cfg.cognitoClientId);
      logout.searchParams.set("logout_uri", siteRoot());
      window.location.assign(logout.toString());
    },
  };
}

function isSignInCallback() {
  const params = new URLSearchParams(window.location.search);
  return params.has("state") && (params.has("code") || params.has("error"));
}

function returnPath(state: unknown) {
  return typeof state === "string" && state.startsWith("/") ? state : "/";
}

function sessionFromUser(user: User | null): AuthSession | null {
  if (!user) {
    return null;
  }
  return {
    accessToken: user.access_token,
    expired: user.expired ?? false,
    claims: user.profile as Record<string, unknown>,
  };
}

function stateFromSession(session: AuthSession | null): AuthState {
  if (!session?.accessToken || session.expired) {
    return { status: "signed-out" };
  }

  const claims = session.claims;
  return {
    status: "signed-in",
    user: {
      subject: stringClaim(claims.sub),
      email: stringClaim(claims.email),
      username: stringClaim(claims["cognito:username"] ?? claims.name),
    },
  };
}

function authErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "authentication failed";
}

function requiredConfig(value: string, key: string) {
  if (!value) {
    throw new Error(`${key} is required`);
  }
  return value;
}

function stringClaim(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}
