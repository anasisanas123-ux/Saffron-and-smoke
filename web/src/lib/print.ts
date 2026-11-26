"use client";

import type { Order } from "@/lib/types";
import { pkr, RESTAURANT_NAME } from "@/lib/format";

/**
 * Browser printing for 80 mm receipt printers. Works with any printer installed on the
 * kitchen PC/tablet. For fully silent printing start Chrome with --kiosk-printing
 * and set the receipt printer as the default printer.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STYLE = `
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body { width: 80mm; margin: 0; padding: 4mm 4mm 8mm; font: 13px/1.35 ui-monospace, "Courier New", monospace; color: #000; }
  h1 { font-size: 18px; margin: 0 0 2px; text-align: center; }
  .big { font-size: 22px; font-weight: 700; text-align: center; margin: 4px 0; }
  .c { text-align: center; } .r { text-align: right; } .b { font-weight: 700; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; } td { vertical-align: top; padding: 1px 0; }
  .note { font-style: italic; padding-left: 14px; }
  .slip { page-break-after: always; } .slip:last-child { page-break-after: auto; }
`;

/** Prints HTML through a hidden iframe so the current page stays as it is. */
export function printHtml(body: string, title = "Print") {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 2000);
  }, 150);
}

const TYPE_LABEL = { dine_in: "DINE IN", takeaway: "TAKEAWAY", delivery: "DELIVERY" } as const;

/** Kitchen ticket for one order. */
export function kitchenTicketHtml(o: Order): string {
  const type = o.order_type ?? "dine_in";
  const time = new Date(o.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const items = (o.order_items ?? [])
    .map((it) => `<tr><td class="b" style="width:28px">${it.quantity}×</td><td class="b">${esc(it.name)}${it.note ? `<div class="note">→ ${esc(it.note)}</div>` : ""}</td></tr>`)
    .join("");
  const who =
    type === "dine_in"
      ? esc(o.restaurant_tables?.label ?? "No table")
      : `${esc(o.customer_name ?? "")} · ${esc(o.customer_phone ?? "")}${type === "delivery" ? `<br>${esc(o.delivery_address ?? "")}` : ""}`;
  return `
    <h1>${esc(RESTAURANT_NAME)}</h1>
    <div class="big">#${o.order_number} · ${TYPE_LABEL[type]}</div>
    <div class="c">${who}</div>
    <div class="c">${time}</div>
    <hr><table>${items}</table>
    ${o.customer_note ? `<hr><div>NOTE: ${esc(o.customer_note)}</div>` : ""}
    <hr><div class="r">${o.payment_status === "paid" ? "PAID" : `UNPAID (${o.payment_method})`} · ${esc(pkr(o.total))}</div>`;
}

export interface Slip {
  person: string;
  lines: { name: string; amount: number }[];
  extras: number;
  total: number;
}

/** One bill slip per person (split bill). */
export function billSlipsHtml(heading: string, slips: Slip[]): string {
  return slips
    .map(
      (s) => `<div class="slip">
        <h1>${esc(RESTAURANT_NAME)}</h1>
        <div class="c">${esc(heading)}</div>
        <div class="big">${esc(s.person)}</div>
        <hr><table>${s.lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="r">${esc(pkr(l.amount))}</td></tr>`).join("")}
        ${s.extras ? `<tr><td>Tax / charges</td><td class="r">${esc(pkr(s.extras))}</td></tr>` : ""}</table>
        <hr><table><tr><td class="b">TOTAL</td><td class="r b">${esc(pkr(s.total))}</td></tr></table>
        <div class="c" style="margin-top:6px">Thank you!</div>
      </div>`,
    )
    .join("");
}
