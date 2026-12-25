export function normalizeEgyptianPhone(value) {
  return value.trim().replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[\s()-]/g, '').replace(/^0020/, '+20');
}
export const isEgyptianMobile = value => /^(?:\+20|0)1[0125]\d{8}$/.test(value);
