# API Keys Notes: kaunsi API chahiye, kahan aur kaise milegi

Ye list project ke code (`src/lib/env.ts`, maps, notifications, storage) ko dekhkar bani hai. Har variable ki poori detail: [ENV-SETUP-GUIDE.md](ENV-SETUP-GUIDE.md).

> Is file me asli key **kabhi mat likhna**, ye git me jaati hai. Keys sirf `.env.local` (local) ya hosting dashboard (live) me daalo.

## 1. Puri list

| # | Service | Kis kaam ke liye | Zaroori? | Kahan milegi | Kharcha |
|---|---|---|---|---|---|
| 1 | MongoDB Atlas | Saara data | **Haan** | cloud.mongodb.com | Free M0 plan se shuru |
| 2 | `AUTH_SECRET`, `CRON_SECRET` | Login security, background job | `AUTH_SECRET` **haan**; `CRON_SECRET` live me | Khud generate karo | Free |
| 3 | Google Maps (4 APIs, 2 keys) | Map, address search, ETA | Recommended | console.cloud.google.com | Free monthly limit, phir per request |
| 4 | Storage: Cloudflare R2 ya AWS S3 | Documents, PDF, photos | **Vercel/serverless par haan**; VPS par nahi | dash.cloudflare.com / aws.amazon.com | Usage ke hisaab se |
| 5 | WhatsApp Cloud API | Notifications, OTP | Optional | developers.facebook.com | Per message |
| 6 | SMS: MSG91 (ya Twilio) | OTP, WhatsApp fail hone par backup | Optional | msg91.com | Prepaid credits |
| 7 | Email SMTP | Customer, agent aur admin ko email | Optional | Brevo, Zoho, Amazon SES, koi bhi | Provider ke hisaab se |

**Inki API key nahi chahiye:** payment (agent cash/UPI ki entry haath se karta hai), agreement PDF (app khud banata hai), e-stamp aur registration (proof upload hota hai). Razorpay, Aadhaar eKYC ya eSign abhi code me **nahi** hain; unki key lene se kuch nahi hoga jab tak integration na bane.

## 2. Kis order me karein

1. **Local chalane ke liye:** sirf `npm run dev:memory`. Koi API key nahi chahiye.
2. **Live jaane ke liye:** MongoDB + secrets + `APP_URL` + storage.
3. **Uske baad:** Google Maps, phir Email (sabse aasan).
4. **Aakhir me:** WhatsApp aur SMS. Inme business verification/approval lagta hai, isliye **application jaldi shuru karo**.

**Pehle se taiyar rakho:** domain, business ke documents (PAN, GST ya registration proof), payment card, aur ek mobile number jo WhatsApp par use na ho raha ho.

---

## 3. MongoDB Atlas (zaroori)

1. cloud.mongodb.com par account banao, phir **New Project**.
2. **Create cluster** → M0 (free) → region **Mumbai (ap-south-1)**.
3. **Database Access** → naya user, strong password, role *Read and write to any database*.
4. **Network Access** → apne server ka IP add karo. Vercel jaise host par IP badalta hai, wahan `0.0.0.0/0` lag sakta hai; tab password bahut strong rakho.
5. **Connect → Drivers** → connection string copy karo aur usme username/password daalo. Password me `@`, `#`, `/` jaise characters ho to URL-encode karo.

```env
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster.xxxxx.mongodb.net/
MONGODB_DB=rental_agreement_portal
```

## 4. Secrets aur URL (khud banao)

Ye command **do baar** chalao, dono ke liye alag value lo:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

```env
AUTH_SECRET=pehli_value
CRON_SECRET=doosri_value
APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

- Live par dono URL me asli domain daalo (`https://...`, aakhir me `/` nahi). Galat hua to login aur forms `403 csrf` denge.
- Live par `/api/cron/assignment` ko har 1–2 minute call karna hai. Vercel Hobby me cron sirf din me ek baar chalta hai, isliye cron-job.org jaisi service use karo aur header do: `Authorization: Bearer <CRON_SECRET>`.

