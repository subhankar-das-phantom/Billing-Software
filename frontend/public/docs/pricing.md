# Bharat Enterprise — Subscription Plans & Pricing (v2.13.0)

> Feature-gated SaaS tiers, transparent billing cycle discounts, and 14-day evaluation access.

Bharat Enterprise uses transparent, **module-based feature tiers**—without artificial monthly per-invoice or per-customer row caps.

---

## 1. Plan Pricing & Duration Matrix

| Billing Cycle | Discount | **Starter** | **Business** *(Popular)* | **Professional** |
| :--- | :---: | :---: | :---: | :---: |
| **Monthly (1 Month)** | 0% | ₹299 / mo | ₹499 / mo | ₹699 / mo |
| **Quarterly (3 Months)** | 5% | ₹852 *(₹284/mo)* | ₹1,422 *(₹474/mo)* | ₹1,992 *(₹664/mo)* |
| **Half-Yearly (6 Months)** | 10% | ₹1,615 *(₹269/mo)* | ₹2,695 *(₹449/mo)* | ₹3,775 *(₹629/mo)* |
| **Annual (12 Months)** | 20% | **₹2,870 *(₹239/mo)*** | **₹4,790 *(₹399/mo)*** | **₹6,710 *(₹559/mo)*** |

---

## 2. Feature Entitlement Matrix (`backend/saas/shared/features.ts`)

| Platform Capability | **Starter** | **Business** | **Professional** |
| :--- | :---: | :---: | :---: |
| Dashboard & Daily Summary | ✅ | ✅ | ✅ |
| Customer Directory & Product Catalog | ✅ | ✅ | ✅ |
| Create/Edit Invoices (CGST+SGST & IGST) | ✅ | ✅ | ✅ |
| Multi-Format Printing (A4 / Half-Sheet / 80mm / 58mm) | ✅ | ✅ | ✅ |
| Encrypted Public Share Links & A4 PDF / CSV / Excel | ✅ | ✅ | ✅ |
| Dual-Mode Multi-Batch + Expiry & FEFO Allocation | ✅ | ✅ | ✅ |
| Payments & Daily Collections | — | ✅ | ✅ |
| Credit Notes (w/ IGST Inheritance) & Customer Notes | — | ✅ | ✅ |
| Customer Khata Ledgers, Outstanding & Manual Entries | — | ✅ | ✅ |
| Suppliers, Inward Purchases & Purchase Reports | — | ✅ | ✅ |
| Immutable Inventory Movement Ledger | — | ✅ | ✅ |
| Employee Accounts & Granular RBAC Permissions | — | — | ✅ |
| Employee Analytics & Administrative Activity Logs | — | — | ✅ |
| Exact Slab-Wise GST Tax Reports (`CGST/SGST/IGST`) | — | — | ✅ |
| Advanced Business Reports & Inventory Intelligence | — | — | ✅ |

---

## 3. Evaluation & Onboarding

* **14-Day Free Trial**: Every new tenant receives full evaluation access with zero credit card required upfront.
* **Zero Data Loss Transition**: Subscribing or upgrading preserves all existing invoices, batch lots, suppliers, and customer ledgers cleanly.
* **Referral Rewards**: Share tenant referral codes from **Subscription → Referrals** to earn bonus free days when qualified businesses subscribe.
