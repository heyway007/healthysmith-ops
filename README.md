# ระบบบัญชีและหลังบ้าน — Sales / Purchase / HR & Payroll

Next.js 16 (App Router, TypeScript, Tailwind) + Supabase (Postgres, Auth)

## สถานะปัจจุบัน

✅ Database schema ครบสำหรับ 3 โมดูล: **ระบบขาย, ระบบจัดซื้อ, พนักงาน & เงินเดือน**
✅ Supabase client (browser / server / middleware) + TypeScript types จาก schema จริง
✅ Auth shell: หน้า login, middleware ป้องกันหน้าที่ต้อง login, sidebar navigation
🚧 หน้าจอ UI ของแต่ละโมดูล (CRUD จริง) — จะสร้างทีละส่วนในขั้นถัดไป

รายละเอียด schema ทั้งหมด: [`docs/DATABASE.md`](docs/DATABASE.md)
วิธี deploy ขึ้น Cloudflare: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

## เริ่มต้นใช้งาน

### 1. ติดตั้ง dependencies

```bash
npm install
```

### 2. ตั้งค่า Supabase

ใช้ Supabase Cloud 2 โปรเจกต์ — **dev** สำหรับพัฒนา/ทดสอบ และ **prod** สำหรับใช้งานจริง
(ดูหัวข้อ "แยกสภาพแวดล้อม dev / prod" ด้านล่าง)

1. สร้างโปรเจกต์ที่ [supabase.com](https://supabase.com)
2. คัดลอก URL / API keys จาก Project Settings → API และ connection string จากปุ่ม Connect
3. รัน migrations ขึ้นโปรเจกต์ด้วย `npm run db:push` (ดูขั้นตอนสร้าง dev ใหม่ด้านล่าง)

### 3. ตั้งค่า environment variables

```bash
cp .env.local.example .env.local
# แก้ค่าในไฟล์ .env.local ให้ตรงกับ Supabase project ของคุณ
```

### 4. สร้างผู้ใช้สำหรับ login

dev: รัน `npm run db:dev-admin` (พิมพ์รหัสผ่านให้ครั้งเดียว) หรือไปที่ Supabase dashboard →
Authentication → Users → Add user แล้วสร้างอีเมล/รหัสผ่านสำหรับทดสอบ
(ถ้าต้องการผูกกับพนักงานคนใดคนหนึ่ง ให้ไปอัปเดต `employees.user_id`
ให้ตรงกับ user id ที่สร้าง)

### 5. รันโปรเจกต์

```bash
npm run dev
```

เปิด http://localhost:3000

## แยกสภาพแวดล้อม dev / prod

มี Supabase 2 project แยกกัน — ห้ามใช้ปนกัน

| | ไฟล์ env | ใช้เมื่อ |
|---|---|---|
| **dev** | `.env.local` | `npm run dev` และคำสั่ง `npm run db:*` |
| **prod** | `.env.production.local` (หรือ variables บน Cloudflare) | `next build` / `next start` และคำสั่ง `npm run db:*:prod` |

ทุกไฟล์ `.env*` ถูก git ignore ดูตัวอย่างที่ `.env.local.example`

```bash
npm run db:push                 # รัน migration ใหม่ขึ้น dev
npm run db:push:prod            # ... ขึ้น prod (ทำหลังทดสอบบน dev แล้วเท่านั้น)
npm run db:clear-inventory      # เคลียร์ข้อมูลคลังสินค้า & ผลิต ของ dev (ไม่ใส่ --yes = แค่ดูจำนวน)
npm run db:clear-inventory:prod # เหมือนกัน แต่ของ prod — สำรองข้อมูลลง backups/ ก่อนลบเสมอ
```

**สร้าง dev project ใหม่ตั้งแต่ศูนย์** (Supabase project ใหม่ไม่ให้สิทธิ์ตารางใน `public` อัตโนมัติเหมือนของเก่า):

```bash
npm run db:push          # 1. ตาราง + ข้อมูลตั้งต้น (migrations ทั้งหมด)
npm run db:dev-grants    # 2. ตั้งสิทธิ์ให้เหมือน prod (อ่านจาก prod แบบ read-only) — รันซ้ำทุกครั้งที่ migration เพิ่มตาราง/ฟังก์ชัน
npm run db:dev-admin     # 3. สร้างแอดมิน (พิมพ์รหัสผ่านให้ครั้งเดียว)
```

คำสั่งที่เขียนข้อมูลของ dev (`db:dev-*`, `db:clear-inventory`) จะปฏิเสธถ้า `.env.local` ชี้ไป prod

## โครงสร้างโปรเจกต์

```
src/
  app/
    (dashboard)/        route group ที่มี sidebar (ต้อง login ก่อนถึงจะเข้าได้)
      page.tsx           หน้าแรก
      sales/page.tsx      โมดูลขาย (placeholder รอสร้าง UI)
      purchase/page.tsx   โมดูลจัดซื้อ (placeholder รอสร้าง UI)
      hr/page.tsx         โมดูล HR (placeholder รอสร้าง UI)
    login/               หน้า login (Supabase auth)
  components/layout/     sidebar, module placeholder
  lib/supabase/          Supabase client (browser/server/middleware)
  types/database.types.ts  TypeScript types generate จาก schema
supabase/
  migrations/            SQL migration ตามลำดับ 0001-0005
  seed.sql                ข้อมูลตัวอย่าง
docs/
  DATABASE.md             อธิบาย schema เป็นภาษาไทย
  DEPLOYMENT.md            วิธี deploy ขึ้น Cloudflare
```

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run dev` | รันแบบ dev บนเครื่อง |
| `npm run build` | build production |
| `npm run lint` | ตรวจ ESLint |
| `npx tsc --noEmit` | ตรวจ TypeScript type ทั้งโปรเจกต์ |
| `npm run db:push` / `npm run db:push:prod` | รัน migrations ที่ยังไม่ได้รัน ขึ้น dev / prod |
| `npx supabase gen types typescript --linked > src/types/database.types.ts` | สร้าง type ใหม่จาก database จริงหลัง schema เปลี่ยน |

## ขั้นตอนถัดไป

ตามที่ตกลงกันไว้ — Database ของทั้ง 3 ระบบเสร็จแล้ว ขั้นต่อไปคือสร้างหน้าจอ UI
ทีละโมดูล (CRUD จริง: ฟอร์มบันทึกออเดอร์, ใบขอซื้อ/ใบสั่งซื้อ, รันเงินเดือน ฯลฯ)
แจ้งได้เลยว่าอยากให้เริ่มจากโมดูลไหนก่อน
