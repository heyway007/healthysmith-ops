// The frame under the header of the printed stock register: a shaded band with the
// document title, then "ประเภทสต๊อก (เลือก 1 ประเภท)" with the five categories as
// check boxes (the document's own one ticked and in bold).

const OPTIONS: { key: string; label: string; hint?: string }[] = [
  { key: "finished_goods", label: "สินค้าสำเร็จรูป" },
  { key: "raw_materials", label: "วัตถุดิบ" },
  { key: "packaging", label: "บรรจุภัณฑ์ / ฉลาก", hint: "(ชิ้นส่วนของสินค้า)" },
  { key: "pack_materials", label: "วัสดุแพ็กสินค้า", hint: "(กล่อง / เทป / บับเบิล ฯลฯ)" },
  { key: "sales_supplies", label: "อุปกรณ์ประกอบการขาย", hint: "(Thank You Card / ใบแทรกสินค้า)" },
];

function Box({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className="mt-[0.4mm] flex h-[4.6mm] w-[4.6mm] shrink-0 items-center justify-center border-[1.5px] border-black bg-white"
    >
      {checked && (
        <svg viewBox="0 0 16 16" className="h-[3.6mm] w-[3.6mm]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.8 8.6l3.4 3.4L13.2 4.4" />
        </svg>
      )}
    </span>
  );
}

export function RegisterCategoryBox({
  selected,
  title,
  titleEn,
  columns = 3,
}: {
  selected: string;
  title: string;
  titleEn: string;
  /** options per row: 3 on the portrait sheet, 5 (a single row) on the landscape one */
  columns?: 3 | 5;
}) {
  return (
    <section className="mt-4 border-2 border-black" aria-label={title}>
      <div className="border-b-2 border-black bg-gray-100 py-2 text-center">
        <p className="text-[18px] font-bold leading-tight tracking-wide">{title}</p>
        <p className="text-[10px] font-semibold tracking-[0.3em] text-gray-700">{titleEn}</p>
      </div>
      <div className="px-4 py-3">
        <p className="font-semibold">
          ประเภทสต๊อก <span className="font-normal text-gray-700">(เลือก 1 ประเภท)</span>
        </p>
        <div className={`mt-2 grid gap-x-4 gap-y-3 ${columns === 5 ? "grid-cols-5" : "grid-cols-3"}`}>
          {OPTIONS.map((o) => (
            <div key={o.key} className="flex items-start gap-2">
              <Box checked={o.key === selected} />
              <span className={`leading-tight ${o.key === selected ? "font-semibold" : ""}`}>
                {o.label}
                {o.hint && <span className="block text-[10.5px] font-normal text-gray-700">{o.hint}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
