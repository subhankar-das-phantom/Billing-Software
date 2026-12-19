# Bharat Enterprise — Privacy Policy

> Authoritative Privacy Policy summary for Bharat Enterprise Billing System detailing data collection, HTTP-only cookie isolation, tenant separation, and user export controls. Effective Date: September 2, 2026 (Version 2.0.0).

---

## 1. Introduction

Welcome to **Bharat Enterprise Billing System** ("Platform", "we", "us", or "our"). We are a cloud-based, multi-tenant billing, dual-mode batch inventory, purchasing, and khata management platform built for Indian wholesale distributors, medical stockists, retailers, and commercial enterprises.

This Privacy Policy explains what operational and personal information we collect, how it is protected inside isolated tenant workspaces, and what rights Administrators hold over their business data.

---

## 2. Information We Collect & Process

We process only information required to deliver invoicing, stock control, customer ledgers, and SaaS account security:

* **Account & Authentication Data**: Full name, email address, phone number, registered firm name/address, and cryptographically hashed passwords (`bcryptjs`; never stored in plaintext).
* **Customer & Ledger Records**: Party names, delivery/billing addresses, phone/email contact data, GSTIN, Drug License (`DL`) metadata, running receivable balances, and manual adjustments.
* **Supplier, Batch & Procurement Data**: Vendor identities, GSTIN, state codes, inward purchase bills, SKU catalogs, batch lot numbers, expiration dates, MRPs, and immutable `StockMovement` logs.
* **Invoices, Tax & Payment Records**: Intra-state CGST/SGST and inter-state IGST tax invoices, Credit Notes, itemized rates/discounts, customer payment receipt logs (Cash, UPI, Bank, Cheque reference metadata), and encrypted share tokens.
* **Staff & Audit Logs**: Staff usernames, RBAC permissions, and activity audit trails attributing create/edit/cancel actions.
* **Subscription & Referral Data**: Active tier (`Starter`, `Business`, `Professional`), billing cycle, referral attribution/bonus days, and support/payment verification metadata.

---

## 3. Authentication Cookies & Browser Storage Handling

* **HTTP-Only Session Cookies**: Authenticated sessions store signed credentials inside strictly sandboxed `httpOnly`, `secure`, `sameSite` browser cookies isolated from JavaScript access to prevent XSS credential extraction.
* **Client UI Preferences**: Non-sensitive UI preferences (such as dark/light mode, print defaults, and Frame-0 display hydration) may be persisted cleanly in browser storage without storing raw secret tokens.
* **Zero Ad Trackers**: We do **not** deploy third-party advertising cookies, retargeting pixels, or behavioral trackers.

---

## 4. Data Protection & Strict Tenant Isolation

* **Logical `tenantId` Separation**: Every tenant's invoices, batches, customers, and financial records are isolated by indexed `tenantId` keys and inaccessible across organizations.
* **Zero Commercial Sale**: We never sell, rent, or broker tenant data, customer registries, or transaction volumes to advertisers or data brokers.
* **Public Shared Links**: Shared customer invoice URLs use encrypted non-indexed links (`noindex, nofollow, noarchive`, `private, no-store`) and strip internal costs, margins, and database IDs.
* **Transport Encryption**: Traffic between browsers, APIs, and database clusters is encrypted via TLS 1.2 / TLS 1.3.

---

## 5. Data Ownership, Exports & Account Deletion

* **100% Data Ownership & Portability**: Tenants retain complete ownership of their commercial data and can export invoices, GST reports, inventory books, and ledger statements in PDF, Excel (`.xlsx`), and CSV formats at any time.
* **Rectification & Purging**: Organization Administrators may update tenant records in-app or request permanent tenant deletion by contacting `support.bharatenterprise@gmail.com`.
