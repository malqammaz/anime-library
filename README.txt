مكتبة الأنمي

المزامنة التلقائية:
- الإجراء Sync anime library يعمل كل 12 ساعة: 03:17 و15:17 بتوقيت الأردن (00:17 و12:17 UTC). قد يتأخر البدء حسب ازدحام GitHub.
- تعمل المهمة على GitHub Actions وتكتب في Supabase باستخدام SUPABASE_CATALOG_SECRET. يُستخدم GITHUB_TOKEN فقط عند تفعيل نسخ ملفات الفيديو.
- أضف رابط صفحة الأنمي إلى جدول public.animes في Supabase. يملأ الإجراء الاسم والصورة والحلقات عند المزامنة التالية.
- يتم تحليل HTML فقط دون تشغيل إعلانات أو مشغلات الفيديو. بعض الروابط التي تعتمد على JavaScript قد لا تظهر.
- يعيد الإجراء قراءة المكتبة قبل الحفظ ويحاول مجدداً عند تعارض الإصدار، ولا يعيد أنمي حُذف أثناء التشغيل.
- تُحفظ النتائج الناجحة أولاً؛ أخطاء جمع بيانات الكتالوج أو حفظها تجعل التشغيل يظهر فاشلاً مع ملخص في Actions حتى يمكن مراجعتها. عند تعذّر جلب الروابط تُحفظ الحلقة الجديدة بقائمة روابط فارغة، وتبقى روابط الحلقات الموجودة. عند نجاح الجلب تُحدّث الروابط التي تديرها المزامنة.
- حد الجمع 90 دقيقة افتراضياً وحد التشغيل 180 دقيقة. الحد الفردي 300 حلقة أو 10 دقائق لكل أنمي. لا تتداخل تشغيلات المزامنة.
- للتشغيل اليدوي: Actions ← Sync anime library ← Run workflow.
- تشغيلات Linux القياسية في المستودعات العامة مجانية وفق سياسة GitHub الحالية. قد يعطل GitHub الجداول في المستودعات العامة بعد 60 يوماً دون نشاط؛ أعد تفعيل الإجراء من Actions عند الحاجة.
- للمطورين: npm ci. تجربة قراءة فقط: npm run sync -- --dry-run --limit=1.
- يجمع مجلد tools/scraping ملفات المزامنة. يبدأ التشغيل من sync-library.mjs وتُقرأ الإعدادات من sync-settings.mjs.
- يحتوي sources على ملفات Yalanime وAnime Slayer، وcatalog على دمج البيانات وحفظها، وmirror على نسخ الفيديو إلى GitHub Releases.
- لتشغيل اختبار جمع الحلقات من صفحات متعددة، استخدم npm run test:sync.
- tools/scraping/sources/yalanime-collector.js مبني على سكربت sync-anime-library.js في malqammaz/script-browser-scripts عند commit 727010b؛ حدّث النسخة عند تغيير محددات الموقع.

التنقل: الأنمي ← الحلقات ← روابط المشاهدة، والروابط تفتح في نفس الصفحة.

تحميل آخر الحلقات لكل أنمي (30 افتراضياً):
- فعّل ENABLE_VIDEO_MIRROR بقيمة true من Settings → Secrets and variables → Actions → Variables إذا عندك إذن بإعادة نشر الفيديوهات.
- تنزيل ملفات MEGA يتم على جهاز GitHub Actions. يحفظ الإجراء الملفات في إصدار episode-videos ويضيف رابط «تحميل من GitHub» بجانب روابط الحلقة الأصلية.
- يتخطى تنزيل أي حلقة موجودة في الإصدار، ويحتفظ بالملفات الأقدم. إذا تعذر تحميل حلقة تبقى روابطها الأصلية متاحة وتظهر المشكلة في سجل التشغيل.
واجهة داكنة تدعم العرض على الهاتف، مع البحث والترتيب بالاسم وعرض الأنميات كبطاقات أو قائمة.
تظهر أعداد الحلقات ومصادر المشاهدة في واجهة المكتبة.
زر «وضع علامة كمُشاهد» لكل حلقة يقرأ ويكتب إلى سجل المشاهدة المشترك في Supabase.
تقرأ الواجهة الأنميات والحلقات من Supabase. تُعرض نسخة المتصفح المخزنة مؤقتاً عند تعذّر الاتصال.

