/* eslint-disable sonarjs/void-use */
import { useEffect, useMemo, useState } from "react";
import { WorkspaceNavigation } from "./workspaceNavigation";
import { AppMark } from "./appMark";
import { WorkspaceView, type ActiveView, type AppApi } from "./appWorkspace";
import { createApiClient } from "./api";
import { createAuthClient, type AuthClient, type AuthState } from "./auth";
import { config } from "./config";
import { SignInScreen } from "./signInScreen";

type AppProps = Partial<{
  authClient: AuthClient;
  apiClient: AppApi;
}>;

export function App({ authClient: injectedAuth, apiClient }: AppProps) {
  const authClient = useMemo(
    () => injectedAuth ?? createAuthClient(),
    [injectedAuth],
  );
  const [authState, setAuthState] = useState<AuthState>(authClient.getState());
  const [activeView, setActiveView] = useState<ActiveView>("mailbox");
  const appApiClient = useMemo<AppApi>(
    () =>
      apiClient ??
      createApiClient({
        getAccessToken: (request) => authClient.getAccessToken(request),
      }),
    [apiClient, authClient],
  );

  useEffect(() => {
    const unsubscribe = authClient.subscribe(setAuthState);
    void authClient.init();
    return unsubscribe;
  }, [authClient]);

  if (authState.status === "loading") {
    return (
      <main className="auth-screen" aria-busy="true">
        <AppMark className="auth-mark" size={50} />
        <p>{config.productName}</p>
        <h1>Loading</h1>
      </main>
    );
  }

  if (authState.status === "signed-out" || authState.status === "error") {
    return (
      <SignInScreen
        key={authState.status}
        authClient={authClient}
        initialErrorMessage={
          authState.status === "error" ? authState.message : null
        }
        productName={config.productName}
      />
    );
  }

  return (
    <main className="app-layout">
      <WorkspaceNavigation
        active={activeView}
        onSelect={setActiveView}
        productName={config.productName}
        account={authState.user.email ?? authState.user.username ?? "Signed in"}
        onLogout={() => {
          authClient.logout().catch((error: unknown) => console.error(error));
        }}
      />
      <section className="workspace">
        <WorkspaceView activeView={activeView} apiClient={appApiClient} />
      </section>
    </main>
  );
}

export default App;
