# Bharat Enterprise — SaaS Multi-Tenancy & Subscriptions (v2.13.0)

> Tenant lifecycle states, write-access gating, zero-CLS banner hydration, payment activation, and referral extensions.

Bharat Enterprise operates as a multi-tenant Software-as-a-Service (SaaS) platform enforcing plan entitlements and lifecycle states consistently across both backend middleware and frontend guards.

---

## 1. Tenant Lifecycle & Statuses

| Status | Description | Read / Export Access | Write Access |
| :--- | :--- | :---: | :---: |
| **`trial`** | Initial 14-day evaluation period (`defaultTrialDays`) with full trial access. | Allowed | Allowed |
| **`active`** | Active paid subscription tier (Starter, Business, or Professional). | Allowed | Allowed |
| **`grace`** | Buffer window after subscription expiry displaying non-intrusive status banners. | Allowed | Allowed *(Warning displayed)* |
| **`expired`** | Subscription lapsed beyond the grace window. | Allowed | **Blocked** (`403 WRITE_ACCESS_LOCKED`) |
| **`suspended`** | Workspace disabled due to administrative or Terms violation. | Blocked | Blocked |

---

## 2. Write-Access Gating (`checkWriteAccess`)

All mutating HTTP operations (`POST`, `PUT`, `DELETE`, `PATCH`) verify tenant subscription status server-side:

* **Non-Blocking Reads & Historical Exports**: Expired tenants retain full read and export rights for historical invoices, customer khata statements, inventory lists, and GST data (`GET` routes stay accessible).
* **Frame-0 UI Synchronization**: Active subscription state (`cached_subscription`) pre-hydrates synchronously from `localStorage`, while banners and dialogs animate via compositor-only `opacity`/`transform` transitions with zero Cumulative Layout Shift (CLS).

---

## 3. Upgrades, Gateways & Referral Credits

* **Upgrades & Renewals**: Subscriptions support backend Razorpay order/verification endpoints (`POST /api/subscription/checkout`, `POST /api/subscription/verify`) as well as direct account upgrade/renewal coordination through `support.bharatenterprise@gmail.com` from **Subscription**.
* **Enterprise Referrals**: Qualified referrals credit free subscription bonus days (`FREE_DAYS` adjustments up to configured policy ceilings) automatically onto the referring tenant's active term.
