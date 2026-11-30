import { createClient } from "@/lib/supabase/server";
import { logDocumentEvents } from "@/lib/audit";
import { PrintBar } from "@/components/inventory/print-bar";
import { RegisterDocumentSheet } from "@/components/inventory/register-document";

// ใบทะเบียนสต๊อก: the lines posted together under one document number (SR26-0001),
// one sheet per document. A cancelled document gets the big red "ยกเลิก" stamp,
// like the stock-in / stock-out documents.
export default async function PrintRegisterDocumentsPage({ searchParams }: { searchParams: Promise<{ doc?: string }> }) {
  const params = await searchParams;
  const numbers = [...new Set((params.doc ?? "").split(",").map((d) => d.trim().toUpperCase()).filter(Boolean))];
  const supabase = await createClient();

  const [{ data: company }, { data: lines }] = await Promise.all([
    supabase.from("companies").select("*").order("created_at").limit(1).maybeSingle(),
    numbers.length
      ? supabase.from("stock_register_entries").select("*").in("doc_number", numbers).order("line_no").order("created_at")
      : Promise.resolve({ data: [] }),
  ]);
  const docs = numbers.filter((n) => (lines ?? []).some((l) => l.doc_number === n));

  await logDocumentEvents(
    "document.print",
    "stock_register_entries",
    docs.map((n) => ({ id: (lines ?? []).find((l) => l.doc_number === n)!.id, label: n })),
  );

  return (
    <>
      <PrintBar summary={`ทะเบียนสต๊อก ${docs.length} ใบ`} canPrint={docs.length > 0} />
      <main className="py-6 print:py-0">
        {docs.length === 0 && <p className="text-center text-gray-500">ไม่พบเอกสารที่จะพิมพ์</p>}
        {docs.map((number) => (
          <RegisterDocumentSheet key={number} company={company} number={number} lines={(lines ?? []).filter((l) => l.doc_number === number)} />
        ))}
      </main>
    </>
  );
}