## 5. Google Maps (recommended)

1. console.cloud.google.com → **New Project**.
2. **Billing** account jodo (card lagta hai), country India rakho. **Budget alert** zaroor lagao.
3. **APIs & Services → Library** me ye 4 enable karo:
   - Maps JavaScript API
   - Places API **(New)**, purani "Places API" nahi
   - Geocoding API
   - Routes API
4. **Credentials → Create credentials → API key**, do baar:

| Key | API restriction | Application restriction |
|---|---|---|
| Server key | Places API (New), Geocoding, Routes | Server ka IP (Vercel par IP fix nahi hota, to None) |
| Browser key | Sirf Maps JavaScript API | Websites: `https://yourdomain.com/*`; local ke liye `http://localhost:3000/*` |

```env
GOOGLE_MAPS_SERVER_KEY=
NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY=
```

Server key ko kabhi `NEXT_PUBLIC_` variable me mat daalna. India ke rates aur free limit: https://developers.google.com/maps/billing-and-pricing/pricing-india

## 6. Document storage

**VPS / apna server:** key nahi chahiye. `STORAGE_DRIVER=local` rakho aur folder ka backup lo.

**Vercel / serverless:** R2 ya S3 zaroori hai, warna uploaded files kho jayengi.

### Option A: Cloudflare R2
1. dash.cloudflare.com → **R2** → enable karo → **Create bucket**. Bucket private hi rakho.
2. **Manage R2 API Tokens → Create token** → *Object Read & Write*, sirf isi bucket ke liye.
3. Access Key ID aur Secret copy karo. Secret **sirf ek baar** dikhta hai.

```env
STORAGE_DRIVER=s3
S3_BUCKET=bucket-ka-naam
S3_REGION=auto
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
```

### Option B: AWS S3
1. S3 → bucket banao (`ap-south-1`), **Block all public access ON**.
2. IAM → user banao, permission sirf `s3:PutObject` aur `s3:GetObject` is bucket par.
3. User → **Security credentials → Create access key**.
4. Upar wale hi variables, bas `S3_REGION=ap-south-1` aur `S3_ENDPOINT` khaali.

## 7. Email SMTP (optional, sabse aasan)

Example Brevo ka; Zoho ya SES me bhi yahi tarika hai.

1. Provider par account banao.
2. Apna domain/sender verify karo: unke diye SPF, DKIM, DMARC records domain ke DNS me daalo.
3. **SMTP settings** page se host, login aur SMTP key lo.

```env
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=RentSetu <no-reply@yourdomain.com>
```

Port 465 ho to `SMTP_SECURE=true`.

## 8. WhatsApp Cloud API (optional)

1. developers.facebook.com → **My Apps → Create app** → Business type → **WhatsApp** add karo.
2. Meta Business account jodo aur **business verification** karo.
3. WhatsApp Business Account banate waqt **currency INR** chuno. Kuch sources ke mutabik currency baad me nahi badalti, aur 1 January 2027 se non-INR Indian accounts ke messages ruk sakte hain. Meta ke docs me confirm kar lena.
4. **API Setup** → phone number add karke verify karo → **Phone number ID** copy karo (ye phone number se alag hota hai).
5. **Permanent token:** Business Settings → System users → Admin user → app aur WhatsApp account assign karo → *Generate token* → permissions `whatsapp_business_messaging`, `whatsapp_business_management`. API Setup page wala token sirf 24 ghante chalta hai.
6. **WhatsApp Manager → Message templates** me do templates approve karao:
   - **Utility:** body me exactly do variables, jaise `RentSetu update: {{1}}. Details: {{2}}. Thank you.`
   - **Authentication:** OTP + *Copy code* button.
   - Dono ki language **same** rakho; app me ek hi language setting hai.
7. Payment method add karo.

