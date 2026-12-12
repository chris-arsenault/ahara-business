import { useState } from "react";
import { AlertCircle, LogIn } from "lucide-react";
import { AppMark } from "./appMark";
import type { AuthClient } from "./auth";

// Sign-in, MFA and MFA enrollment run on the shared Ahara managed login pages.
export function SignInScreen({
  authClient,
  initialErrorMessage,
  productName,
}: {
  authClient: AuthClient;
  initialErrorMessage: string | null;
  productName: string;
}) {
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialErrorMessage,
  );
  const [redirecting, setRedirecting] = useState(false);

  async function handleSignIn() {
    setErrorMessage(null);
    setRedirecting(true);
    try {
      await authClient.signIn();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to start sign in",
      );
      setRedirecting(false);
    }
  }

  return (
    <main className="auth-screen">
      <AppMark className="auth-mark" size={50} />
      <p>{productName}</p>
      <h1>Sign in</h1>
      <div className="auth-form">
        {errorMessage ? (
          <p className="auth-error" role="alert">
            <AlertCircle aria-hidden="true" size={16} />
            {errorMessage}
          </p>
        ) : null}
        <button
          className="primary-button"
          disabled={redirecting}
          type="button"
          onClick={handleSignIn}
        >
          <LogIn aria-hidden="true" size={18} />
          Sign in
        </button>
      </div>
    </main>
  );
}