الإعداد والنقل:
1. شغّل supabase/relational-catalog.sql في SQL Editor مرة واحدة بعد إعداد صلاحيات قاعدة البيانات السابقة.
2. تأكّد من وجود SUPABASE_CATALOG_SECRET في GitHub Actions على المستودع.
3. أضف روابط الأنميات في Supabase، ثم انشر الكود وشغّل Sync anime library على main. تعمل المزامنة مباشرةً مع قاعدة البيانات.
4. عدّل public.animes وpublic.episodes مباشرةً من Table Editor في لوحة Supabase. لإضافة أنمي باليد، اضبط source_urls على كائن الروابط واترك id لقاعدة البيانات. يمكن ترك العنوان والصورة فارغين حتى المزامنة التالية. حذف الأنمي يحذف حلقاته التابعة.
5. شغّل supabase/catalog-recovery.sql مرة واحدة في SQL Editor لتفعيل النسخ الاحتياطي والاستعادة.

إذا كان animes.id من نوع text في مشروعك الحالي، شغّل supabase/anime-numeric-ids.sql مرة واحدة في SQL Editor. يُرقّم الأنميات بترتيب عرضها السابق ويحدّث episodes.anime_id تلقائياً.

إعدادات المزامنة العامة
من Settings → Secrets and variables → Actions → Variables أضف القيم التي تريد تغييرها.
MIRROR_EPISODES_PER_ANIME = 30 (1–300): عدد أحدث الحلقات المحفوظة لكل أنمي. خفض العدد لا يحذف الملفات القديمة.
MIRROR_PARALLEL_DOWNLOADS = 3 (1–8): عدد التنزيلات المتزامنة.
MIRROR_DOWNLOAD_MINUTES = 120 (1–170): الحد الأقصى لتنزيل الملف الواحد.
COLLECTION_MINUTES = 90 (1–160): الوقت المتاح لجمع بيانات الأنمي.
ENABLE_VIDEO_MIRROR = true لتفعيل نسخ الفيديو. حد التشغيل الكلي 180 دقيقة، ويتوقف بدء أعمال النسخ عند الدقيقة 170.
مثال: اضبط MIRROR_EPISODES_PER_ANIME على 10 لحفظ آخر عشر حلقات من كل أنمي.

يسجل الملخص نتيجة جمع الكتالوج وحفظه ثم مشكلات نسخ الفيديو. عند حظر مصدر MEGA يحفظ النظام بصمة الرابط ويتخطاه في التشغيلات التالية. يُجرَّب الرابط الجديد تلقائياً. لإعادة تجربة الروابط المحظورة يدوياً اختر retry_blocked عند تشغيل Sync anime library.
تعرض صفحة أحدث الحلقات خمس حلقات في كل دفعة، ووقت آخر تشغيل مزامنة ناجح عند توفر بيانات GitHub.

النسخ الاحتياطي والاستعادة
في Actions → Reset anime library اختر main. اختر reset واكتب RESET CATALOG. تنشئ قاعدة البيانات نسخة خاصة من صفوف الأنمي والحلقات وتحفظها مع عملية الحذف في معاملة واحدة.
لاستعادة آخر نسخة اختر restore واكتب RESTORE CATALOG في الإجراء نفسه. تتطلب الاستعادة كتالوجاً فارغاً بنفس رقم مراجعة إعادة الضبط، وتحافظ على المعرّفات وتواريخ الحلقات. هذه النسخة داخل قاعدة البيانات مخصصة للتراجع عن إعادة الضبط.
تختبر Project checks عملية إعادة الضبط والاستعادة على قاعدة بيانات مؤقتة عند فتح طلب دمج.

واجهة Vue
- للتطوير: npm install --prefix frontend ثم npm run dev --prefix frontend.
- للبناء: npm run build --prefix frontend. ينتج البناء مجلد frontend/dist.
- ينشر GitHub Actions واجهة Vue إلى GitHub Pages عند التحديث على main.
- ملفات الواجهة في frontend/src. مسارات الصفحات في router/index.js، وتبقى روابط الحلقات القديمة صالحة.

استئناف التشغيل
- نفّذ supabase/episode-progress.sql في SQL Editor قبل نشر ميزة استئناف التشغيل.
- يحفظ المشغّل وقت التشغيل في Supabase كل عشر ثوانٍ وعند الإيقاف المؤقت أو نقل موضع التشغيل. الموضع مشترك بين زوار المكتبة مثل سجل المشاهدة.

تصميم واجهة البث
- نفّذ supabase/episode-progress-ui.sql بعد episode-progress.sql لإظهار موضع ومدة التشغيل الفعليين في متابعة المشاهدة وبين الأجهزة. لا يحذف هذا التحديث البيانات السابقة. المشغّل القديم يبقى متوافقاً، وتظهر المدة بعد حفظ موضع جديد من الواجهة الحديثة.
- شغّل supabase/latest-episodes.sql فقط إذا لم تكن قد أعددته سابقاً لإظهار ترتيب إضافة الحلقات الجديدة. لا تُختلق تواريخ أو مدد للحلقات التي لا تتوفر بياناتها.
- تتوفر تصفية حسب حالة المشاهدة، وعرض الحلقات كشبكة أو قائمة، ومصادر بديلة تحت المشغّل الداخلي، وأدوات الصوت والسرعة والتنقل.

