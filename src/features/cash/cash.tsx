'use client';
import { useState, useEffect, useRef } from 'react';
import { emptyGuest, guestBody, guestValid, GuestFields } from './guest';
import { SaleHistory, type Sale } from './sales';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpLeft,
  Banknote,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleCheck,
  Clock3,
  Copy,
  Crosshair,
  History,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UserRound,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import { Modal } from '@/components/ui';
import { VerificationCodeInput } from '@/components/verification-code-input';
import { useWithdrawalFactor } from '@/features/wallet/withdrawal-factor';
import { useSession } from '@/lib/use-data';
import { useApp } from '@/providers/app-provider';
import { api, ApiError, errorText } from '@/lib/api';
import { digits } from '@/lib/format';
import { cities } from './locations';
import s from './cash.module.css';

const labels = {
  pending: 'در انتظار بررسی',
  approved: 'آماده تحویل',
  completed: 'تحویل شد',
  rejected: 'رد شده',
  cancelled: 'لغو شده',
};
type Pickup = {
  released_at: string | null;
  id: string;
  address: string;
  buyer_verified: string | null;
  receiver_verified: string | null;
};
type Order = {
  id: string;
  amount: number;
  buyer: string;
  receiver: string | null;
  guest_name?: string;
  phone_suffix?: string;
  status: keyof typeof labels;
  created_at: string;
  pickups: Pickup[];
};
const money = (amount: number) => amount.toLocaleString('fa-IR') + ' دلار';
const date = (value: string) =>
  new Date(value).toLocaleDateString('fa-IR', { day: 'numeric', month: 'long', year: 'numeric' });
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function Notes() {
  return (
    <svg className={s.notes} viewBox="0 0 220 145" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="cashInk" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#b5f6d5" />
          <stop offset="1" stopColor="#39c5a2" />
        </linearGradient>
        <pattern id="engraving" width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 5 5 0" stroke="#08624f" strokeWidth=".6" opacity=".27" />
        </pattern>
      </defs>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={
            'translate(' + (25 + i * 5) + ' ' + (26 + i * 7) + ') rotate(' + (-22 + i * 8) + ' 80 38)'
          }
        >
          <rect
            width="154"
            height="78"
            rx="8"
            fill={i === 2 ? 'url(#cashInk)' : i ? '#62c6a9' : '#328d7b'}
            stroke="#125f52"
            strokeWidth="2"
          />
          <rect width="142" height="66" x="6" y="6" rx="4" fill="url(#engraving)" stroke="#17755c" />
          <path
            d="M17 11H137Q137 18 143 18V60Q137 60 137 67H17Q17 60 11 60V18Q17 18 17 11Z"
            stroke="#187a61"
          />
          <circle cx="77" cy="39" r="24" fill="#08795f" />
          <circle cx="77" cy="39" r="21" stroke="#88e3c2" />
          <path
            d="M84 32c-2-4-14-4-14 2 0 7 15 3 15 10 0 6-12 7-16 2m8-20v26"
            stroke="#d7ffec"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          {[30, 124].map((x) => (
            <circle key={x} cx={x} cy="39" r="7" stroke="#188267" strokeWidth="2" />
          ))}
        </g>
      ))}
      <path d="M185 70c-27 0-33 30 0 56 33-26 27-56 0-56Z" fill="#effff6" stroke="#17755c" strokeWidth="2" />
      <circle cx="185" cy="90" r="8" fill="#08886a" />
    </svg>
  );
}

