import Link from "next/link";

/**
 * Shown on the manual "รับเข้า" pages. Goods made in-house are received on their
 * production order; posting them here as well counts the stock twice.
 */
export function ProductionReceiveNotice({ className = "" }: { className?: string }) {
  return (
    <div role="note" className={`rounded-lg border border-amber-200 bg-amber-50/60 px-4 py-2.5 text-sm text-amber-900 ${className}`}>
      <span className="font-semibold">สินค้าที่ผลิตเอง ให้รับเข้าที่ใบผลิต</span> — หน้านี้ใช้รับเฉพาะสินค้าที่ไม่ผ่านใบผลิต
      ถ้ารับทั้งสองที่ ยอดสต๊อกจะนับซ้ำ ·{" "}
      <Link href="/admin/inventory/production" className="font-medium underline hover:text-amber-950">
        ไปที่ใบผลิต / รับสินค้าที่ผลิต
      </Link>
    </div>
  );
}
