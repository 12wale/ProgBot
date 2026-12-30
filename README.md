# Bac Programming Telegram Bot

بوت Telegram لمساعدة طلاب البكالوريا على التدريب على البرمجة باستخدام **Vercel Functions** و**Supabase PostgreSQL** و**Gemini API**.

المبدأ الأساسي: لا يتم استدعاء Gemini عند كل سؤال أو إجابة، بل فقط عند انخفاض مخزون الأسئلة لدرس معين، مع قفل توليد (Generation Lock) لمنع الاستدعاءات المتزامنة.

## هيكل المشروع

```text
├── api/
│   └── telegram.ts                 # Vercel Webhook endpoint
├── src/
│   ├── bot/
│   │   ├── handlers/
│   │   │   ├── start.ts            # /start و /help
│   │   │   ├── topics.ts           # /topics واختيار الدرس والسؤال التالي
│   │   │   └── answers.ts          # تصحيح الإجابات محليًا
│   │   └── keyboards/
│   │       └── index.ts            # أزرار Telegram التفاعلية
│   ├── services/
│   │   ├── question.service.ts     # إدارة المخزون والقفل والتصحيح
│   │   ├── generation.service.ts   # توليد دفعات الأسئلة عبر Gemini
│   │   ├── validation.service.ts   # التحقق من المخرجات وبصمة منع التكرار
│   │   └── telegram.service.ts     # إعداد Telegraf وتسجيل الأوامر
│   ├── repositories/
│   │   ├── topic.repository.ts     # قراءة الدروس من Supabase
│   │   └── question.repository.ts  # قراءة وحفظ الأسئلة والأقفال
│   ├── lib/
│   │   ├── config.ts               # قراءة متغيرات البيئة والتحقق منها
│   │   ├── supabase.ts             # عميل Supabase (service_role)
│   │   └── gemini.ts               # عميل @google/genai
│   └── types/
│       └── question.ts             # الأنواع المشتركة
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql  # الجداول والفهارس وRLS ودوال القفل
│   └── seed.sql                    # بيانات تجريبية اختيارية
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
└── vercel.json
```

## الإعداد والتشغيل

### 1. تثبيت الحزم

```bash
npm install
npm run typecheck
```

### 2. إعداد Supabase

1. أنشئ مشروعًا جديدًا في Supabase.
2. نفّذ ملف `supabase/migrations/001_initial_schema.sql` في **SQL Editor**.
3. (اختياري للاختبار) نفّذ ملف `supabase/seed.sql` لإضافة درس وسؤالين تجريبيين.

### 3. متغيرات البيئة

انسخ `.env.example` إلى `.env` (أو أضف المتغيرات في Vercel Project Settings):

- `BOT_TOKEN`: توكن البوت من BotFather.
- `TELEGRAM_WEBHOOK_SECRET`: سلسلة عشوائية سرية للتحقق من طلبات Webhook.
- `SUPABASE_URL`: رابط مشروع Supabase.
- `SUPABASE_SERVICE_ROLE_KEY`: مفتاح `service_role` (للـ Backend فقط).
- `GEMINI_API_KEY`: مفتاح Gemini API.
- `GEMINI_MODEL`: اسم النموذج (افتراضيًا `gemini-2.5-flash`).

### 4. استخراج المحتوى والأسئلة من ملفات PDF (الصف الأول والثاني الثانوي)

تم تجهيز فهارس جميع الكتب الثلاثة:
- **الصف الأول الثانوي** (`ICT_Ar_Sec1_T1.pdf`) ← `data/ict-units.json` (13 وحدة)
- **الصف الثاني الثانوي — الجزء الأول** (`برمجة 2ث جزء اول.pdf`) ← `data/sec2-part1-units.json` (الفصول 1–4)
- **الصف الثاني الثانوي — الجزء الثاني** (`برمجة 2ث جزء ثاني.pdf`) ← `data/sec2-part2-units.json` (الفصول 5–7)

```bash
# الصف الأول الثانوي (وحدة واحدة أو الكل)
npm run import:sec1 -- --unit 1
npm run import:sec1 -- --all --questions 10

# الصف الثاني الثانوي - الجزء الأول (الفصول 1 إلى 4)
npm run import:sec2-p1 -- --all --questions 10

# الصف الثاني الثانوي - الجزء الثاني (الفصول 5 إلى 7)
npm run import:sec2-p2 -- --all --questions 10

# رفع ملف JSON بعد المراجعة إلى Supabase بدون إعادة استدعاء Gemini
npm run import:pdf -- --from-json data/extracted/sec2-ch01-it-and-society.json
```

### 5. النشر وضبط Webhook

1. انشر المشروع على Vercel.
2. اربط Telegram Webhook برابط `https://<your-domain>/api/telegram` مع `secret_token`:

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<your-domain>/api/telegram",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>"
  }'
```
