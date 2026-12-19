# Bharat Enterprise — Payments & Collections (v2.13.0)

> Multi-mode receipt recording, invoice-linked & on-account khata settlements, printable vouchers, and daily cash/UPI closeouts.

Bharat Enterprise tracks every incoming customer payment and vendor settlement to maintain transparent daily cash flow and clean receivable reconciliation.

---

## 1. Supported Payment Channels

1. **UPI (Unified Payments Interface)**: Google Pay, PhonePe, Paytm, BHIM with UTR / Transaction Reference tracking.
2. **Bank Transfer (NEFT / RTGS / IMPS)**: Direct bank receipts with transaction reference metadata.
3. **Cheque / Demand Draft**: Cheque number, issuing bank, clearing dates, and status tracking.
4. **Cash**: Immediate counter settlements integrated directly into daily cash totals.

---

## 2. Settlement Workflows & Receipt Vouchers

* **Invoice-Linked Settlements**: Apply payments directly against specific open bills (`Unpaid` → `Partial` → `Paid`), atomically incrementing `paidAmount` and updating net dues across views and public share DTOs.
* **On-Account Khata Credits**: Record bulk lump-sum receipts directly onto a customer's running ledger when settling rolling balances across multiple past invoices.
* **Format-Aware Print Receipts & Closeouts**:
  * **Receipt Vouchers (`ReceiptDocument`)**: Printable on A4, A5, Thermal 80mm, or Thermal 58mm rolls.
  * **Daily Register Closeouts (`DailyCloseoutDocument`)**: End-of-day audit sheets breaking down collections across Cash, UPI, Bank Transfer, and Cheque.

---

## 3. Financial Auditability & Access Controls

* **Actor Attribution**: Every collection captures `recordedBy` (`Admin` or `Employee`) so managers can review shift-wise collections per staff member.
* **Destructive Action Safeguard**: Permanent payment deletions are restricted to `adminOnly`, ensuring counter staff cannot erase recorded financial entries.
