import { useEffect, useState } from 'react';
import { ImagePlus, ShieldCheck, Trash2 } from 'lucide-react';
import { digits } from '@/lib/format';
import s from './cash.module.css';

export const emptyGuest = { full_name: '', phone: '', national_id: '', card: null as File | null };
type Guest = typeof emptyGuest;
function validNationalId(id: string) {
  if (!/^\d{10}$/.test(id) || /^(\d)\1{9}$/.test(id)) return false;
  const sum = [...id.slice(0, 9)].reduce((acc, d, i) => acc + Number(d) * (10 - i), 0) % 11;
  return Number(id[9]) === (sum < 2 ? sum : 11 - sum);
}
function errors(g: Guest) {
  return {
    full_name:
      !/^[\p{L}\p{M}‌' -]+$/u.test(g.full_name.trim()) || !/\p{L}.* \p{L}/u.test(g.full_name.trim())
        ? 'نام و نام خانوادگی را مطابق کارت ملی بنویسید.'
        : '',
    phone: !/^(?:09|\+989)\d{9}$/.test(g.phone) ? 'شماره همراه ایران را کامل وارد کنید.' : '',
    national_id: !validNationalId(g.national_id) ? 'کد ملی ۱۰ رقمی معتبر وارد کنید.' : '',
  };
}
export const guestValid = (g: Guest) => !!g.card && !Object.values(errors(g)).some(Boolean);
export async function guestBody(g: Guest) {
  const card = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(g.card!);
  });
  return { ...g, full_name: g.full_name.trim(), card };
}

export function GuestFields({ guest, change }: { guest: Guest; change: (g: Guest) => void }) {
  const [preview, setPreview] = useState('');
  const [fileError, setFileError] = useState('');
  const [touched, touch] = useState<Record<string, boolean>>({});
  const issues = errors(guest);
  useEffect(() => {
    if (!guest.card) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(guest.card);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [guest.card]);
  function field(key: keyof typeof issues, label: string, example: string, max: number) {
    const issue = touched[key] && issues[key];
    return (
      <div>
        <label htmlFor={'guest-' + key}>{label}</label>
        <input
          id={'guest-' + key}
          dir={key === 'full_name' ? 'rtl' : 'ltr'}
          inputMode={key === 'phone' ? 'tel' : key === 'national_id' ? 'numeric' : 'text'}
          autoComplete="off"
          maxLength={max}
          value={guest[key]}
          placeholder={example}
          aria-invalid={!!issue}
          onBlur={() => touch({ ...touched, [key]: true })}
          onChange={(e) =>
            change({
              ...guest,
              [key]: key === 'full_name' ? e.target.value : digits(e.target.value).replace(/[\s-]/g, ''),
            })
          }
        />
        {issue && <small role="alert">{issue}</small>}
      </div>
    );
  }
  return (
    <div className={s.guest}>
      <div className={s.guestIntro}>
        <ShieldCheck size={20} />
        <div>
          <strong>نیازی به ثبت‌نام گیرنده نیست</strong>
          <small>
            هنگام تحویل، گیرنده باید اصل کارت ملی را همراه داشته باشد. کد تحویل به موبایل خودش پیامک می‌شود.
          </small>
        </div>
      </div>
      {field('full_name', 'نام و نام خانوادگی گیرنده', 'مطابق کارت ملی', 100)}
      <div className={s.guestPair}>
        {field('phone', 'موبایل گیرنده', '0912 000 0000', 15)}
        {field('national_id', 'کد ملی گیرنده', '۱۰ رقم', 10)}
      </div>
      <label htmlFor="guest-card">تصویر روی کارت ملی</label>
      <div className={s.cardUpload}>
        {guest.card && preview ? <img src={preview} alt="پیش‌نمایش کارت ملی" /> : <ImagePlus size={25} />}
        <span>
          {guest.card ? 'تغییر تصویر' : 'انتخاب تصویر کارت ملی'}
          <small>JPG یا PNG، حداکثر ۳ مگابایت</small>
        </span>
        <input
          id="guest-card"
          type="file"
          accept="image/jpeg,image/png"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 3145728 || !file.size) {
              setFileError('تصویر JPG یا PNG تا ۳ مگابایت انتخاب کنید.');
              change({ ...guest, card: null });
              return;
            }
            setFileError('');
            change({ ...guest, card: file });
          }}
        />
      </div>
      {guest.card && (
        <button type="button" className={s.removeImage} onClick={() => change({ ...guest, card: null })}>
          <Trash2 size={15} />
          حذف تصویر
        </button>
      )}
      {fileError && <small role="alert">{fileError}</small>}
      <small>
        با رضایت گیرنده، عکس واضحی از تمام گوشه‌های کارت بارگذاری کنید. تصویر پس از تحویل، رد یا لغو درخواست
        از پرونده حذف می‌شود.
      </small>
    </div>
  );
}
