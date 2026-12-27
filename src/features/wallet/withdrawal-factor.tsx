import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Field } from '@/components/ui';
import { VerificationCodeInput } from '@/components/verification-code-input';
import { api, ApiError } from '@/lib/api';

export function useWithdrawalFactor(active: boolean, mandatory: boolean) {
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);
  const security = useQuery({
    queryKey: ['account-security'],
    queryFn: () => api<{ enabled: boolean; available: boolean }>('/settings/security'),
    enabled: active,
    retry: false,
  });
  const enabled = security.data?.enabled;
  const enrolled = security.isSuccess && enabled && security.data.available;
  const ready =
    security.isSuccess && (enabled ? security.data.available && code.length === 6 : !mandatory);

  function reset() {
    setCode('');
    setInvalid(false);
  }
  function handleError(error: unknown) {
    if (!(error instanceof ApiError) || !error.code.startsWith('authenticator_')) return;
    setCode('');
    setInvalid(true);
    if (error.code !== 'authenticator_invalid') void security.refetch();
  }
  function field(busy: boolean, clearError: () => void) {
    if (security.isError)
      return (
        <button
          type="button"
          className="text-[var(--accent-dark)]"
          onClick={() => void security.refetch()}
        >
          بررسی وضعیت احراز هویت ناموفق بود. تلاش دوباره
        </button>
      );
    if (!security.data) return <p role="status">در حال بررسی وضعیت احراز هویت…</p>;
    if (!enabled && !mandatory) return null;
    if (!security.data.available) return <p role="alert">سرویس احراز هویت فعلاً در دسترس نیست.</p>;
    if (!enabled)
      return (
        <p>
          برای برداشت رمزارز، ابتدا{' '}
          <Link className="text-[var(--accent-dark)] underline" href="/settings">
            Google Authenticator را در تنظیمات فعال کنید
          </Link>
          .
        </p>
      );
    return (
      <Field
        label="کد Google Authenticator"
        hint="اگر کد فعلی را برای ورود استفاده کرده‌اید، منتظر کد بعدی بمانید."
      >
        <VerificationCodeInput
          masked
          autoFocus={mandatory}
          value={code}
          disabled={busy}
          invalid={invalid}
          onChange={(value) => {
            setCode(value);
            setInvalid(false);
            clearError();
          }}
        />
      </Field>
    );
  }
  return {
    ready,
    enrolled,
    enabled,
    code: enabled ? code : undefined,
    invalid,
    reset,
    handleError,
    field,
  };
}