```env
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_TEMPLATE_NAME=
WHATSAPP_OTP_TEMPLATE_NAME=
WHATSAPP_TEMPLATE_LANG=en
WHATSAPP_API_VERSION=v26.0
```

> **Dhyan do:** project ka default `v21.0` hai, jo Meta **21 January 2027** ko hata raha hai. Isliye upar `v26.0` likha hai. Live jaane se pehle ek test message bhejkar check karo.

Rates (Meta): https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing

## 9. SMS (optional)

### MSG91 (India ke liye recommended)

India me SMS ke liye **DLT registration** zaroori hai:

1. Kisi telecom DLT portal (Jio, Airtel, Vi, BSNL) par business register karo → **Entity ID** milegi. Business KYC documents lagte hain; fee aur samay portal par check karo.
2. Wahi **Header / Sender ID** (6 letters, brand se milta hua) register karo.
3. Wahi do **content templates** approve karao: ek OTP ka, ek notification ka.
4. msg91.com par account banao, credits lo, aur DLT Entity ID, header, templates jodo.
5. MSG91 dashboard se:
   - Auth key → `MSG91_AUTH_KEY`
   - SMS Flow, variables ke naam `var1` (title) aur `var2` (message) → `MSG91_TEMPLATE_ID`
   - OTP template → `MSG91_OTP_TEMPLATE_ID`

MSG91 me IP whitelist on ho to apne server ka IP add karo, warna request fail hogi. App `var2` me 120 characters tak bhejta hai; MSG91 se pooch lo ki DLT template me itna lamba variable chalega ya nahi.

```env
SMS_PROVIDER=msg91
MSG91_AUTH_KEY=
MSG91_TEMPLATE_ID=
MSG91_OTP_TEMPLATE_ID=
```

### Twilio (alternative)
console.twilio.com se Account SID, Auth Token aur ek sender number lo. India me bhejne ke liye DLT ka niyam yahan bhi dekhna padega.

```env
SMS_PROVIDER=twilio
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
```

## 10. Customer OTP on karna

WhatsApp **ya** SMS ka OTP template taiyar hone ke baad:

```env
OTP_CHANNEL=sms
```

Value `none`, `sms` ya `whatsapp`. Iske saath Admin → Settings me *Require OTP for customers* on hona chahiye (default on hai).

---

## 11. Keys lagana aur check karna

1. `.env.example` ko copy karke `.env.local` banao: `copy .env.example .env.local`
2. Values bharo, phir server **restart** karo. `NEXT_PUBLIC_` wali value badle to live par dobara build bhi karo.
3. `npm run db:indexes`, `npm run seed:base`, phir `npm run seed:admin` chalao (command README me hai).
4. Check karo:

| Kya | Kaise |
|---|---|
| Database | `/api/health` khole, `db: "up"` aana chahiye |
| Kaunsi service configured hai | Admin → Settings → Integrations (sirf batata hai ki value bhari hai, sahi hai ya nahi ye nahi) |
| Maps | `/enquiry/new` par address search karo |
| WhatsApp / SMS / Email | Test enquiry banao, phir Admin → Notifications me `sent` / `failed` aur error dekho |
| Storage | Test document upload karke download karo |

## 12. Progress checklist

- [ ] MongoDB URI
- [ ] AUTH_SECRET, CRON_SECRET
- [ ] Domain aur APP_URL
- [ ] Storage (R2 / S3 / VPS disk)
- [ ] Google server key + browser key, budget alert
- [ ] Email SMTP + DNS records
- [ ] Meta business verification, token, 2 templates
- [ ] DLT registration, MSG91 key, 2 templates
- [ ] OTP_CHANNEL
- [ ] Cron job

Koi key galti se leak ho jaye (git, screenshot, chat) to usi provider ke dashboard me turant delete karke nayi banao.

---

Rates aur dashboard ke menu badalte rehte hain; paise dene se pehle official page dekh lo. Jaankari December 2026 ki hai; provider ke steps khud account banakar test nahi kiye gaye.
