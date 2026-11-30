import { faBox, faBoxOpen, faClipboardList, faCube, faFlask, type IconDefinition } from "@fortawesome/free-solid-svg-icons";

/**
 * The five groups of the stock register (ทะเบียนสต๊อก).
 *  - "stock"   สินค้าคงเหลือ: quantity AND value before VAT must be recorded
 *  - "control" ทะเบียนควบคุม: quantity and balance are controlled; a price is optional
 */
export type RegisterKind = "stock" | "control";

export type RegisterCategory = {
  key: string;
  no: number;
  label: string;
  /** how stock moves through this group */
  flow: string;
  icon: IconDefinition;
  kind: RegisterKind;
  inLabel: string;
  outLabel: string;
};

export const REGISTER_CATEGORIES: RegisterCategory[] = [
  {
    key: "finished_goods",
    no: 1,
    label: "สินค้าสำเร็จรูป",
    flow: "รับสินค้าเข้าคลัง → ขายสินค้า → ตรวจสอบยอดคงเหลือ",
    icon: faCube,
    kind: "stock",
    inLabel: "จำนวนรับเข้า",
    outLabel: "จำนวนขาย / จ่ายออก",
  },
  {
    key: "raw_materials",
    no: 2,
    label: "วัตถุดิบ",
    flow: "ซื้อวัตถุดิบ → เบิกไปผลิต → ตรวจสอบยอดคงเหลือ",
    icon: faFlask,
    kind: "stock",
    inLabel: "จำนวนรับเข้า",
    outLabel: "จำนวนเบิกไปผลิต",
  },
  {
    key: "packaging",
    no: 3,
    label: "บรรจุภัณฑ์ / ฉลากสินค้า",
    flow: "ซื้อเข้า → เบิกไปใช้ผลิต → ตรวจสอบยอดคงเหลือ",
    icon: faBoxOpen,
    kind: "stock",
    inLabel: "จำนวนรับเข้า",
    outLabel: "จำนวนเบิกไปใช้ผลิต",
  },
  {
    key: "pack_materials",
    no: 4,
    label: "วัสดุแพ็กสินค้า",
    flow: "กล่องพัสดุ เทปกาว บับเบิล ซองพัสดุ",
    icon: faBox,
    kind: "control",
    inLabel: "จำนวนรับเข้า",
    outLabel: "จำนวนเบิกใช้",
  },
  {
    key: "sales_supplies",
    no: 5,
    label: "อุปกรณ์ประกอบการขาย",
    flow: "Thank You Card และใบแทรกสินค้า",
    icon: faClipboardList,
    kind: "control",
    inLabel: "จำนวนรับเข้า",
    outLabel: "จำนวนเบิกใช้",
  },
];

export const KIND_BADGE: Record<RegisterKind, { label: string; className: string }> = {
  stock: { label: "สินค้าคงเหลือ", className: "bg-emerald-100 text-emerald-700" },
  control: { label: "ทะเบียนควบคุม", className: "bg-orange-100 text-orange-700" },
};

export function registerCategory(key: string | undefined | null) {
  return REGISTER_CATEGORIES.find((c) => c.key === key);
}

export const UNIT_SUGGESTIONS = ["ชิ้น", "กล่อง", "กระปุก", "ซอง", "ใบ", "แผ่น", "ม้วน", "ถุง", "ลัง", "กิโลกรัม", "กรัม", "ลิตร"];
