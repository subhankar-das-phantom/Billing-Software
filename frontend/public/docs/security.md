# Bharat Enterprise — Security, Architecture & Data Protection (v2.13.0)

> Cookie-only `httpOnly` JWT sessions, strict `tenantId` isolation, granular RBAC, anti-abuse guards, and encrypted public invoice sharing.

Bharat Enterprise is engineered with defense-in-depth protections covering session credentials, multi-tenant boundaries, input sanitization, and customer-shared documents.

---

## 1. Cookie-Only Client Authentication & Session Security (v2.11.0+)

* **HTTP-Only Cookie Transport**: Authentication endpoints (`/api/auth/login`, `/api/auth/register`, `/api/auth/employee/login`) issue signed JWTs exclusively inside `httpOnly`, `secure`, `sameSite` cookies transmitted automatically via `withCredentials: true`.
* **Zero Client Token Exposure**: API JSON login responses omit raw token strings, the React SPA persists zero JWT tokens in `localStorage` or `Authorization` headers, and real-time Server-Sent Events (`/api/stock-events`) authenticate natively via cookies without exposing `?token=` query parameters.
* **Password Standards**: Passwords are hashed using `bcryptjs` (10+ salt rounds) and enforce an 8-character minimum alphanumeric complexity requirement (`/^(?=.*[a-zA-Z])(?=.*\d)/`). Plaintext passwords are never logged or returned.

---

## 2. CSRF Defense, Request Limits & Signup Protection

* **Origin & Custom Header Verification**: Mutating routes enforce `verifyRequestOrigin` validation alongside browser Same-Origin policies and `X-Requested-With: XMLHttpRequest` request headers.
* **Anti-Abuse Registration Controls**: Signup routes enforce a strict `registerLimiter` (5 req/hr prod), an off-screen honeypot trap field, $O(1)$ disposable/burner email domain blocking, `ALLOW_PUBLIC_REGISTRATION` operational toggle, and optional `REGISTRATION_SECRET` invite validation.
* **DoS Payload & Query Bounds**: Request bodies are capped at `1mb` (HTTP 413 on excess), all list endpoints clamp pagination bounds (`Math.min(100, Math.max(1, limit))`), and production error handlers redact raw stack traces.

---

## 3. Multi-Tenant Boundary & Granular RBAC

* **Server-Derived `tenantId` Enforcement**: Every query, update, aggregation, and export scopes strictly by `tenantId` extracted from the authenticated user/session context—never from request params or bodies.
* **Admin vs. Employee RBAC**: Destructive hard-deletes (`DELETE /api/payments/:id`, `/api/customers/:id`, `/api/products/:id`), subscription governance, and employee provisioning are locked to `adminOnly`, while staff accounts operate strictly within assigned module switches (`invoices.create`, `invoices.edit`, `customers.view`, etc.) logged to immutable activity audits.

---

## 4. Network Headers & Public Share Cryptographic Hygiene

* **Security Headers**: Strict `Content-Security-Policy` (CSP), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security` (HSTS), and CORS protections.
* **Encrypted Public Share Tokens**: Invoice sharing uses AES-256-GCM authenticated encryption driven by a dedicated `SHARE_TOKEN_SECRET` and indexed by unique SHA-256 token hashes.
* **Public Privacy & Crawler Isolation**: Customer share routes enforce `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: private, no-store`, and sanitized DTO projections (`serializePublicInvoice` + `adaptPublicDTOToPDFInvoice`) so internal IDs, tenant refs, and purchase costs never leave the server.
