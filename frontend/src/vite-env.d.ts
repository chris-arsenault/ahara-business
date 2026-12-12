/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string;
  readonly VITE_ACCESS_API_BASE_URL: string;
  readonly VITE_OPS_API_BASE_URL: string;
  readonly VITE_APP_BASE_URL: string;
  readonly VITE_PRODUCT_NAME: string;
  readonly VITE_AUTH_ISSUER: string;
  readonly VITE_AUTH_DOMAIN: string;
  readonly VITE_COGNITO_CLIENT_ID: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
