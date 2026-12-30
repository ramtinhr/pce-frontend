'use client';
import { useEffect, useState, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  History,
  RefreshCw,
  ShieldCheck,
  WalletCards,
  MapPin,
  CheckCircle2,
} from 'lucide-react';
import Link from 'next/link';
import { Modal } from '@/components/ui';
import { VerificationCodeInput } from '@/components/verification-code-input';
import { useWithdrawalFactor } from '@/features/wallet/withdrawal-factor';
import { useApp } from '@/providers/app-provider';
import { useSession } from '@/lib/use-data';
import { api, ApiError, errorText } from '@/lib/api';
import s from './cash.module.css';

const labels = {
  pending: 'در انتظار نرخ',
  quoted: 'مشاهده پیشنهاد',
  settled: 'واریز شد',
  rejected: 'رد شده',
  cancelled: 'لغو شده',
};
export type Sale = {
  id: string;
  amount: number;
  asset: string;
  status: keyof typeof labels;
  address: string;
  created_at: string;
  verified_at: string | null;
  expires_at: string;
  rate: string;
  gross: string;
  net: string;
  fee: string;
  settled_at: string;
  receipt: string;
};
function expired(sale: Sale) {
  return sale.status === 'quoted' && Date.parse(sale.expires_at) <= Date.now();
}
function status(sale: Sale) {
  return expired(sale) ? 'پیشنهاد منقضی شد' : labels[sale.status];
}
function date(v: string) {
  return new Date(v).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
}
function value(amount: string | number, asset: string) {
  const [whole, fraction] = String(amount).split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? '.' + fraction : '') + ' ' + asset;
}
export function SaleHistory({
  created,
  historyRef,
}: {
  created?: Sale;
  historyRef: RefObject<HTMLElement | null>;
}) {
  const { demo } = useApp();
  const user = useSession().data?.user;
  const cache = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState(created?.id ?? '');
  const query = useQuery({
    queryKey: ['cash-sales', user?.id, offset],
    enabled: !!user && !demo,
    refetchOnMount: 'always',
    queryFn: ({ signal }) => api<{ sales: Sale[] }>('/cash/sales?offset=' + offset, { signal }),
    refetchInterval: selected ? 4000 : 15000,
  });
  const rows = query.data?.sales ?? [];
  const current = rows.find((o) => o.id === selected) ?? (created?.id === selected ? created : undefined);
  const settled = rows
    .filter((o) => o.status === 'settled')
    .map((o) => o.id)
    .join(',');
  useEffect(() => {
    if (settled) {
      void cache.invalidateQueries({ queryKey: ['wallet'] });
      void cache.invalidateQueries({ queryKey: ['entries'] });
    }
  }, [settled, cache]);
  return (
    <div className={s.side}>
      <section className={s.card} ref={historyRef}>
        <div className={s.row}>
          <h2>
            <History />
            فروش‌های من
          </h2>
          <button
            className={s.refresh}
            disabled={demo || query.isFetching}
            aria-label="بازخوانی فروش‌ها"
            onClick={() => void query.refetch()}
          >
            <RefreshCw size={17} />
          </button>
        </div>
        {query.isError ? (
          <p role="alert">دریافت فروش‌ها ممکن نشد. دوباره تلاش کنید.</p>
        ) : query.isPending && !demo ? (
          <p>در حال دریافت…</p>
        ) : !rows.length ? (
          <div className={s.empty}>
            <WalletCards size={32} />
            <strong>{offset ? 'درخواست دیگری ندارید' : 'هنوز فروشی ثبت نکرده‌اید'}</strong>
            <small>پیشنهاد قیمت و رسید واریز اینجا نمایش داده می‌شود.</small>
          </div>
        ) : (
          <div className={s.scroll}>
            {rows.map((row) => (
              <button className={s.ticket} key={row.id} onClick={() => select(row.id)}>
                <span>
                  <strong>{row.amount.toLocaleString('fa-IR')} دلار</strong> · <bdi>{row.asset}</bdi>
                  <small>{date(row.created_at)}</small>
                </span>
                <span className={s.tag} data-status={expired(row) ? 'expired' : row.status}>
                  {status(row)}
                </span>
                <ChevronLeft size={16} />
              </button>
            ))}
          </div>
        )}
        {(offset > 0 || rows.length === 50) && (
          <div className={s.row}>
            <button disabled={!offset} onClick={() => setOffset(offset - 50)}>
              جدیدتر
            </button>
            <button disabled={rows.length < 50} onClick={() => setOffset(offset + 50)}>
              قدیمی‌تر
            </button>
          </div>
        )}
      </section>
      <section className={s.card}>
        <h2>
          <ShieldCheck />
          از اسکناس تا کیف پول
        </h2>
        <ol className={s.steps}>
          <li>
            <span>۱</span>
            <div>
              بررسی پیشنهاد<small>پیش از مراجعه، مبلغ خالص، نشانی و مهلت پیشنهاد را بررسی کنید.</small>
            </div>
          </li>
          <li>
            <span>۲</span>
            <div>
              تحویل حضوری
              <small>با اصل کارت ملی و کل مبلغ مراجعه کنید. کد را فقط در حساب خودتان وارد کنید.</small>
            </div>
          </li>
          <li>
            <span>۳</span>
            <div>
              واریز به کیف پول
              <small>بعد از شمارش و تأیید اصالت اسکناس‌ها، رسید واریز را همین‌جا بررسی کنید.</small>
            </div>
          </li>
        </ol>
      </section>
      <Modal
        open={!!current}
        onOpenChange={(v) => {
          if (!v) select('');
        }}
        title={
          current?.status === 'settled'
            ? 'رسید واریز'
            : current?.status === 'quoted'
              ? 'پیشنهاد خرید دلار'
              : 'درخواست فروش دلار'
        }
        description={current ? status(current) + ' · ' + date(current.created_at) : ''}
      >
        {current && (
          <SaleDetail key={current.id + current.status} sale={current} refresh={() => void query.refetch()} />
        )}
      </Modal>
    </div>
  );
}
function Fact({ name, text }: { name: string; text: string }) {
  return (
    <div className={s.row}>
      <span>{name}</span>
      <bdi>{text}</bdi>
    </div>
  );
}
function SaleDetail({ sale, refresh }: { sale: Sale; refresh: () => void }) {
  const [accept, setAccept] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [retry, setRetry] = useState(0);
  const active = sale.status === 'quoted' && !expired(sale);
  const factor = useWithdrawalFactor(active, false);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  const left = sale.verified_at
    ? Math.ceil((Math.min(Date.parse(sale.verified_at) + 300000, Date.parse(sale.expires_at)) - now) / 1000)
    : 0;
  const wait = Math.ceil((retry - now) / 1000);
  async function submit(action: 'cancel' | 'code' | 'confirm') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ resend_in: number }>('/cash/sales/' + sale.id + '/' + action, {
        method: 'POST',
        body: action === 'confirm' ? { accept_quote: accept, code, authenticator_code: factor.code } : {},
      });
      if (action === 'code') {
        setSent(true);
        setRetry(Date.now() + result.resend_in * 1000);
      } else {
        setSent(false);
        refresh();
      }
      setCode('');
      factor.reset();
    } catch (e) {
      factor.handleError(e);
      setError(
        e instanceof ApiError && e.status === 409
          ? 'وضعیت یا اعتبار پیشنهاد تغییر کرده است. دوباره بررسی کنید.'
          : e instanceof ApiError && e.code === 'otp_intent_mismatch'
            ? 'برای همین پیشنهاد کد جدید بگیرید.'
            : errorText(e),
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.detail}>
      <Fact name="اسکناس تحویلی" text={value(sale.amount, 'USD')} />
      <Fact name="کیف پول مقصد" text={sale.asset} />
      {sale.status === 'pending' && <p>درخواست ثبت شد. تا دریافت نرخ و نشانی مرکز مراجعه نکنید.</p>}
      {sale.rate && (
        <div className={s.quote}>
          <Fact name="نرخ هر دلار" text={value(sale.rate, sale.asset)} />
          <Fact name="مبلغ ناخالص" text={value(sale.gross, sale.asset)} />
          <Fact name="کارمزد" text={value(sale.fee, sale.asset)} />
          <Fact name="واریز خالص" text={value(sale.net, sale.asset)} />
        </div>
      )}
      {expired(sale) && (
        <p role="alert">مهلت پیشنهاد تمام شده است. اسکناس تحویل ندهید و درخواست تازه‌ای ثبت کنید.</p>
      )}
      {active && (
        <>
          <p>
            <MapPin size={20} />
            {sale.address}
          </p>
          <Fact name="اعتبار تا" text={date(sale.expires_at)} />
          {left > 0 ? (
            <p role="status">
              <CheckCircle2 size={20} />
              پیشنهاد را تأیید کردید. تا پایان مهلت ثبت واریز توسط متصدی {left.toLocaleString('fa-IR')} ثانیه
              مانده است.
            </p>
          ) : (
            <>
              <label className={s.consent}>
                <input
                  type="checkbox"
                  checked={accept}
                  disabled={busy}
                  onChange={(e) => setAccept(e.target.checked)}
                />
                در مرکز تحویل هستم و مبلغ خالص واریز به کیف پول خود را می‌پذیرم.
              </label>
              <small>
                کد را به متصدی ندهید. تأیید تا ۵ دقیقه و حداکثر تا پایان اعتبار پیشنهاد معتبر است. پیامک جدید،
                کد برداشت یا تحویل قبلی را باطل می‌کند.
              </small>
              {sent && (
                <>
                  <VerificationCodeInput disabled={busy} value={code} onChange={setCode} />
                  {factor.field(busy, () => setError(''))}
                  <button
                    className={s.primary}
                    disabled={!accept || !factor.ready || busy || code.length !== 6}
                    onClick={() => void submit('confirm')}
                  >
                    تأیید مبلغ و تحویل اسکناس
                  </button>
                </>
              )}
              <button
                className={sent ? '' : s.primary}
                disabled={!accept || busy || wait > 0}
                onClick={() => void submit('code')}
              >
                {wait > 0
                  ? 'ارسال مجدد تا ' + wait.toLocaleString('fa-IR') + ' ثانیه'
                  : sent
                    ? 'ارسال مجدد'
                    : 'دریافت کد تأیید پیامکی'}
              </button>
            </>
          )}
        </>
      )}
      {sale.status === 'settled' && (
        <>
          <Fact name="شماره رسید" text={sale.receipt} />
          <Fact name="زمان واریز" text={date(sale.settled_at)} />
          <Link className={s.primary} href="/wallet">
            مشاهده کیف پول
          </Link>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {left <= 0 &&
        (sale.status === 'pending' || sale.status === 'quoted') &&
        (cancel ? (
          <div className={s.row}>
            <button disabled={busy} className={s.cancel} onClick={() => void submit('cancel')}>
              بله، فروش لغو شود
            </button>
            <button disabled={busy} onClick={() => setCancel(false)}>
              بازگشت
            </button>
          </div>
        ) : (
          <button className={s.cancel} disabled={busy} onClick={() => setCancel(true)}>
            لغو درخواست فروش
          </button>
        ))}
      <small>
        شناسه درخواست <bdi>{sale.id}</bdi>
      </small>
    </div>
  );
}
