/**
 * اعتبارسنجی و تبدیل ایمن تصاویر بارگذاری‌شده (لوگوی کارگاه، مهر و امضا) به Data URL پایدار
 */

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export const MAX_IMAGE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export type ImageUploadValidationResult =
  | {
      ok: true;
      dataUrl: string;
      fileName: string;
    }
  | {
      ok: false;
      error: string;
    };

export function validateAndReadImageFile(file: File): Promise<ImageUploadValidationResult> {
  return new Promise((resolve) => {
    const mime = (file.type || '').toLowerCase();
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const validExt = ['png', 'jpg', 'jpeg', 'webp'].includes(ext);

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime) && !validExt) {
      resolve({
        ok: false,
        error: 'فرمت فایل مجاز نیست. فقط تصاویر با فرمت PNG، JPG یا WEBP پشتیبانی می‌شوند.',
      });
      return;
    }

    if (file.size > MAX_IMAGE_FILE_BYTES) {
      resolve({
        ok: false,
        error: 'حجم فایل تصویر بیش از حد مجاز (حداکثر ۲ مگابایت) است. لطفاً تصویر کم‌حجم‌تری انتخاب نمایید.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        resolve({
          ok: false,
          error: 'خواندن فایل تصویر ناموفق بود. لطفاً یک فایل تصویری معتبر انتخاب کنید.',
        });
        return;
      }
      resolve({
        ok: true,
        dataUrl: result,
        fileName: file.name,
      });
    };
    reader.onerror = () => {
      resolve({
        ok: false,
        error: 'خطا در خواندن فایل از سیستم. لطفاً مجدداً تلاش کنید.',
      });
    };
    reader.readAsDataURL(file);
  });
}