V3: إعدادات وموثوقية المكتبة
- شغّل supabase/watch-history-v3.sql بعد shared-watch-history.sql لتحويل معرّفات المشاهدة إلى معرّفات ثابتة. تُحفظ المفاتيح القديمة؛ التطابقات غير الفريدة لا تُنقل تلقائياً.
- شغّل supabase/shared-preferences.sql. تُشارك المفضلة والإعدادات والإخفاء ومقاطع التخطي بين كل الأجهزة دون حساب أو تسجيل دخول. تُخزن التغييرات مؤقتاً على الجهاز وتُزامن عند عودة الاتصال. الكتابة عامة مثل سجل المشاهدة.
- لدعم صور الحلقة أضف thumbnail في details؛ ولمعاينة الخط الزمني أضف timelineThumbnails (start,end,url)؛ وللتخطي أضف segments (kind:intro/outro,start,end). لا تُخمن الواجهة أوقات المقاطع أو الصور. يمكن تحديد مقاطع التخطي في المشغّل.
- التطبيق قابل للتثبيت في المتصفحات الداعمة. يُخزن الغلاف والأصول الثابتة محلياً، وليس ملفات الفيديو.
- فحوص الكود: npm run typecheck --prefix frontend، npm run lint --prefix frontend. التنسيق: npm run format --prefix frontend. TypeScript تدريجي، لا تزال مكونات Vue الحالية JavaScript.

V4 performance: run supabase/catalog-revision.sql in the Supabase SQL Editor to enable a small revision-only request for unchanged catalog data. This optional migration changes no records; older database deployments fall back to the original full catalog endpoint. The frontend uses cached catalog data while refreshing, throttles repeated requests and versions service-worker caches per build.

إدارة مصادر الأنمي
- يتطلب التحديث وجود source_urls من نوع JSONB وترحيل الروابط مسبقًا. بعد latest-episodes.sql نفّذ supabase/multiple-source-urls.sql لتحديث دوال القراءة والحفظ قبل أول مزامنة. أوقف المزامنة أثناء النشر. لا تُعد تشغيل ملف إنشاء الجداول على قاعدة قائمة.
- مثال {"yalanime":"https://yalanime.com/anime/example/","anime_slayer":null}
- استخدم صفحة HTTPS مباشرة لكل مصدر مُصرّح به. تُتجاهل القيم الفارغة. لا بحث بالاسم. Yalanime لجمع البيانات، وAnime Slayer ضمن مرحلة نسخ الفيديو عند تفعيلها، ويعمل منفردًا برابط https://animeslayer.to/e/Example حتى لو لم يوجد رابط Yalanime.
- لتعديل الروابط شغّل node tools/admin-server.mjs بعد ضبط SUPABASE_CATALOG_SECRET في بيئة الخادم المحلي فقط. افتح http://127.0.0.1:4317 واختر الأنمي. امسح الرابط ثم احفظ لتعطيل مصدر. لا تنشر الخادم على الإنترنت.
- تُحفظ مفاتيح المصادر الأخرى. لإضافة مزوّد سجّل النطاق والمسار في tools/scraping/sources/providers.mjs وأضف معالج الجمع واختباراته. تظهر الحقول تلقائيًا.
- بعد الدمج واختبار القراءة والتعديل والمزامنة والتحقق من الروابط والنسخة الاحتياطية، يمكن تنفيذ ملف supabase/manual/drop-old-source.sql يدويًا فقط. لا تستخدمه أثناء تشغيل الكود السابق.

