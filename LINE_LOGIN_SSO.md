# เพิ่มการเข้าสู่ระบบด้วย LINE (LINE Login)

> **สถานะ (3 ธ.ค. 2026):** ทำโค้ดเสร็จแล้ว ทดสอบด้วยค่าจำลองในเครื่อง ยังไม่ได้ทดสอบกับ channel LINE จริง
> เหลือ: สร้าง provider/channel ใน Console, ใส่ค่าใน `.env`, รัน migration `20261203_line_login` บน production, เปิดสวิตช์ในหน้าตั้งค่า

เอกสารศึกษาและแนวทางเพิ่ม LINE Login เป็น SSO ช่องทางที่ 3 ต่อจาก MOPH ProviderID และ ThaiD

แหล่งอ้างอิง (อ่านเมื่อ 3 ธ.ค. 2026):

- [Getting started with LINE Login](https://developers.line.biz/en/docs/line-login/getting-started/)
- [Integrating LINE Login with your web app](https://developers.line.biz/en/docs/line-login/integrate-line-login/)
- [Verify ID token](https://developers.line.biz/en/docs/line-login/verify-id-token/)
- [LINE Login API reference](https://developers.line.biz/en/reference/line-login/)

> หน้าที่ยังไม่ได้อ่านละเอียด: [PKCE](https://developers.line.biz/en/docs/line-login/integrate-pkce/), [how to handle auto login failure](https://developers.line.biz/en/docs/line-login/how-to-handle-auto-login-failure/), [development guidelines](https://developers.line.biz/en/docs/line-login/development-guidelines/) และ [login button](https://developers.line.biz/en/docs/line-login/login-button/) (แนวทางการใช้ปุ่มและโลโก้ LINE) ควรอ่านก่อนเริ่มเขียนโค้ดจริง

---

## 1. สรุปสั้น

- LINE Login เป็น OAuth 2.0 + OpenID Connect แบบ authorization code คล้าย ThaiD ที่มีอยู่แล้ว ใช้โครงเดิมได้เกือบทั้งหมด
- **ข้อต่างสำคัญ:** LINE ไม่ส่งเลขบัตรประชาชนหรือเลข ProviderID มาให้ ได้แค่ `userId` ของ LINE (แยกตาม provider), ชื่อที่แสดง, รูป และอีเมล (ถ้าขออนุญาต) จึง**ระบุตัวบุคลากรจาก LINE อย่างเดียวไม่ได้**
- ดังนั้น LINE ใช้ได้เฉพาะ**คนที่มีบัญชีในระบบแล้ว และเชื่อมบัญชี LINE ไว้ก่อน** (ล็อกอินด้วย ProviderID หรือ ThaiD แล้วกด "เชื่อมบัญชี LINE") ลงทะเบียนใหม่ผ่าน LINE ไม่ได้
- จุดเด่นบนมือถือ: ถ้าเปิดลิงก์ระบบจากในแชท LINE หรือมีแอป LINE ในเครื่อง จะ**ล็อกอินอัตโนมัติ**ไม่ต้องกรอกอะไร

---

## 2. ตั้งค่าใน LINE Developers Console

### 2.1 Provider และ Channel

1. เข้า [LINE Developers Console](https://developers.line.biz/console/) ด้วยบัญชี LINE (บัญชี Business ID ต้องผูกกับบัญชี LINE ก่อนจึงจะทดสอบล็อกอินได้)
2. สร้าง **Provider ใหม่** สำหรับระบบนี้โดยเฉพาะ (ตัดสินใจแล้ว ดูข้อ 8) เช่น "PLK Workspace"
   - `userId` ของผู้ใช้คนเดียวกันจะ**ต่างกันในแต่ละ provider** เมื่อใช้ provider ใหม่ `userId` จะใช้ร่วมกับ LINE OA ของหน่วยงานที่อยู่ provider อื่นไม่ได้ (ถ้าวันหนึ่งอยากส่งข้อความหาผู้ใช้ผ่าน OA ต้องผูกบัญชีใหม่อีกรอบ)
   - ย้าย channel ข้าม provider ภายหลังไม่ได้
3. สร้าง channel ประเภท **LINE Login**

| ช่อง | ค่าที่ใช้ | หมายเหตุ |
|---|---|---|
| Channel type | LINE Login | |
| Region to provide the service | Thailand | เลือกได้ตอนสร้างเท่านั้น |
| Channel name | เช่น PLK Workspace | ห้ามมีคำว่า "LINE" |
| App types | **Web app** | ต้องเลือก ไม่งั้นใช้กับเว็บไม่ได้ |
| Email address | อีเมลผู้ดูแลระบบ | รับประกาศสำคัญของ channel |
| Privacy policy URL | URL นโยบายความเป็นส่วนตัวของระบบ | บังคับเฉพาะ certified provider แต่ควรมี |
| LY Corporation Privacy Policy | ต้องยอมรับ | บังคับเมื่อเลือก Thailand |

### 2.2 ค่าที่ต้องนำมาใช้

- **Channel ID** (แท็บ Basic settings) → `LINE_LOGIN_CHANNEL_ID`
- **Channel secret** (แท็บ Basic settings) → `LINE_LOGIN_CHANNEL_SECRET` เก็บฝั่ง server เท่านั้น
- **Callback URL** (แท็บ LINE Login) ใส่ได้หลายบรรทัด:
  - `https://wfh.plkhealth.go.th/api/auth/callback/line`
  - `http://localhost:3004/api/auth/callback/line` (สำหรับพัฒนาในเครื่อง)
- **Email address permission**: ไม่ต้องขอ เพราะระบบไม่ได้ใช้อีเมลจาก LINE ระบุตัว (ถ้าขอ ต้องยื่นคำขอใน Console และใช้ scope `openid email`)

### 2.3 สถานะ channel

- channel ที่สร้างใหม่อยู่ในสถานะ **Developing**: ล็อกอินได้เฉพาะคนที่มี role **Admin** หรือ **Tester** ของ channel ใช้ช่วงทดสอบ
- เปลี่ยนเป็น **Published** เมื่อพร้อมให้ทุกคนใช้ (กดที่สถานะด้านบนของหน้า channel)
- **เปลี่ยนเป็น Published แล้วย้อนกลับเป็น Developing ไม่ได้**

---

## 3. Flow การทำงาน (Web app)

```
ผู้ใช้กด "เข้าสู่ระบบด้วย LINE"
  → GET /api/auth/line/init           สร้าง state + nonce แล้ว redirect ไป LINE
  → https://access.line.me/oauth2/v2.1/authorize
       (มือถือ: เปิดแอป LINE / ล็อกอินอัตโนมัติ)
  → GET /api/auth/callback/line?code=...&state=...
       ตรวจ state แล้ว redirect ไป /login?code=...&provider=line
  → หน้า login เรียก signIn("line-sso", { code })
  → authorize(): แลก code เป็น token, ตรวจ ID token, หา user จาก line_user_id
  → สร้าง session (JWT ของ NextAuth เหมือนเดิม)
```

### 3.1 Authorization request

`GET https://access.line.me/oauth2/v2.1/authorize`

| พารามิเตอร์ | ค่า | หมายเหตุ |
|---|---|---|
| `response_type` | `code` | ค่าเดียวที่รองรับ |
| `client_id` | Channel ID | |
| `redirect_uri` | callback URL ที่ลงทะเบียนไว้ | ต้องตรงกับตอนแลก token |
| `state` | ค่าสุ่มต่อการล็อกอิน | ใช้แบบลงลายมือชื่อเหมือน ThaiD (ดูข้อ 4.2) |
| `scope` | `openid profile` | คั่นด้วยช่องว่าง (`%20`) |
| `nonce` | ค่าสุ่ม | LINE ใส่กลับมาใน ID token ใช้กัน replay |
| `prompt` | ไม่ส่ง | `login` = บังคับให้กรอกใหม่ทุกครั้ง, `consent` = บังคับหน้ายินยอม |
| `bot_prompt` | ไม่ส่ง | ตัดสินใจแล้วว่าไม่ชวนเพิ่มเพื่อน LINE OA |
| `disable_auto_login` | ไม่ส่ง | ส่ง `true` ถ้าไม่อยากให้ล็อกอินอัตโนมัติ |

PKCE (`code_challenge`, `code_challenge_method=S256`) รองรับแต่ไม่บังคับ ระบบเราแลก token ฝั่ง server ด้วย channel secret อยู่แล้ว จึงไม่จำเป็นในรอบแรก (ถ้าใช้ ต้องเก็บ `code_verifier` ซึ่งจะกลับไปพึ่ง cookie อีก)

### 3.2 Callback

- สำเร็จ: `code` (ใช้ได้ครั้งเดียว อายุ 10 นาที) และ `state`
- ล้มเหลว: `error`, `error_description` (อาจไม่มี), `state` (อาจไม่มี)
  - รหัส error: `INVALID_REQUEST`, `ACCESS_DENIED` (ผู้ใช้กดยกเลิก), `UNSUPPORTED_RESPONSE_TYPE`, `INVALID_SCOPE`, `SERVER_ERROR`, `LOGIN_REQUIRED`, `INTERACTION_REQUIRED`
  - ถ้า `client_id` หรือ `redirect_uri` ผิด LINE จะ**ไม่ redirect กลับ**มาที่ callback เลย (ผู้ใช้ค้างที่หน้า LINE)

### 3.3 แลก token

`POST https://api.line.me/oauth2/v2.1/token` (`Content-Type: application/x-www-form-urlencoded`)

| ฟิลด์ | ค่า |
|---|---|
| `grant_type` | `authorization_code` |
| `code` | จาก callback |
| `redirect_uri` | ค่าเดียวกับตอน authorize |
| `client_id` | Channel ID |
| `client_secret` | Channel secret |

ผลลัพธ์: `access_token` (อายุ 30 วัน), `expires_in`, `id_token` (มีเมื่อขอ `openid`), `refresh_token` (90 วัน), `scope`, `token_type` = `Bearer`

ระบบเราใช้ LINE แค่ยืนยันตัวตนตอนล็อกอิน**ไม่ต้องเก็บ access token / refresh token** (session ใช้ JWT ของ NextAuth ตามเดิม)

### 3.4 ตรวจ ID token

ID token ของ web login ลงลายมือชื่อแบบ **HS256 ด้วย channel secret** เลือกได้สองวิธี:

1. **ตรวจเองในเครื่อง** (แนะนำ ไม่ต้องเรียก LINE เพิ่ม): ตรวจลายเซ็น HMAC-SHA256 ด้วย channel secret แล้วตรวจ claim
   - `iss` = `https://access.line.me`
   - `aud` = Channel ID
   - `exp` ยังไม่หมดอายุ
   - `nonce` ตรงกับที่ส่งไป
2. **เรียก verify endpoint**: `POST https://api.line.me/oauth2/v2.1/verify` ส่ง `id_token`, `client_id`, `nonce` ได้ payload กลับมา หรือได้ `error_description` เช่น `IdToken expired.`, `Invalid IdToken Nonce.`

claim ที่ใช้: `sub` (= LINE `userId` ใช้เป็นตัวผูกบัญชี), `name`, `picture`, `amr` (วิธีล็อกอิน เช่น `lineautologin`, `lineqr`, `linesso`)

> ข้อมูลโปรไฟล์อีกทาง: `GET https://api.line.me/v2/profile` (Bearer access token) ได้ `userId`, `displayName`, `pictureUrl`, `statusMessage` แต่ ID token ให้ข้อมูลพอแล้ว ไม่ต้องเรียกเพิ่ม

---

## 4. การออกแบบในระบบ PLK Workspace

### 4.1 ผูกบัญชี LINE กับผู้ใช้ (จำเป็น)

เพิ่มคอลัมน์ในตาราง `users`:

```prisma
model User {
  // ...
  line_user_id   String?   @unique @db.VarChar(64)
  line_linked_at DateTime?
}
```

```sql
-- prisma/migrations/2026xxxx_line_login/migration.sql
ALTER TABLE users
  ADD COLUMN line_user_id VARCHAR(64) NULL,
  ADD COLUMN line_linked_at DATETIME(3) NULL,
  ADD UNIQUE INDEX users_line_user_id_key (line_user_id);
```

ขั้นตอนผู้ใช้:

1. ล็อกอินด้วย MOPH ProviderID หรือ ThaiD ตามปกติ
2. เมนูผู้ใช้ (มุมขวาบน) → **"ตั้งค่าบัญชี"** (`/account`) → **"เชื่อมบัญชี LINE"** → ไป LINE → กลับมาบันทึก `line_user_id` ให้ผู้ใช้คนนั้น
3. ครั้งต่อไปกด **"เข้าสู่ระบบด้วย LINE"** ได้เลย
4. มีปุ่ม **"ยกเลิกการเชื่อม LINE"** ให้ผู้ใช้เอง และผู้ดูแล HR (`hradmin`) กับผู้ดูแล IT (`itadmin`) รวมถึง `superadmin` ยกเลิกให้ผู้อื่นได้ในหน้าจัดการผู้ใช้ (กรณีเปลี่ยนบัญชี LINE หรือเครื่องหาย)

กฎ:

- LINE หนึ่งบัญชีผูกได้ผู้ใช้เดียว (`@unique`) ถ้า LINE นี้ผูกกับคนอื่นอยู่แล้ว ให้แจ้ง error ไม่ย้ายให้อัตโนมัติ
- ล็อกอินด้วย LINE แต่ยังไม่ได้ผูก → error `line_not_linked` พร้อมข้อความให้ล็อกอินด้วย ProviderID/ThaiD แล้วเชื่อม LINE ก่อน
- ผู้ใช้สถานะไม่ active → ใช้กฎเดิมของระบบ (เหมือน ThaiD)

### 4.2 state และ nonce (เรียนจากปัญหา ThaiD)

บนมือถือ แอป LINE อาจพากลับมาคนละเบราว์เซอร์กับที่เริ่ม (เหมือนแอป ThaiD) ถ้าเก็บ state ใน cookie จะเจอปัญหาเดิม จึงใช้ **state ลงลายมือชื่อ** แบบเดียวกับ `src/lib/thaid-state.ts`:

- ขยาย `thaid-state.ts` ให้ใช้ร่วมกัน (เช่น `oauth-state.ts`) โดยใส่ purpose ในข้อความที่ sign (`line-login`, `line-link`) เพื่อไม่ให้ state ของ ThaiD ใช้กับ LINE ได้
- `nonce` = HMAC ของ state (คำนวณซ้ำได้ฝั่ง server ไม่ต้องเก็บ) แล้วตรวจกับ `nonce` ใน ID token
- กรณี **เชื่อมบัญชี** (ตัดสินใจแล้ว: ให้ข้ามเบราว์เซอร์ได้):
  - ตอนกด "เชื่อมบัญชี LINE" ผู้ใช้ต้องล็อกอินอยู่ `/api/auth/line/init?mode=link` ตรวจ session แล้วใส่ `userId` ของระบบไว้ใน state ที่ลงลายมือชื่อ purpose `line-link` อายุ **10 นาที**
  - ที่ callback ไม่ต้องมี session ในเบราว์เซอร์นั้น ใช้ `userId` จาก state ได้เลย จึงใช้ได้แม้แอป LINE พากลับมาคนละเบราว์เซอร์
  - ความเสี่ยง: ถ้าลิงก์ authorize หลุดไปให้คนอื่นกดภายใน 10 นาที LINE ของคนนั้นจะถูกผูกกับบัญชีเรา ลดความเสี่ยงด้วย:
    - state ใช้ได้กับ purpose `line-link` เท่านั้น และหมดอายุใน 10 นาที
    - หลังเชื่อมสำเร็จ หน้าเว็บแสดงชื่อ LINE ที่ผูก (`name` จาก ID token) ให้ผู้ใช้ตรวจ และมีปุ่มยกเลิกการเชื่อมทันที
    - บันทึก `authLog` ทุกครั้งที่เชื่อม/ยกเลิก (ผู้ใช้ไหน, เวลา, ผูกแทนของเดิมหรือไม่)
    - (ยังไม่ได้ทำ) แจ้งเตือนผ่าน MOPH Alert ถึงเจ้าของบัญชีเมื่อมีการเชื่อม LINE
  - ถ้าผู้ใช้มี LINE ผูกอยู่แล้วแล้วเชื่อมใหม่ ให้แทนที่ของเดิม (ผู้ใช้เป็นคนเริ่มเอง)
  - หลังเชื่อมเสร็จ ถ้าเบราว์เซอร์ที่กลับมาไม่มี session ให้ขึ้นหน้า login พร้อมข้อความ "เชื่อมบัญชี LINE เรียบร้อย กดเข้าสู่ระบบด้วย LINE ได้เลย"

### 4.3 ไฟล์ที่ทำแล้ว

| ไฟล์ | งาน |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261203_line_login/migration.sql` | คอลัมน์ `line_user_id` (unique), `line_linked_at` |
| `src/lib/signed-state.ts` | state/nonce ลงลายมือชื่อแยกตาม purpose ใช้ร่วมกับ ThaiD (`thaid-state.ts` เรียกใช้ตัวนี้ รูปแบบเดิม) |
| `src/lib/line-login.ts` | สร้าง authorize URL, แลก token (timeout 15 วินาที), ตรวจ ID token HS256 (`iss`, `aud`, `exp`, `nonce`) ในเครื่อง |
| `src/server/services/line-account.ts` | ค่าคงที่ purpose/อายุ state, อ่านสวิตช์ `allow_line_login`, `linkLineAccount` (ผูก/แทนที่/ปฏิเสธเมื่อเป็นของคนอื่น) |
| `src/app/api/auth/line/init/route.ts` | `?mode=login` หรือ `?mode=link` (ต้องมี session ใส่ userId ใน state) → redirect ไป LINE |
| `src/app/api/auth/callback/line/route.ts` | ตรวจ state, login → ส่งต่อหน้า login, link → แลก code แล้วผูกบัญชีทันที ไม่ต้องมี session |
| `src/lib/auth.ts` | provider `line-sso`: ตรวจสวิตช์ + state ซ้ำ → แลก code → หา user จาก `line_user_id` |
| `src/app/login/page.tsx` | ปุ่ม "เข้าสู่ระบบด้วย LINE" (แสดงเมื่อเปิดสวิตช์) และข้อความ error |
| `src/app/login/line-linked/page.tsx` | หน้าผลการเชื่อมบัญชี แสดงชื่อ LINE ที่ผูก พร้อมปุ่มยกเลิกการเชื่อม |
| `src/components/auth/unlink-line-button.tsx` | ปุ่มและ dialog ยืนยันการยกเลิกการเชื่อม |
| `src/app/(dashboard)/account/page.tsx` | หน้า "ตั้งค่าบัญชี": บัญชี LINE (เชื่อม / เปลี่ยน / ยกเลิกการเชื่อม) ส่วนข้อมูลบัญชีอยู่หน้า "โปรไฟล์ส่วนตัว" (`/profile`) |
| `src/components/layout/header.tsx` | เมนู "ตั้งค่าบัญชี" ในเมนูผู้ใช้ลิงก์ไปหน้า `/account` |
| `src/server/routers/user.ts` | `getMyLineLink`, `unlinkMyLine`, `unlinkLine` (hradmin, itadmin, superadmin) และ `getAll` ส่ง `line_linked_at` |
| `src/app/(dashboard)/admin/users/page.tsx` | ป้าย "เชื่อม LINE แล้ว" และปุ่มยกเลิกการเชื่อมให้ผู้อื่น |
| `src/server/routers/system-setting.ts`, หน้าตั้งค่าระบบ | สวิตช์ `allow_line_login` (ค่าเริ่มต้นปิด) |
| เทสต์ | `signed-state.test.ts`, `line-login.test.ts`, `auth-line.test.ts`, `line-account.test.ts`, `user-line.test.ts` |

### 4.4 ตัวแปร .env

```env
LINE_LOGIN_CHANNEL_ID=""
LINE_LOGIN_CHANNEL_SECRET=""
# ไม่ใส่ = ใช้ {base url}/api/auth/callback/line
LINE_LOGIN_REDIRECT_URI=""
```

### 4.5 ข้อความ error ใหม่ในหน้า login

| รหัส | ข้อความ |
|---|---|
| `line_not_configured` | ยังไม่ได้ตั้งค่า LINE_LOGIN_ สำหรับระบบ LINE |
| `line_state_mismatch` | หมดเวลายืนยันตัวตนกับ LINE กรุณากดเข้าสู่ระบบด้วย LINE อีกครั้ง |
| `line_not_linked` | บัญชี LINE นี้ยังไม่ได้เชื่อมกับผู้ใช้ในระบบ กรุณาเข้าสู่ระบบด้วย MOPH ProviderID หรือ ThaiD แล้วกด "เชื่อมบัญชี LINE" ก่อน |
| `line_disabled` | ระบบยังไม่เปิดให้เข้าสู่ระบบด้วย LINE |
| `line_failed` | ไม่สามารถเข้าสู่ระบบด้วย LINE ได้ กรุณาลองใหม่อีกครั้ง |
| `access_denied` | การเข้าสู่ระบบถูกยกเลิกจากระบบ SSO |

ผลการเชื่อมบัญชีแสดงที่ `/login/line-linked?status=...`: `linked`, `replaced`, `already_linked`, `expired`, `cancelled`, `failed`, `user_not_found`, `line_disabled`, `line_not_configured`

---

## 5. พฤติกรรมบนมือถือที่ควรรู้

- **ล็อกอินอัตโนมัติ (auto login):** เปิดลิงก์ authorize ใน in-app browser ของ LINE หรือในเบราว์เซอร์ภายนอกที่เครื่องมีแอป LINE ล็อกอินอยู่ → ล็อกอินได้เลยไม่ต้องกด (อาจไม่ทำงานในโหมดส่วนตัว หรือบางเงื่อนไขของระบบปฏิบัติการ)
- **SSO ในเบราว์เซอร์:** ถ้าเคยล็อกอิน LINE ในเบราว์เซอร์นั้นแล้ว จะเห็นหน้า "ดำเนินการต่อในชื่อ ..." (auto login มาก่อน SSO)
- **ครั้งแรกบนเบราว์เซอร์ที่ไม่มีแอป LINE:** ต้องกรอกอีเมล/รหัส LINE หรือสแกน QR
- **LINE for PC** ไม่มี auto login
- ระบบนี้**บังคับเปิดลิงก์จากแชท LINE ในเบราว์เซอร์ภายนอกอยู่แล้ว** (`src/proxy.ts` เติม `openExternalBrowser=1`) ผู้ใช้จึงไม่ได้ใช้ in-app browser ของ LINE แต่ยังล็อกอินอัตโนมัติได้ ถ้าเครื่องมีแอป LINE

---

## 6. ข้อจำกัดและข้อควรระวัง

- LINE ระบุตัวบุคคลตามกฎหมายไม่ได้ (ไม่มีเลขบัตร) ความน่าเชื่อถือขึ้นกับ**ขั้นตอนผูกบัญชี**ที่ต้องผ่าน ProviderID/ThaiD ก่อน
- `userId` จาก LINE Login **คนละตัว**กับที่ MOPH Alert ใช้ (คนละ provider) จึงใช้แก้ปัญหา `No Cid` ของ MOPH Alert ไม่ได้
- ผู้ใช้อาจไม่ยอมให้ข้อมูล `profile` ต้องรองรับกรณีไม่มีชื่อ/รูป (ใช้แค่ `sub` ผูกบัญชีก็พอ)
- LINE อาจเพิ่มฟิลด์ใน response ภายหลัง ต้อง parse แบบยืดหยุ่น
- rate limit ของ API ไม่เปิดเผย แต่ระบบเรียกแค่ตอนล็อกอิน (1–2 ครั้งต่อการล็อกอิน) จึงไม่น่ามีปัญหา
- ต้องใช้ปุ่มและโลโก้ LINE ตาม [แนวทางของ LINE](https://developers.line.biz/en/docs/line-login/login-button/)

---

## 7. ลำดับงานที่แนะนำ

1. สร้าง provider และ channel ใน Console (สถานะ Developing) ใส่ callback URL ทั้ง production และ localhost เพิ่มผู้ทดสอบเป็น Tester
2. migration `line_user_id` และเตรียม `oauth-state.ts`
3. ทำ flow **เชื่อมบัญชี** ก่อน (ล็อกอินอยู่แล้ว → ผูก LINE) พร้อมปุ่มยกเลิกการเชื่อม
4. ทำ flow **เข้าสู่ระบบด้วย LINE** และข้อความ error
5. สวิตช์ `allow_line_login` ในหน้าตั้งค่า (ปิดไว้ก่อน)
6. ทดสอบในเครื่องและบนมือถือจริงด้วยบัญชี Tester: iPhone (Safari, Chrome, in-app LINE), Android
7. deploy → รัน migration บน production → เปิดสวิตช์ให้กลุ่มทดลอง
8. เปลี่ยน channel เป็น **Published** (ย้อนกลับไม่ได้) แล้วเปิดให้ทุกคน

---

## 8. สิ่งที่ตัดสินใจแล้ว (3 ธ.ค. 2026)

| เรื่อง | ตัดสินใจ |
|---|---|
| Provider ใน Console | สร้าง **provider ใหม่** สำหรับระบบนี้ |
| การเชื่อมบัญชี | **ให้ข้ามเบราว์เซอร์ได้** ด้วย state ลงลายมือชื่อที่มี userId อายุ 10 นาที พร้อมมาตรการลดความเสี่ยงในข้อ 4.2 |
| ชวนเพิ่มเพื่อน LINE OA (`bot_prompt`) | **ไม่ใช้** |
| ผู้ยกเลิกการเชื่อม LINE ให้ผู้อื่น | **ผู้ดูแล HR และผู้ดูแล IT** (รวม `superadmin`) ผู้ใช้ยกเลิกของตัวเองได้เสมอ |
