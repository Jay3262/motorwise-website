// Accounts report PDF: plain, printable, every figure from the saved records.
import { loadFonts, useFonts, loadLogo, getLogo } from "./pdf.js";
const { jsPDF } = window.jspdf;
const W = 210, H = 297, L = 14, FW = W - 28;
const NAVY = [16, 31, 50], TEAL = [8, 124, 112], INK = [30, 38, 48], MUT = [96, 108, 122], RULE = [214, 220, 227], PALE = [242, 245, 247], RED = [179, 38, 30];
const gbp = n => (n < 0 ? "−£" : "£") + Math.abs(Math.round(Number(n) || 0)).toLocaleString("en-GB");
const d8 = iso => iso ? new Date(iso + (iso.length === 10 ? "T12:00" : "")).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const mLabel = k => new Date(k + "-15").toLocaleDateString("en-GB", { month: "short", year: "2-digit" });

export async function buildAccountsPdf(m) {
  await loadFonts(); await loadLogo();
  const doc = new jsPDF({ unit: "mm", format: "a4" }); const F = useFonts(doc);
  let y = 0, page = 0;
  const footer = () => { doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(L, H - 12, W - L, H - 12); doc.setFont(F, "normal"); doc.setFontSize(7); doc.setTextColor(...MUT); doc.text(`${m.biz.trading_name} · Accounts report · ${m.periodLabel} · generated ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, L, H - 8); doc.text(`Page ${page}`, W - L, H - 8, { align: "right" }); };
  const newPage = title => {
    if (page) { footer(); doc.addPage(); } page++;
    const logo = getLogo(); if (logo) try { doc.addImage(logo, "PNG", L, 11, 10, 10); } catch { }
    doc.setFont(F, "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(m.biz.trading_name, L + 13, 15.5);
    doc.setFont(F, "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUT); doc.text("Accounts report", L + 13, 19.8);
    doc.setFont(F, "bold"); doc.setFontSize(15); doc.setTextColor(...INK); doc.text(title, W - L, 16, { align: "right" });
    doc.setFont(F, "normal"); doc.setFontSize(8); doc.setTextColor(...MUT); doc.text(m.periodLabel, W - L, 20.6, { align: "right" });
    doc.setDrawColor(...NAVY); doc.setLineWidth(0.6); doc.line(L, 25, W - L, 25); doc.setDrawColor(...TEAL); doc.setLineWidth(0.3); doc.line(L, 26, W - L, 26);
    y = 33;
  };
  const section = (t, need = 70) => { if (y > H - need) newPage(t); else y += 4; doc.setFont(F, "bold"); doc.setFontSize(14); doc.setTextColor(...INK); doc.text(t, L, y + 2); y += 9; };
  const h2 = (t, sub) => { if (y > H - 40) newPage("continued"); doc.setFont(F, "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY); doc.text(t, L, y); if (sub) { doc.setFont(F, "normal"); doc.setFontSize(7.6); doc.setTextColor(...MUT); doc.text(sub, W - L, y, { align: "right" }); } y += 3; doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(L, y, W - L, y); y += 4; };
  const note = t => { doc.setFont(F, "normal"); doc.setFontSize(7.4); doc.setTextColor(...MUT); const ls = doc.splitTextToSize(t, FW); doc.text(ls, L, y + 1); y += ls.length * 3.2 + 3; };
  // table: cols = [{t, w, r}] (w as fraction), rows = arrays, opts.total = last row bold
  const table = (cols, rows, { total, neg = [] } = {}) => {
    const rh = 5.6, hh = 6.2; const xs = []; let x = L; for (const c of cols) { xs.push(x); x += c.w * FW; }
    const head = () => { doc.setFillColor(...PALE); doc.rect(L, y, FW, hh, "F"); doc.setFont(F, "bold"); doc.setFontSize(7.2); doc.setTextColor(...MUT); cols.forEach((c, i) => doc.text(c.t, c.r ? xs[i] + c.w * FW - 1.5 : xs[i] + 1.5, y + 4.1, c.r ? { align: "right" } : {})); y += hh; };
    head();
    rows.forEach((r, ri) => {
      if (y + rh > H - 18) { newPage("continued"); head(); }
      const isTot = total && ri === rows.length - 1;
      if (isTot) { doc.setDrawColor(...NAVY); doc.setLineWidth(0.35); doc.line(L, y, W - L, y); }
      doc.setFont(F, isTot ? "bold" : "normal"); doc.setFontSize(7.8);
      r.forEach((v, i) => { const c = cols[i]; let s = String(v ?? ""); doc.setTextColor(...(neg.includes(i) && /^−/.test(s) ? RED : INK)); const maxw = c.w * FW - 3; while (s.length > 3 && doc.getTextWidth(s) > maxw) s = s.slice(0, -2) + "…"; doc.text(s, c.r ? xs[i] + c.w * FW - 1.5 : xs[i] + 1.5, y + 3.9, c.r ? { align: "right" } : {}); });
      y += rh; if (!isTot) { doc.setDrawColor(...RULE); doc.setLineWidth(0.15); doc.line(L, y, W - L, y); }
    });
    y += 4;
  };
  const kpis = items => { // 4 per row
    if (y + Math.ceil(items.length / 4) * 20 > H - 18) newPage("continued");
    const bw = (FW - 9) / 4, bh = 17;
    items.forEach((k, i) => {
      const cx = L + (i % 4) * (bw + 3), cy = y + Math.floor(i / 4) * (bh + 3);
      doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.setFillColor(255, 255, 255); doc.roundedRect(cx, cy, bw, bh, 1.5, 1.5, "FD");
      doc.setFont(F, "normal"); doc.setFontSize(7); doc.setTextColor(...MUT); doc.text(k[0], cx + 3, cy + 5);
      doc.setFont(F, "bold"); doc.setFontSize(13); doc.setTextColor(...(k[3] ? RED : INK)); doc.text(String(k[1]), cx + 3, cy + 11.5);
      doc.setFont(F, "normal"); doc.setFontSize(6.5); doc.setTextColor(...MUT); doc.text(doc.splitTextToSize(k[2] || "", bw - 5)[0] || "", cx + 3, cy + 15);
    });
    y += Math.ceil(items.length / 4) * (bh + 3) + 3;
  };
  const bars = (list, key, label) => { // simple monthly bar chart
    if (y + 40 > H - 18) newPage("continued");
    const ch = 34, top = y, base = top + ch - 6, max = Math.max(1, ...list.map(x => Math.abs(x[key]))); const bw = FW / list.length;
    doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(L, base, W - L, base);
    list.forEach((x, i) => {
      const v = x[key], hgt = Math.abs(v) / max * (ch - 12), cx = L + i * bw + bw * 0.2, w = bw * 0.6;
      doc.setFillColor(...(v < 0 ? RED : TEAL)); if (v) doc.rect(cx, v < 0 ? base : base - hgt, w, Math.max(0.4, v < 0 ? Math.min(hgt, 5) : hgt), "F");
      doc.setFont(F, "normal"); doc.setFontSize(6.3); doc.setTextColor(...MUT); doc.text(mLabel(x.key), cx + w / 2, base + 3.6, { align: "center" });
      if (v) { doc.setTextColor(...INK); doc.text(gbp(v), cx + w / 2, (v < 0 ? base : base - hgt) - 1.2, { align: "center" }); }
    });
    doc.setFontSize(6.8); doc.setTextColor(...MUT); doc.text(label, L, top + 2);
    y = top + ch + 2;
  };

  // ---- Page 1: summary
  newPage("Accounts report");
  section("Summary", 0);
  kpis(m.kpis);
  h2("Profit by month", "net profit after overheads, last 12 months");
  bars(m.months, "net", "");
  const tm = m.months.reduce((t, x) => ({ sold: t.sold + x.sold, revenue: t.revenue + x.revenue, cos: t.cos + x.costOfSales, gross: t.gross + x.gross, over: t.over + x.overheads, net: t.net + x.net, cin: t.cin + x.cashIn, cout: t.cout + x.cashOut }), { sold: 0, revenue: 0, cos: 0, gross: 0, over: 0, net: 0, cin: 0, cout: 0 });
  table([{ t: "Month", w: .12 }, { t: "Cars sold", w: .1, r: 1 }, { t: "Sales", w: .12, r: 1 }, { t: "Cost of cars sold", w: .15, r: 1 }, { t: "Gross profit", w: .12, r: 1 }, { t: "Overheads", w: .11, r: 1 }, { t: "Net profit", w: .11, r: 1 }, { t: "Cash in", w: .085, r: 1 }, { t: "Cash out", w: .085, r: 1 }],
    [...[...m.months].reverse().filter(x => x.sold || x.cashIn || x.cashOut || x.overheads).map(x => [mLabel(x.key), x.sold, gbp(x.revenue), gbp(x.costOfSales), gbp(x.gross), gbp(x.overheads), gbp(x.net), gbp(x.cashIn), gbp(x.cashOut)]),
    ["12 months", tm.sold, gbp(tm.revenue), gbp(tm.cos), gbp(tm.gross), gbp(tm.over), gbp(tm.net), gbp(tm.cin), gbp(tm.cout)]], { total: true, neg: [6] });
  note("A car's profit counts in the month it is sold: sale price (plus any delivery charge) − what it cost us − its preparation costs. For sale-or-return cars the cost is the owner's agreed share, so the profit is our commission less costs. Cash in and out are payments actually received and made in that month.");

  // ---- Page 2: stock
  section("Stock on hand", 90);
  const v = m.val;
  kpis([["Cars in stock", v.rows.length, `${v.rows.filter(r => r.sor).length} sale or return`], ["Cost so far", gbp(v.cost), "cash tied up in stock"], ["At asking prices", gbp(v.asking), "if all sell at asking"], ["Margin at asking", gbp(v.margin), "before overheads"]]);
  table([{ t: "Stock", w: .09 }, { t: "Reg", w: .11 }, { t: "Vehicle", w: .29 }, { t: "Type", w: .08 }, { t: "Days", w: .07, r: 1 }, { t: "Cost so far", w: .12, r: 1 }, { t: "Asking", w: .12, r: 1 }, { t: "Margin", w: .12, r: 1 }],
    [...v.rows.map(r => [r.car.stock_id || "", r.car.reg, [r.car.year, r.car.make, r.car.model].filter(Boolean).join(" "), r.sor ? "SOR" : "Own", r.days, gbp(r.cost), r.asking ? gbp(r.asking) : "Not set", r.margin != null ? gbp(r.margin) : "–"]), ["Total", "", "", "", "", gbp(v.cost), gbp(v.asking), gbp(v.margin)]], { total: true, neg: [7] });
  const aged = v.rows.filter(r => r.days > 60);
  note(`Time in stock: average ${v.rows.length ? Math.round(v.rows.reduce((t, r) => t + r.days, 0) / v.rows.length) : 0} days across current stock${aged.length ? `; ${aged.length} car${aged.length > 1 ? "s have" : " has"} been in stock over 60 days (${aged.map(r => r.car.stock_id || r.car.reg).join(", ")})` : ""}. Sale-or-return cars show only our own costs, as we haven't paid for the car.${v.rows.some(r => r.noCost && !r.sor) ? ` No purchase price entered for ${v.rows.filter(r => r.noCost && !r.sor).map(r => r.car.stock_id || r.car.reg).join(", ")}, so its margin shows too high.` : ""}`);

  // ---- Page 3: sales and SOR
  section("Sales", 90);
  const s = m.sold;
  const avgDays = s.filter(r => r.days != null); const sp = s.reduce((t, r) => t + r.f.salePrice + r.f.delivery, 0), pr = s.reduce((t, r) => t + (r.f.profit || 0), 0);
  kpis([["Cars sold", s.length, m.periodLabel], ["Sales", gbp(sp), "including delivery charges"], ["Gross profit", gbp(pr), s.length ? `${gbp(pr / s.length)} per car` : ""], ["Days to sell", avgDays.length ? Math.round(avgDays.reduce((t, r) => t + r.days, 0) / avgDays.length) : "–", "average, bought to sold"]]);
  table([{ t: "Sold", w: .11 }, { t: "Reg", w: .11 }, { t: "Vehicle", w: .25 }, { t: "Days", w: .07, r: 1 }, { t: "Sale price", w: .12, r: 1 }, { t: "Cost", w: .11, r: 1 }, { t: "Profit", w: .11, r: 1 }, { t: "Owed", w: .12, r: 1 }],
    s.length ? [...s.map(r => [d8(r.car.sold_date), r.car.reg, [r.car.year, r.car.make, r.car.model].filter(Boolean).join(" ") + (r.car.sor ? " (SOR)" : ""), r.days ?? "", gbp(r.f.salePrice + r.f.delivery), gbp(r.f.cost), gbp(r.f.profit), r.f.owed ? gbp(r.f.owed) : "Paid"]), ["Total", "", "", "", gbp(sp), gbp(s.reduce((t, r) => t + r.f.cost, 0)), gbp(pr), gbp(s.reduce((t, r) => t + r.f.owed, 0))]] : [["No cars sold in this period", "", "", "", "", "", "", ""]], { total: s.length > 0, neg: [6] });
  const so = m.sor;
  h2("Sale or return", `${so.rows.length} car${so.rows.length === 1 ? "" : "s"} on our books for other people`);
  if (so.rows.length) {
    table([{ t: "Stock", w: .09 }, { t: "Reg", w: .11 }, { t: "Owner", w: .17 }, { t: "Status", w: .1 }, { t: "Owner's share", w: .13, r: 1 }, { t: "Sold for", w: .11, r: 1 }, { t: "Commission", w: .12, r: 1 }, { t: "Owed to owner", w: .17, r: 1 }],
      [...so.rows.map(r => [r.car.stock_id || "", r.car.reg, r.owner, r.sold ? "Sold" : r.status === "returned" ? "Returned" : `In stock ${r.days}d`, gbp(r.payout), r.sold ? gbp(r.salePrice) : "–", r.sold ? gbp(r.commission) : "–", r.owedOwner ? gbp(r.owedOwner) : r.sold ? "Paid" : "–"]), ["Total", "", "", "", "", "", gbp(so.commission), gbp(so.owedOwners)]], { total: true });
    note("The owner's share is their money, not ours. It is owed to them once the car sells, until it is paid. Commission is the sale price less the owner's share; our profit on these cars is commission less any costs we spent.");
  } else note("No sale-or-return cars.");

  // ---- Page 4: projection
  section("Projection", 120);
  const p = m.proj;
  note(`An estimate, not actual figures. Assumptions: ${p.perMonth} car${p.perMonth === 1 ? "" : "s"} sold a month at ${gbp(p.perCar)} profit each, less ${gbp(p.over)} overheads a month.${p.basis.histPerMonth != null ? ` Over the last 6 months you sold ${Math.round(p.basis.histPerMonth * 10) / 10} a month` : ""}${p.basis.histProfit != null ? ` at an average ${gbp(p.basis.histProfit)} profit per car` : p.basis.stockMargin != null ? `; current stock averages ${gbp(p.basis.stockMargin)} margin per car` : ""}.`);
  bars(p.rows.map(r => ({ key: r.key, cumulative: r.cumulative })), "cumulative", "running total of net profit");
  table([{ t: "Month", w: .2 }, { t: "Cars", w: .12, r: 1 }, { t: "Gross profit", w: .17, r: 1 }, { t: "Overheads", w: .17, r: 1 }, { t: "Net profit", w: .17, r: 1 }, { t: "Running total", w: .17, r: 1 }],
    p.rows.map(r => [mLabel(r.key), r.cars, gbp(r.gross), gbp(r.overheads), gbp(r.net), gbp(r.cumulative)]), { neg: [4, 5] });
  h2("Current stock: when it should turn into cash");
  const f = m.forecast;
  table([{ t: "", w: .4 }, { t: "Next 30 days", w: .2, r: 1 }, { t: "Next 60 days", w: .2, r: 1 }, { t: "Next 90 days", w: .2, r: 1 }],
    [["Expected sales (at asking less " + (f.assumptions.discount_pct || 0) + "%)", gbp(f.cashIn30), gbp(f.cashIn60), gbp(f.cashIn90)]]);
  note(`Each car is assumed to sell ${f.assumptions.days_to_sell} days after it arrived${m.hist ? ` (your average so far is ${m.hist} days)` : ""}. Cars already past that age are counted in the first 30 days.`);
  footer();
  return doc.output("blob");
}