لوحة المزامنة والمشغّل
- شغّل npm ci ثم node tools/admin-server.mjs مع SUPABASE_CATALOG_SECRET. يلزم الإصدار الذي يحدّث الصفوف المرسلة فقط من multiple-source-urls.sql. بيانات الإدارة ضمن animes.details وتظهر عبر RPC العام، فلا تضع أسرارًا فيها. يضيف library-insights.sql اختياريًا عروضًا خاصة للاستعلام دون نسخ الصفوف.
- احفظ الروابط أولًا ثم أعد اختيار الأنمي لضبط الإعدادات. تحدد الأولوية ترتيب ملفات الفيديو المصرّح بها (عند التعادل يبدأ Yalanime). تبقى البيانات الوصفية من Yalanime. لا يؤدي تعطيل مزوّد إلى حذف رابطه.
- اختر الحالة والموعد بالتوقيت المحلي، وأدخل نفس اسم السلسلة لربط مواسمها. المواعيد يدوية، ويفحص التشغيل المجدول الموعد عند بدايته. المزامنة لا توقظ GitHub عند موعد كل حلقة. استخدم رقم الحلقة للتحديث الفردي. يفرض التشغيل اليدوي فحص البيانات حتى للمكتمل، ولا يتجاوز تعطيل المصدر أو يحذف ملفًا صالحًا.
- المزامنة المحلية تعمل في عملية فرعية. نسخ الفيديو يتطلب ENABLE_VIDEO_MIRROR=true وGITHUB_TOKEN بصلاحيات الإصدار وffprobe وmegatools وChrome. تعرض اللوحة مساحة إصدار episode-videos وحالة آخر إجراء عند توفر GitHub. يشير HTTP إلى استجابة الصفحة فقط. يشمل التشخيص الفجوات والروابط المفقودة وآخر 12 نتيجة لكل أنمي. فحص الفيديو قبل الرفع يتحقق من المسار والمدة والحجم والبصمة عند توفرها، ولا يفك ترميز كل إطار.
- تُجمع سلسلتان معًا وتُحفظ كل سلسلة فور انتهائها. لا تُستأنف بايتات تحميل منقطع. يعيد التشغيل اكتشاف الأعمال الناقصة مع تخطي الروابط المحفوظة. SYNC_ANIME_ID يحدد سلسلة وSYNC_EPISODE يحدد حلقة ضمنها.
- فعّل إشعارات التحديث من جدول الأسبوع. يعمل الفحص كل خمس دقائق أثناء فتح الواجهة خارج المشغل. الساعات تقدير من السجل. يتطلب التخطي التلقائي علامات مقدمة ونهاية محفوظة. الضغط المطول يسرّع الفيديو، والتبديل يعمل بين روابط فيديو HTTPS مباشرة. تظهر الشاشة البعيدة فقط إذا أعلن المتصفح عن جهاز متوافق عبر Remote Playback.

دليل تنظيم الكود
- يبدأ npm run sync من tools/scraping/sync-library.mjs. يختار plan.mjs الأعمال ويكتب report.mjs ملخص GitHub Actions.
- sources/providers.mjs للتحقق من روابط المصادر. يتولى yalanime.mjs الطلبات ويحلل yalanime-collector.js الصفحات من خلال دالة مستوردة مباشرة.
- catalog/collect-catalog.mjs لتشغيل المهام، وlibrary-merge.mjs لدمج النتائج، وsave-collected.mjs لحفظ التغييرات وإعادة المحاولة عند تعارض الإصدارات.
- mirror/video-mirror.mjs ينسّق الفيديو. تختص assets.mjs بالمفاتيح والفهرس، وrelease-storage.mjs باتصال GitHub، وmega.mjs بالتنزيل، وinspect-video.mjs بفحص الوسائط.
- tools/admin-server.mjs لمسارات لوحة التحكم وtools/admin/validation.mjs للتحقق من المدخلات.
- في frontend/src تجد مراقبة الحلقات في composables/useEpisodeAlerts.js وإيماءات الفيديو في player/videoGestures.js.
- بعد npm ci وnpm ci --prefix frontend شغّل npm run test:sync وnode --test tools/*.test.mjs. لفحص الواجهة شغّل npm run lint وnpm run typecheck وnpm run build من مجلد frontend.


Library operations
Apply supabase/library-operations.sql after multiple-source-urls, delete-anime,
delete-episode and pages-admin. Deploy the matching workflow and frontend together.
Only the library owner can edit titles and URLs, queue sync or replacement requests,
and back up or restore missing records. Backups contain catalog rows and links,
not media files, auth users or viewing history. Restore never overwrites existing rows.
Requests run at the next full sync (03:17 and 15:17 Asia/Amman), or start Sync anime
library manually on main. No repository credentials are shipped to the admin page.
Failed requests remain queued. See the ten latest reports on admin.html and the
sync-report artifact in Actions. Inventory compares release metadata with links,
without downloading every existing video. Unreferenced files are reported for review.

Apply supabase/release-safety.sql after supabase/library-operations.sql and before
deploying the cleanup worker. The worker claims each unreferenced release URL
immediately before deletion. A concurrent restore of the same URL must retry
after cleanup finishes. An interrupted claim expires after two minutes.
The player hides missing release links until a later inventory confirms the file.

Anime4up
Apply supabase/anime4up.sql after release-safety.sql. Paste a series or episode
URL from anime4up.boats into the optional anime4up field. Only the selected series
ID is used. Existing video names and working GitHub links are preserved.
The video mirror requires Chrome and the existing MEGA downloader. The first-party
episode list and a supported MEGA player are required. A verification page is
reported as an issue and is never treated as an empty series. No challenge is solved.
To check a specific URL without saving or downloading anything, after npm ci run
node --input-type=module -e "import {readPage} from './tools/scraping/sources/anime4up.mjs'; console.log([... (await readPage(process.argv[1],Date.now()+60000)).keys()])" "YOUR_ANIME4UP_URL"