export function CashPage({ depositUsd = false }: { depositUsd?: boolean }) {
  const { demo, notify } = useApp();
  const user = useSession().data?.user;
  const me = String(user?.id ?? '');
  const [sell, setSell] = useState(depositUsd);
  const [asset, setAsset] = useState(depositUsd ? 'USD' : 'IRT');
  const [newSale, setNewSale] = useState<Sale>();
  const attempt = useRef({ key: '', payload: '' });
  const [raw, setRaw] = useState('');
  const [city, setCity] = useState('');
  const [coords, setCoords] = useState<[number, number]>();
  const [locating, setLocating] = useState(false);
  const [delegate, setDelegate] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [guest, setGuest] = useState(emptyGuest);
  const [receiver, setReceiver] = useState('');
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [offset, setOffset] = useState(0);
  const [newOrder, setNewOrder] = useState<Order>();
  const history = useRef<HTMLElement>(null);
  const amount = Number(raw);
  const point = coords ?? cities[city];
  const area = coords ? 'موقعیت من' : city;
  const validReceiver =
    !delegate || (registered ? uuid.test(receiver) && receiver.toLowerCase() !== me : guestValid(guest));
  const kyc = useQuery({
    queryKey: ['cash-kyc', me],
    queryFn: () => api<{ kyc_level: number }>('/kyc'),
    enabled: !!me && !demo,
  });
  const orders = useQuery({
    queryKey: ['cash', me, offset],
    queryFn: ({ signal }) => api<{ orders: Order[] }>('/cash/orders?offset=' + offset, { signal }),
    enabled: !!me && !demo,
    refetchInterval: selected ? 5000 : 20000,
  });
  const rows = orders.data?.orders ?? [];
  const current = rows.find((o) => o.id === selected) ?? (newOrder?.id === selected ? newOrder : undefined);
  function locate() {
    if (!navigator.geolocation) {
      notify('موقعیت در دسترس نیست. شهر را انتخاب کنید.', true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords: p }) => {
        setCoords([Number(p.latitude.toFixed(3)), Number(p.longitude.toFixed(3))]);
        setCity('');
        setLocating(false);
      },
      () => {
        setLocating(false);
        notify('دسترسی به موقعیت ممکن نشد. شهر را انتخاب کنید.', true);
      },
      { timeout: 10000 },
    );
  }
  async function send() {
    if (!point || !validReceiver || saving || demo || !amount || amount > 2147483647) return;
    setSaving(true);
    setError('');
    try {
      if (sell) {
        const body = { amount, asset, latitude: point[0], longitude: point[1] };
        const payload = JSON.stringify(body);
        if (attempt.current.payload !== payload) attempt.current = { key: crypto.randomUUID(), payload };
        const sale = await api<Sale>('/cash/sales', {
          method: 'POST',
          body,
          headers: { 'Idempotency-Key': attempt.current.key },
        });
        attempt.current = { key: '', payload: '' };
        setNewSale(sale);
        setReview(false);
        setRaw('');
        return;
      }
      const result = await api<Order>('/cash/orders', {
        method: 'POST',
        body: {
          amount,
          latitude: point[0],
          longitude: point[1],
          ...(delegate ? (registered ? { receiver_id: receiver } : { guest: await guestBody(guest) }) : {}),
        },
      });
      setNewOrder({ ...result, pickups: [] });
      setReview(false);
      setSelected(result.id);
      setRaw('');
      setDelegate(false);
      setReceiver('');
      setGuest(emptyGuest);
      setRegistered(false);
      setOffset(0);
      if (!offset) void orders.refetch();
    } catch (e) {
      setError(
        e instanceof ApiError && delegate && !registered && [400, 409, 413].includes(e.status)
          ? e.status === 409
            ? 'اطلاعات گیرنده قابل استفاده نیست. اگر گیرنده حساب دارد، گزینه «دارای حساب» را انتخاب کنید.'
            : 'مشخصات گیرنده و خوانایی تصویر کارت ملی را بررسی کنید. حداقل اندازه تصویر ۲۰۰ در ۲۰۰ پیکسل است.'
          : e instanceof ApiError && e.status === 403
            ? sell || !registered
              ? 'برای ثبت درخواست، حساب فعال و احراز هویت لازم است.'
              : 'برای خریدار و گیرنده، حساب فعال با هویت تأییدشده لازم است. شناسه گیرنده را بررسی کنید.'
            : e instanceof ApiError
              ? errorText(e)
              : 'پاسخ سرور نرسید. پیش از ارسال مجدد، درخواست‌ها را بررسی کنید.',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className={s.page}>
      <header className={s.banner}>
        <div>
          <h1>{sell ? 'فروش دلار نقدی' : 'خرید دلار نقدی'}</h1>
          <p>
            {sell
              ? 'دلار نقدی را حضوری تحویل دهید و پس از شمارش، معادل آن را در کیف پول انتخابی خود دریافت کنید.'
              : 'مبلغ و محدوده را انتخاب کنید. پس از تأیید، نشانی یک مرکز تحویل برایتان نمایش داده می‌شود.'}
          </p>
          <button onClick={() => history.current?.scrollIntoView({ block: 'start' })}>
            پیگیری درخواست‌ها <ArrowLeft size={16} />
          </button>
        </div>
        <Notes />
      </header>
      <div className={s.layout}>
        <form
          className={s.card}
          onSubmit={(e) => {
            e.preventDefault();
            setError('');
            setReview(true);
          }}
        >
          <div className={s.switcher} role="group" aria-label="نوع درخواست">
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={sell === value}
                onClick={() => {
                  if (value !== sell) {
                    setNewSale(undefined);
                    setSell(value);
                    setDelegate(false);
                    setReceiver('');
                    setGuest(emptyGuest);
                    setRegistered(false);
                    setRaw('');
                    setError('');
                  }
                }}
              >
                {value ? <WalletCards size={18} /> : <Banknote size={18} />}{' '}
                {value ? 'فروش دلار' : 'خرید دلار'}
              </button>
            ))}
          </div>
          <label htmlFor="cashAmount">{sell ? 'مبلغ اسکناس به دلار' : 'مبلغ به دلار'}</label>
          <div className={s.amount} dir="ltr">
            <span>
              <i>$</i> USD
            </span>
            <input
              id="cashAmount"
              inputMode="numeric"
              required
              placeholder="0"
              value={raw ? Number(raw).toLocaleString('en-US') : ''}
              onChange={(e) => {
                const n = digits(e.target.value).replace(/[,٬]/g, '');
                if (/^\d{0,10}$/.test(n)) setRaw(n.replace(/^0+/, ''));
              }}
            />
          </div>
          <div className={s.chips}>
            {[100, 500, 1000, 2000].map((n) => (
              <button type="button" key={n} aria-pressed={amount === n} onClick={() => setRaw(String(n))}>
                {money(n)}
              </button>
            ))}
          </div>
          {amount > 2147483647 && <p role="alert">مبلغ از محدوده مجاز بیشتر است.</p>}
          <label htmlFor="cashCity">محدوده تحویل</label>
          <div className={s.location}>
            <div className={s.select}>
              <MapPin size={18} />
              <select
                id="cashCity"
                disabled={locating}
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setCoords(undefined);
                }}
              >
                <option value="">{coords ? area : 'انتخاب شهر'}</option>
                {Object.keys(cities)
                  .sort((a, b) => a.localeCompare(b, 'fa'))
                  .map((name) => (
                    <option key={name}>{name}</option>
                  ))}
              </select>
              <ChevronDown size={16} />
            </div>
            <button type="button" disabled={locating} onClick={locate}>
              <Crosshair size={17} />
              {locating ? 'در حال دریافت…' : 'موقعیت من'}
            </button>
          </div>
          <small>{coords ? <bdi>{coords.join(', ')}</bdi> : 'برای تخمین فاصله، مرکز شهر کافی است.'}</small>
          {sell ? (
            <fieldset>
              <legend>مبلغ به کدام کیف پول واریز شود؟</legend>
              <div className={s.assets}>
                {[
                  ['IRT', 'تومان'],
                  ['USD', 'دلار'],
                  ['USDT', 'تتر'],
                ].map(([key, title]) => (
                  <button type="button" key={key} aria-pressed={asset === key} onClick={() => setAsset(key)}>
                    <bdi>{key}</bdi>
                    {title}
                    {asset === key && <Check size={14} />}
                  </button>
                ))}
              </div>
              <small>
                {asset === 'USD'
                  ? 'هر دلار نقدی برابر یک دلار کیف پول، پیش از کسر کارمزد است.'
                  : 'نرخ تبدیل، کارمزد و مبلغ خالص را پیش از تحویل اسکناس می‌بینید.'}
              </small>
            </fieldset>
          ) : (
            <fieldset>
              <legend>چه کسی دلار را تحویل می‌گیرد؟</legend>
              <div className={s.people}>
                {[false, true].map((other) => (
                  <button
                    key={String(other)}
                    type="button"
                    aria-pressed={delegate === other}
                    onClick={() => {
                      setDelegate(other);
                      if (!other) {
                        setGuest(emptyGuest);
                        setRegistered(false);
                        setReceiver('');
                      }
                    }}
                  >
                    {other ? <UsersRound size={18} /> : <UserRound size={18} />}
                    {other ? 'شخص دیگر' : 'خودم'}
                    {delegate === other && <Check size={16} />}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {delegate && (
            <div className={s.delegate}>
              <div className={s.switcher} role="group" aria-label="وضعیت حساب گیرنده">
                {[false, true].map((value) => (
                  <button
                    type="button"
                    key={String(value)}
                    aria-pressed={registered === value}
                    onClick={() => {
                      setRegistered(value);
                      setGuest(emptyGuest);
                      setReceiver('');
                    }}
                  >
                    {value ? 'دارای حساب' : 'گیرنده مهمان'}
                  </button>
                ))}
              </div>
              {!registered ? (
                <GuestFields guest={guest} change={setGuest} />
              ) : (
                <>
                  <label htmlFor="receiver">شناسه حساب گیرنده</label>
                  <input
                    id="receiver"
                    dir="ltr"
                    autoComplete="off"
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    value={receiver}
                    onChange={(e) => setReceiver(e.target.value.trim())}
                  />
                  <small>
                    گیرنده می‌تواند شناسه‌اش را از همین صفحه کپی کند. هر دو نفر باید هویت تأییدشده داشته باشید
                    و هنگام تحویل، جداگانه کد را تأیید کنید.
                  </small>
                  {receiver && !validReceiver && <p role="alert">شناسه معتبر شخص دیگری را وارد کنید.</p>}
                </>
              )}
            </div>
          )}
          {demo ? (
            <p>در حالت نمایشی ثبت درخواست غیرفعال است.</p>
          ) : kyc.data?.kyc_level === 0 ? (
            <Link className={s.primary} href="/kyc">
              تکمیل احراز هویت <ArrowUpLeft size={18} />
            </Link>
          ) : (
            <button
              className={s.primary}
              disabled={!amount || amount > 2147483647 || !point || locating || !validReceiver || saving}
            >
              بررسی درخواست <ArrowLeft size={18} />
            </button>
          )}
          <small className={s.note}>
            <ShieldCheck size={16} />
            {sell
              ? 'فقط صاحب حساب می‌تواند اسکناس را تحویل دهد.'
              : 'با ثبت درخواست، مبلغی از کیف پول کسر نمی‌شود.'}
          </small>
        </form>
        {sell ? (
          <SaleHistory key={newSale?.id ?? 'sales'} created={newSale} historyRef={history} />
        ) : (
          <div className={s.side}>
            <section ref={history} className={s.card}>
              <div className={s.row}>
                <h2>
                  <History />
                  درخواست‌های من
                </h2>
                <button
                  className={s.refresh}
                  aria-label="بازخوانی درخواست‌ها"
                  disabled={demo || orders.isFetching}
                  onClick={() => void orders.refetch()}
                >
                  <RefreshCw size={17} />
                </button>
              </div>
              {orders.isError ? (
                <p role="alert">دریافت درخواست‌ها ناموفق بود. دوباره تلاش کنید.</p>
              ) : !demo && orders.isPending ? (
                <p>در حال دریافت…</p>
              ) : !rows.length ? (
                <div className={s.empty}>
                  <WalletCards size={32} />
                  <strong>{offset ? 'درخواست دیگری ندارید' : 'هنوز درخواستی ندارید'}</strong>
                  <small>وضعیت بررسی و نشانی تحویل اینجا نمایش داده می‌شود.</small>
                </div>
              ) : (
                <div className={s.scroll}>
                  {rows.map((o) => (
                    <button className={s.ticket} key={o.id} onClick={() => setSelected(o.id)}>
                      <span>
                        <strong>{money(o.amount)}</strong>
                        <small>
                          {o.buyer !== me
                            ? 'دریافت برای دیگری'
                            : o.receiver !== me
                              ? 'تحویل به نماینده'
                              : 'تحویل به خودم'}{' '}
                          · {date(o.created_at)}
                        </small>
                      </span>
                      <span className={s.tag} data-status={o.status}>
                        {labels[o.status]}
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
                راهنمای تحویل
              </h2>
              <ol className={s.steps}>
                <li>
                  <span>۱</span>
                  <div>
                    بررسی درخواست<small>تا زمان تأیید و مشخص شدن مرکز تحویل، مراجعه نکنید.</small>
                  </div>
                </li>
                <li>
                  <span>۲</span>
                  <div>
                    مراجعه به مرکز<small>گیرنده باید اصل کارت ملی خود را همراه داشته باشد.</small>
                  </div>
                </li>
                <li>
                  <span>۳</span>
                  <div>
                    تأیید و دریافت دلار
                    <small>کد را فقط در حساب خودتان وارد کنید و به کسی ندهید.</small>
                  </div>
                </li>
              </ol>
              {!demo && (
                <button
                  className={s.copy}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(me);
                      notify('شناسه حساب کپی شد');
                    } catch {
                      notify(me, true);
                    }
                  }}
                >
                  <Copy size={16} />
                  کپی شناسه من برای دریافت از دیگران
                </button>
              )}
            </section>
          </div>
        )}
      </div>
      <Modal
        open={review}
        onOpenChange={(v) => {
          if (!saving) setReview(v);
        }}
        title={sell ? 'بررسی درخواست فروش' : 'بررسی درخواست خرید'}
        description={
          sell
            ? 'مبلغ اسکناس و کیف پول مقصد را بررسی کنید.'
            : 'مبلغ و مشخصات گیرنده را پیش از ثبت بررسی کنید.'
        }
      >
        <div className={s.detail}>
          <Fact name="مبلغ" value={money(amount)} />
          <Fact name="محدوده" value={coords ? coords.join(', ') : area} />
          {sell ? (
            <>
              <Fact name="کیف پول مقصد" value={asset} />
              <p>
                پس از بررسی، نرخ و نشانی مرکز در بخش فروش‌های من نمایش داده می‌شود. ثبت درخواست شما را ملزم به
                فروش نمی‌کند.
              </p>
            </>
          ) : (
            <>
              {' '}
              <Fact
                name={delegate && registered ? 'شناسه گیرنده' : 'گیرنده'}
                value={delegate ? (registered ? receiver : guest.full_name) : 'خودم'}
              />
              {delegate && !registered && (
                <>
                  <Fact name="شماره دریافت پیامک" value={guest.phone} />
                  <Fact name="کد ملی گیرنده" value={guest.national_id} />
                  <small>
                    در مرکز تحویل، شما در حساب خودتان تأیید می‌کنید و گیرنده با اصل کارت ملی و کد پیامکی خودش
                    دلار را دریافت می‌کند.
                  </small>
                </>
              )}
              <p>درخواست برای بررسی دستی ارسال می‌شود. ثبت درخواست به معنی تأیید خرید یا تثبیت قیمت نیست.</p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className={s.primary} disabled={saving} onClick={() => void send()}>
            {saving ? 'در حال ثبت…' : sell ? 'ثبت درخواست فروش' : 'ثبت درخواست خرید'}
          </button>
          <button disabled={saving} onClick={() => setReview(false)}>
            ویرایش اطلاعات
          </button>
        </div>
      </Modal>
      <Modal
        open={!!current}
        onOpenChange={(v) => {
          if (!v) {
            setSelected('');
            setNewOrder(undefined);
          }
        }}
        title={current?.id === newOrder?.id && current ? 'درخواست ثبت شد' : 'جزئیات درخواست'}
        description={current ? labels[current.status] + ' · ' + date(current.created_at) : ''}
      >
        {current && (
          <Details key={current.id} order={current} me={me} refresh={() => void orders.refetch()} />
        )}
      </Modal>
    </div>
  );
}
function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div className={s.row}>
      <span>{name}</span>
      <bdi>{value}</bdi>
    </div>
  );
}
function Details({ order: o, me, refresh }: { order: Order; me: string; refresh: () => void }) {
  const p = o.pickups[0];
  const active = o.status === 'approved' && !!p;
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const [confirmed, setConfirmed] = useState(0);
  const factor = useWithdrawalFactor(active, false);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  const buyer = o.buyer === me;
  const other = o.buyer !== o.receiver;
  const remaining = (stamp: string | null) =>
    stamp ? Math.max(0, Math.ceil((Date.parse(stamp) + 300000 - now) / 1000)) : 0;
  const seconds = Math.max(
    remaining(buyer ? p?.buyer_verified : p?.receiver_verified),
    Math.ceil((confirmed - now) / 1000),
  );
  const wait = Math.max(0, Math.ceil((retry - now) / 1000));
  async function verify(send: boolean) {
    if (busy || !active) return;
    setBusy(true);
    setError('');
    const path = '/cash/pickups/' + p.id;
    try {
      if (send) {
        const res = await api<{ resend_in: number }>(path + '/code', { method: 'POST', body: {} });
        setRetry(Date.now() + res.resend_in * 1000);
        setSent(true);
        setCode('');
        factor.reset();
      } else {
        await api(path + '/confirm', {
          method: 'POST',
          body: { code, authenticator_code: factor.code },
        });
        setConfirmed(Date.now() + 300000);
        setSent(false);
        setCode('');
        factor.reset();
        refresh();
      }
    } catch (e) {
      factor.handleError(e);
      setError(
        e instanceof ApiError && e.code === 'otp_intent_mismatch'
          ? 'این کد برای این درخواست نیست. دوباره کد بگیرید.'
          : errorText(e),
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.detail}>
      <Fact name="مبلغ" value={money(o.amount)} />
      <Fact
        name={!o.receiver ? 'گیرنده مهمان' : other ? (buyer ? 'شناسه گیرنده' : 'شناسه خریدار') : 'گیرنده'}
        value={!o.receiver ? (o.guest_name ?? 'مهمان') : other ? (buyer ? o.receiver : o.buyer) : 'خودم'}
      />
      <Fact name="شناسه درخواست" value={o.id} />
      {o.status === 'pending' && (
        <p>
          <Clock3 size={18} />
          درخواست شما در صف بررسی است. پس از تأیید، نشانی مرکز را همین‌جا ببینید. فعلاً مراجعه نکنید.
        </p>
      )}
      {p && o.status !== 'cancelled' && (
        <p>
          <MapPin size={20} />
          {p.address}
        </p>
      )}
      {active && (
        <>
          {!o.receiver && (
            <small>
              وقتی گیرنده در مرکز است، ابتدا شما تحویل را تأیید کنید. سپس متصدی کد جداگانه‌ای به شماره
              پایان‌یافته به {o.phone_suffix} می‌فرستد. گیرنده باید اصل کارت ملی را ارائه کند.
            </small>
          )}
          {other && o.receiver && (
            <Fact
              name={buyer ? 'تأیید گیرنده' : 'تأیید خریدار'}
              value={
                remaining(buyer ? p.receiver_verified : p.buyer_verified) > 0 ? 'تأیید شد' : 'در انتظار تأیید'
              }
            />
          )}
          {seconds > 0 ? (
            <p role="status">
              <CircleCheck size={20} />
              تأیید شما ثبت شد. زمان باقی‌مانده برای تحویل‌ {Math.floor(seconds / 60).toLocaleString(
                'fa-IR',
              )}{' '}
              دقیقه و {(seconds % 60).toLocaleString('fa-IR')} ثانیه
            </p>
          ) : (
            <>
              <small>
                فقط وقتی گیرنده در مرکز تحویل است کد بگیرید. تأیید شما ۵ دقیقه اعتبار دارد. کد را حتی به متصدی
                تحویل ندهید. دریافت پیامک جدید، کد برداشت قبلی را باطل می‌کند.
              </small>
              {sent && (
                <>
                  <strong>کد پیامک‌شده به شماره خودتان</strong>
                  <VerificationCodeInput
                    value={code}
                    disabled={busy}
                    onChange={(v) => {
                      setCode(v);
                      setError('');
                    }}
                  />
                  {factor.field(busy, () => setError(''))}
                  <button
                    className={s.primary}
                    disabled={busy || code.length !== 6 || !factor.ready}
                    onClick={() => void verify(false)}
                  >
                    تأیید تحویل دلار
                  </button>
                </>
              )}
              <button
                className={sent ? '' : s.primary}
                disabled={busy || wait > 0}
                onClick={() => void verify(true)}
              >
                {wait
                  ? 'ارسال مجدد تا ' + wait.toLocaleString('fa-IR') + ' ثانیه دیگر'
                  : sent
                    ? 'ارسال مجدد کد'
                    : 'دریافت کد تأیید پیامکی'}
              </button>
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </>
      )}
      {p?.released_at && <Fact name="تاریخ تحویل" value={date(p.released_at)} />}
    </div>
  );
}
