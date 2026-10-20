# 🌾 Nawaz Traders ERP — Official Handover & Operations Guide

Welcome to the **Nawaz Traders Grain Trading & Retail ERP** system. This document serves as the official project handover package for the business owner. It outlines everything you need to know to access, operate, secure, and maintain your ERP system.

---

## 🔑 1. Master Owner Credentials & First Login

| Property | Details |
| :--- | :--- |
| **System URL (Local/LAN)** | `http://localhost:3000` (or your production domain/IP) |
| **Default Username** | `owner` |
| **Default Password** | `owner123` |
| **Account Role** | `OWNER` (Full System Administration & Financial Control) |

> [!CAUTION]
> **IMMEDIATE ACTION REQUIRED ON FIRST LOGIN:**
> 1. Log in with the default credentials above.
> 2. Navigate to **Settings** (`/settings?tab=profile`) or click your avatar in the top right.
> 3. Update your **Full Name**, **Phone Number**, and set a **strong, private password**.

---

## 🚀 2. Initial Setup: Getting Started in 5 Steps

Before logging daily transactions, complete this 5-step initial setup:

```mermaid
graph LR
    A["1. Godowns & Storage"] --> B["2. Vehicles & Fleet"]
    B --> C["3. Commodities & Rates"]
    C --> D["4. Parties & Farmers"]
    D --> E["5. Staff & User Roles"]
```

### Step 1: Add Godowns (`/godowns`)
- Register your central mandi warehouse, storage sheds, or godown locations.
- Set their maximum storage capacity in Quintals/Metric Tonnes.

### Step 2: Register Fleet Vehicles (`/vehicles`)
- Add your commercial vehicles (Tractors, Trucks, Pickups, e.g., `UP64AB1234`).
- Record initial odometer readings and insurance/fitness due dates.

### Step 3: Verify Crops & Commodities
- Check your standard trading crops: Paddy (Dhan), Wheat (Gehu), Gram (Chana), Maize, Mustard.
- Standard measurement units (`KG`, `Quintal`, `Tonne`) are pre-configured.

### Step 4: Register Primary Parties (`/parties` & `/farmers`)
- Add your frequent Farmers, Rice Mill buyers, and Diesel Pump vendors.
- Enter any existing opening balances (Payable or Receivable) so ledgers start accurately.

### Step 5: Invite Staff with Restricted Roles (`/settings?tab=users`)
As the **Owner**, you have exclusive permission to create logins for your team:
- **Manager**: Oversees Mandi procurement, weighments, and dispatches.
- **Accountant**: Financial vouchers, payments, receipts, and daybook.
- **Operator**: Fast data entry for daily weight slips and farmer receipts.
- **Driver**: Mobile portal to view assigned trips and diesel allowances.

---

## 🏛️ 3. Daily Operations Cheat Sheet

### 🌾 Mandi & Farmer Procurement (`/purchases`)
- **Weighbridge Integration**: Enter gross weight and tare weight to calculate net weight automatically.
- **Deductions**: Auto-deduct moisture, dust/kachra, or gunny bag allowance.
- **Labour & Palledari**: Apply per-bag, per-quintal, or flat unloading charges.
- **Advance Settlement**: Deduct previous cash advances before issuing final payment slips.
- **Printable Vouchers**: Print thermal or A4 purchase parchi for farmers on the spot.

### 🚛 Dispatches & Mill Sales (`/sales`)
- Record sales to Rice Mills and wholesale traders.
- Automatic inventory deduction (`SALE_OUT`) from the designated godown.
- Direct posting to customer running ledger with GST/Tax calculation.

### ⛽ Diesel & Vehicle Management (`/vehicles`)
- Issue diesel slips against partnered petrol pumps.
- The pump vendor's ledger is automatically credited, while trip mileage and vehicle maintenance costs are logged.

### 🛒 Kirana & Retail POS (`/kirana`)
- Barcode scanning & quick bill checkout for grocery items.
- Inward mandi stock purchase register with Mandi Shulk tax recording.

### 👥 Staff Attendance & Payroll (`/employees`)
- Daily Present/Absent/Half-Day marking.
- Salary advance requests with Owner approval workflow.
- Monthly payroll auto-calculation based on base salary minus advances taken.

### 📊 Reports & Financial Health (`/reports`)
- **Profit & Loss Statement**: Real-time gross and net profit analysis.
- **Daybook / Cashbook**: Daily cash inflow and outflow tracking.
- **Balance Sheet & Ledgers**: Outstanding balances for all farmers, mills, and vendors.

### ⚖️ Compliance & Tax Reminders (`/compliance`)
- Track expiration dates for Dharmakanta / counter scale stamping certificates.
- Mandi Samiti trade license renewal alerts.
- Commercial vehicle fitness & road tax reminders.

---

## 🛡️ 4. System Administration & Database Maintenance

### Database Backups (Crucial Routine)
We recommend generating a daily automated backup of your PostgreSQL database:

```bash
# Take a complete backup snapshot
pg_dump -U postgres -d nawaz_traders > backup_$(date +%Y%m%d).sql

# If running inside Docker:
docker exec -t nawaz_traders_db pg_dump -U postgres nawaz_traders > backup_$(date +%Y%m%d).sql
```

### Database Restoration (In case of disaster)
```bash
psql -U postgres -d nawaz_traders < backup_YYYYMMDD.sql
```

### Starting & Stopping the ERP

* **Via Docker (Recommended):**
  ```bash
  # Start ERP and Database
  docker-compose up -d

  # Stop ERP
  docker-compose down
  ```

* **Via Direct Node/Process Manager:**
  ```bash
  npm run build
  npm run start
  ```

### Database Cleanup Command (If ever needed)
If you ever need to purge test transactions while keeping your Owner account intact:
```bash
npm run db:clean
```

---

## 🔒 5. Production Security Recommendations

1. **Environment Secrets**: Verify that `.env` or your hosting dashboard contains a unique, random string for `JWT_SECRET`.
2. **HTTPS / SSL**: Run behind a reverse proxy (Nginx, Caddy, Cloudflare, or Railway/Render SSL) to encrypt all login traffic.
3. **Restricted Admin Rights**: Never share the Owner password; create individual Operator or Manager accounts for employees so all actions are tracked in the **Audit Log** (`/reports`).

---

## 📞 Support & Contacts

- **Application Name**: Nawaz Traders Grain Trading ERP
- **Version**: 1.0 (Production Release)
- **Framework**: Next.js 14, Tailwind CSS, PostgreSQL, Prisma ORM
- **Target Location**: Robertsganj Mandi, Sonebhadra (UP)
