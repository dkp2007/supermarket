# Supermart Grocery Sales Dashboard — build notes

This file holds the KPI definitions, the data-quality log and the headline insights that sit behind `index.html`.

---

## 1. KPI definitions and formulas

All ratios use **SUM ÷ SUM** on the filtered rows, never an average of row-level ratios.

| Measure | Formula | Unfiltered value |
|---|---|---|
| Total Sales | `SUM(Sales)` | ₹1,49,56,982 (₹1.50 Cr) |
| Total Profit | `SUM(Profit)` | ₹37,47,121 (₹37.5 L) |
| Profit Margin % | `SUM(Profit) ÷ SUM(Sales) × 100` | 25.05% |
| Orders | `COUNT(DISTINCT Order ID)` | 9,994 |
| Average Order Value | `SUM(Sales) ÷ COUNT(orders)` | ₹1,497 |
| Average Discount % | `SUM(Discount × 100) ÷ COUNT(orders)` | 22.68% |
| Category share % | `category sales ÷ total sales × 100` | 13.6% – 15.2% |
| Growth % | `(last year sales − first year sales) ÷ first year sales × 100` | +67.3% (2015→2018) |
| Discount Band | `10–15%`, `15–20%`, `20–25%`, `25–30%`, `30–35%` (0.35 falls in the top band) | 5 bands, all populated |
| Median sales (quadrant line) | median of sub-category sales, or of city sales | ₹6.1 L (sub-category), ₹5.6 L (city) |
| Flagged for review | `sales > median sales` **and** `margin < overall margin` | 7 sub-categories, 4 cities |
| Correlation | Pearson r on order-level `Discount %` and `Profit ₹` | 0.00 (discount vs profit), 0.61 (sales vs profit) |

Helper fields added by the build step: `Year`, `Month`, `Quarter`, `Month-Year` (month index 0–47), `Profit Margin %`, `Discount Band`.

---

## 2. Data-quality log

| # | Issue found | How it was handled |
|---|---|---|
| 1 | **Two date formats in one column.** 4,042 rows are `DD-MM-YYYY` (11-08-2017); 5,952 rows are `M/D/YYYY` (4/15/2018). A single parser reads 11-08 as 8 November in some rows and 11 August in others. | Each row is matched on its shape: hyphens parse as day-month-year, slashes as month-day-year. Nothing is guessed. Result: **0 unparsed dates**, range **2015-01-02 → 2018-12-30**, matching the brief. |
| 2 | **State has one value** (Tamil Nadu), so a state chart is a single bar and tells management nothing. | Header shows the market. All geography is City (24) and Region (5). |
| 3 | **Region is not a clean map of geography.** Cities repeat across regions (e.g. Vellore in North), and **North has exactly 1 order (₹1,254)**. | North stays in the region charts so nothing is hidden, is footnoted as "not comparable", and is excluded from every best/worst sentence. Region ranking uses the other four regions. |
| 4 | **Discount is a fraction with many values** (0.10–0.35), awkward to chart directly. | Converted to a percent and banded into five 5-point bands. Ratios still come from raw values, not the bands. |
| 5 | **Profit has 2 decimals, Sales are whole rupees.** | Profit is kept at 2 decimals internally; display rounds to rupees. Margin uses the exact profit. |
| 6 | **No cost price in the file.** A "discount hurts profit" story cannot be tested, because margin moves with discount by definition only if cost is known. | The dashboard states the measured relationship and says plainly that it is not proof. No causal claim is made. |
| 7 | `Eggs, Meat & Fish` contains a comma; a naive CSV split breaks the row. | Parsed with a quote-aware reader; the comma stays inside one category name (1,490 orders). |
| 8 | Nulls, duplicates, order-ID uniqueness. | Checked: 0 nulls, 0 duplicates, 9,994 unique Order IDs. Sum-back checks for category, sub-category, city, region, month and discount band all equal the totals exactly. |

---

## 3. Five headline insights

1. **Sales grew 67% in four years.** ₹29.8 L in 2015 → ₹31.3 L (2016) → ₹38.7 L (2017) → **₹49.8 L in 2018**. 2018 alone is **33.3%** of all sales in the file. Growth is steady, not a single spike.
2. **Profit keeps pace at a stable 25.05% margin.** ₹37.5 L of profit on ₹1.50 Cr of sales; yearly margins stay inside **24.6%–25.5%**. There is no year where margin collapses or improves sharply.
3. **No category carries the business, and none is a drag.** The spread from Eggs, Meat & Fish (**15.2%**, ₹22.7 L) to Oil & Masala (**13.6%**, ₹20.4 L) is only **1.6 points**. All seven categories sit near ₹21 L.
4. **West is the volume engine.** West sells **₹48.0 L (32.1%)**, East ₹42.5 L (28.4%), Central ₹34.7 L (23.2%) and South **₹24.4 L (16.3%)** — West does about **twice the sales of South** at a similar margin (~24.8% vs 25.6%).
5. **Bigger discounts are not linked to lower profit in this data.** Correlation between discount and profit is **0.00** across 9,994 orders, and margin stays between **24.8% and 25.7%** in every discount band. The deepest band (30–35%) holds the **most sales (₹34.9 L)** and still earns **24.8%**. What does deserve attention is the seven sub-categories that sell above the median but earn below 25.05% — Spices (23.8%), Chicken (23.8%) and Atta & Flour (23.9%) are the first three.

---

## 4. How the file is built

```
src/Supermart Grocery Sales - Retail Analytics Dataset.csv   the only data source
src/app.js        dashboard logic (filters, aggregation, charts, insights)
src/styles.css    Sapphire IQ styling + print rules (one landscape page per tab)
src/template.html page shell
src/data.json     generated: 9,994 rows, compact arrays + dimension lists
index.html        the deliverable: CSS, Chart.js, data and code inlined
```

The dashboard reads **one data file only**: `src/Supermart Grocery Sales - Retail Analytics Dataset.csv` (9,994 rows). No other file feeds the numbers.

Rebuild after a data change:

```bash
node tools/build-data.mjs   # reads the CSV above by default
node tools/build.mjs        # inlines CSS, data, Chart.js and code into index.html
```

`build-data.mjs` prints the reconciliation report (totals, every breakdown sum-back, correlations) and exits non-zero if any check fails. Chart.js is bundled inside `index.html`, so the file opens offline by double-click with no network access.
