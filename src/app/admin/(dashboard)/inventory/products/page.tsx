import Link from "next/link";
import { getPaging } from "@/lib/pagination";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPlus } from "@fortawesome/free-solid-svg-icons";
import { Notice, PageHeader, primaryButtonClass } from "@/components/inventory/ui";
import { createClient } from "@/lib/supabase/server";
import { bangkokToday } from "@/components/holidays/holiday-views";
import { fefoSort } from "@/components/inventory/lots";
import { deleteProduct } from "./actions";
import { ProductList, type ProductRow } from "./product-list";

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; size?: string }>;
}) {
  const params = await searchParams;
  const paging = await getPaging(params);
  const supabase = await createClient();

  // All products (active and not): searching/filtering happens in the browser.
  const { data: products } = await supabase.from("product_stock").select("*").order("sku");

  // soonest expiry among the lots that still have stock (lot-tracked products only)
  const trackedIds = (products ?? []).filter((p) => p.track_lot).map((p) => p.id);
  const { data: lotData } = trackedIds.length
    ? await supabase
        .from("product_lot_stock")
        .select("product_id, lot_number, expiry_date, on_hand, received_date")
        .in("product_id", trackedIds)
        .gt("on_hand", 0)
    : { data: [] };
  const expiryOf = (productId: string) => {
    const lots = fefoSort((lotData ?? []).filter((l) => l.product_id === productId));
    const next = lots.find((l) => l.expiry_date);
    return { next: next?.expiry_date ?? null, count: lots.length };
  };

  const rows: ProductRow[] = (products ?? []).map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    barcode: p.barcode,
    product_type: p.product_type,
    unit: p.unit,
    sale_price: p.sale_price,
    on_hand: p.on_hand,
    is_active: p.is_active,
    track_lot: p.track_lot,
    expiry: p.track_lot ? expiryOf(p.id) : null,
  }));

  return (
    <div>
      <PageHeader title="สินค้า" hint="รหัส หน่วยนับ ราคา และสต๊อกขั้นต่ำ — ใช้ร่วมกับใบผลิตและการนับสต๊อก">
        <Link href="/admin/inventory/products/new" className={primaryButtonClass}>
          <FontAwesomeIcon icon={faPlus} />
          เพิ่มสินค้า
        </Link>
      </PageHeader>

      {params.error && <Notice tone="error" className="mt-4">{params.error}</Notice>}

      <ProductList products={rows} today={bangkokToday()} pageSize={paging.size} deleteProduct={deleteProduct} />
    </div>
  );
}
