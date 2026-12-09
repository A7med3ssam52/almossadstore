// أدوات توحيد النص في البحث
// المشكلة: أسماء المنتجات مخزّنة بأرقام عربية-هندية (٧١٥)، فالبحث بـ715 لا يجد شيئًا.
// الحل: نحوّل الأرقام في الطرفين (الطلب والاسم) لشكل واحد قبل المقارنة، وندعم الشكلين في استعلام قاعدة البيانات.

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC = '۰۱۲۳۴۵۶۷۸۹';
const WESTERN = '0123456789';

/** يحوّل أي أرقام عربية-هندية (٠-٩) أو فارسية (۰-۹) إلى أرقام إنجليزية */
export const toWesternDigits = (value) =>
  String(value ?? '').replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabicIndex = ARABIC_INDIC.indexOf(digit);
    if (arabicIndex > -1) return WESTERN[arabicIndex];
    const easternIndex = EASTERN_ARABIC.indexOf(digit);
    return easternIndex > -1 ? WESTERN[easternIndex] : digit;
  });

/** يحوّل الأرقام الإنجليزية إلى أرقام عربية-هندية */
export const toArabicIndicDigits = (value) =>
  String(value ?? '').replace(/[0-9]/g, (digit) => ARABIC_INDIC[Number(digit)]);

/**
 * ينظّف كلمة البحث لتصلح داخل فلتر PostgREST (or / ilike)
 * يحذف الرموز التي تكسر الصيغة: , ( ) " \ بالإضافة إلى رموز البحث % _ *
 */
export const sanitizeSearchTerm = (value) =>
  String(value ?? '')
    .replace(/[,()"\\%_*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * يرجع كل الأشكال المحتملة لكلمة البحث: بالإنجليزي، وبالعربي-هندي، وبالشكل المكتوب
 * مثال: "715" → ["715", "٧١٥"]   و "٧١٥" → ["715", "٧١٥"]
 */
export const digitVariants = (value) => {
  const cleaned = sanitizeSearchTerm(value);
  if (!cleaned) return [];
  const western = toWesternDigits(cleaned);
  const variants = [western, toArabicIndicDigits(western), cleaned];
  return [...new Set(variants.filter(Boolean))];
};

/** توحيد النص للمقارنة محليًا: أرقام إنجليزية + حروف موحّدة + بدون تشكيل + مسافات مضبوطة */
export const normalizeSearchText = (value) =>
  toWesternDigits(value)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** هل نص المنتج يطابق كلمة البحث (كل كلمة على حدة) بأي شكل من أشكال الأرقام */
export const matchesSearch = (text, query) => {
  const tokens = normalizeSearchText(query).split(' ').filter(Boolean);
  if (!tokens.length) return true;
  const haystack = normalizeSearchText(text);
  return tokens.every((token) => haystack.includes(token));
};

/**
 * يبني فلتر PostgREST للبحث في أسماء المنتجات بحيث يشتغل مع الأرقام العربية والإنجليزية
 * ويسمح بأكثر من كلمة (كل الكلمات لازم تتحقق)
 * الناتج يمرَّر إلى ‎.or(...)‎ في supabase-js
 */
export const buildProductSearchFilter = (value, column = 'name') => {
  const tokens = sanitizeSearchTerm(value).split(' ').filter(Boolean);
  if (!tokens.length) return '';
  const groups = tokens.map((token) => {
    const clauses = digitVariants(token).map((variant) => `${column}.ilike.*${variant}*`);
    return clauses.length === 1 ? clauses[0] : `or(${clauses.join(',')})`;
  });
  if (groups.length === 1) return digitVariants(tokens[0]).map((v) => `${column}.ilike.*${v}*`).join(',');
  return `and(${groups.join(',')})`;
};
